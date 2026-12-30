/**
 * 実装 B-09: BrowserOcrAndPdfInspectAdapter
 * 参照IF定義書: docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-media)
 */
import type { DomainErrorCode, PaperSizeSpec, Result } from '../../domain/common/contracts';
import type {
  ArrowOverlay,
  NonDestructiveRecipe,
  TextAnnotationOverlay,
} from '../../domain/evidence/redactionRecipeEngine.contract';
import {
  browserImageStitcherPort,
  browserPageRasterizerPort,
  browserSvgRasterizerPort,
  browserTextSheetRasterizerPort,
} from './browserCanvasRasterizer';
import {
  browserLocalImageOcrPort,
  browserLocalOcrRunnerPort,
  browserPdfPageRendererPort,
  browserPdfTextExtractorPort,
} from './browserLocalOcrRunner';
import type {
  BrowserOcrAndPdfInspectAdapter,
  BrowserOcrAndPdfInspectAdapterDeps,
  EvidencePageLayoutRasterizeInput,
  OcrExtractedBlock,
  PdfInspectionResult,
  PdfPageRenderInput,
  RasterizedPngResult,
  StitchImagesLayoutInput,
  SvgRasterizeInput,
  TextSheetRasterizeInput,
} from './browserOcrAndPdfInspectAdapter.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

const ALLOWED_MEDIA_MIME_TYPES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ALLOWED_IMAGE_MIME_TYPES = new Set<string>(['image/png', 'image/jpeg', 'image/webp']);

const VALID_LAYOUT_MODES = new Set<NonDestructiveRecipe['layoutMode']>([
  'original',
  'a4-sequential-recommended',
  'a4-split',
  'a3-merge',
  'combined-reference-with-warning',
]);

const VALID_PAPER_SIZES = new Set<PaperSizeSpec>(['A4', 'A3', 'original']);

const DEFAULT_RASTERIZE_DPI = 200;
const DEFAULT_PREVIEW_DPI = 150;
const DEFAULT_TEXT_SHEET_DPI = 150;
const DEFAULT_STITCH_DPI = 150;
const MIN_RASTERIZE_DPI = 72;
const MAX_RASTERIZE_DPI = 600;
const DEFAULT_MAX_LINES_PER_PAGE = 48;
const MIN_MAX_LINES_PER_PAGE = 10;
const MAX_MAX_LINES_PER_PAGE = 80;
const MAX_LAYOUT_SPLIT_PAGES = 32;
const MAX_STITCH_ITEMS = 32;
const MAX_EXHIBIT_STAMP_CHARS = 80;
const MIN_SVG_DIMENSION_PX = 64;
const MAX_SVG_DIMENSION_PX = 4096;
const DEFAULT_SVG_BACKGROUND_HEX = '#FFFFFF';
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const UNSAFE_SVG_PATTERNS: readonly RegExp[] = [
  /<script\b/i,
  /<foreignObject\b/i,
  /javascript:/i,
  /\bon[a-z]+\s*=/i,
  /(?:xlink:)?href\s*=\s*["']\s*https?:/i,
];
const LATIN1_DECODER = new TextDecoder('latin1');

function hasPdfHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) {
    return false;
  }
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function inspectPdfBytesSync(pdfBytes: Uint8Array): Result<PdfInspectionResult> {
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    return err('INVALID_INPUT', 'PDF バイト列が空です。');
  }
  if (!hasPdfHeader(pdfBytes)) {
    return err('UNSUPPORTED_FORMAT', '有効な %PDF- ヘッダが検出されませんでした。');
  }

  const rawLatin1 = LATIN1_DECODER.decode(pdfBytes);
  const isPasswordProtected = /\/Encrypt\b/.test(rawLatin1);

  let pageCount = 0;
  const countMatches = rawLatin1.matchAll(/\/Count\s+(\d+)/g);
  for (const match of countMatches) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed > pageCount) {
      pageCount = parsed;
    }
  }
  if (pageCount === 0) {
    const pageObjects = rawLatin1.match(/\/Type\s*\/Page\b(?!s)/g);
    pageCount = pageObjects ? pageObjects.length : 1;
  }

  const hasEmbeddedTextLayer = /\bBT\b[\s\S]*?(?:\bTj\b|\bTJ\b)/.test(rawLatin1);

  return ok({
    isPasswordProtected,
    pageCount,
    hasEmbeddedTextLayer,
  });
}

function isValidDpi(dpi: number): boolean {
  return Number.isInteger(dpi) && dpi >= MIN_RASTERIZE_DPI && dpi <= MAX_RASTERIZE_DPI;
}

function isValidMaxLinesPerPage(value: number): boolean {
  return (
    Number.isInteger(value) && value >= MIN_MAX_LINES_PER_PAGE && value <= MAX_MAX_LINES_PER_PAGE
  );
}

function isValidSvgDimension(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_SVG_DIMENSION_PX && value <= MAX_SVG_DIMENSION_PX;
}

function createMonotonicProgressReporter(
  onProgress?: (percent: number) => void,
): (percent: number) => void {
  let lastEmitted = -1;
  return (percent: number) => {
    if (!onProgress || !Number.isFinite(percent)) {
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (clamped > lastEmitted) {
      lastEmitted = clamped;
      onProgress(clamped);
    }
  };
}

function resolvePaperSize(
  explicitPaperSize: PaperSizeSpec | undefined,
  layoutMode: NonDestructiveRecipe['layoutMode'],
): PaperSizeSpec {
  if (explicitPaperSize !== undefined) {
    return explicitPaperSize;
  }
  if (layoutMode === 'a3-merge') {
    return 'A3';
  }
  if (
    layoutMode === 'a4-split' ||
    layoutMode === 'a4-sequential-recommended' ||
    layoutMode === 'combined-reference-with-warning'
  ) {
    return 'A4';
  }
  return 'original';
}

function validateSafeSvgMarkup(svgMarkup: string): Result<string> {
  if (typeof svgMarkup !== 'string' || svgMarkup.trim().length === 0) {
    return err('INVALID_INPUT', 'SVG マークアップが空です。');
  }
  const trimmed = svgMarkup.trim();
  if (!/<svg\b/i.test(trimmed)) {
    return err('INVALID_INPUT', '有効な <svg> 要素が含まれていません。');
  }
  for (const pattern of UNSAFE_SVG_PATTERNS) {
    if (pattern.test(trimmed)) {
      return err(
        'INVALID_INPUT',
        '安全上の理由により、スクリプト・外部参照・イベントハンドラを含む SVG はラスタライズできません。',
      );
    }
  }
  return ok(trimmed);
}

function normalizeConfidence(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 0;
  }
  return Math.max(0, Math.min(1, raw));
}

function isUnitInterval(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function validateOverlayArrays(
  arrows: readonly ArrowOverlay[] | undefined,
  annotations: readonly TextAnnotationOverlay[] | undefined,
): Result<void> {
  if (arrows !== undefined) {
    if (!Array.isArray(arrows)) {
      return err('INVALID_INPUT', '矢印注釈 (arrows) は配列で指定してください。');
    }
    for (const arrow of arrows) {
      if (!arrow || typeof arrow !== 'object') {
        return err('INVALID_INPUT', '矢印注釈の要素が不正です。');
      }
      if (!Number.isInteger(arrow.pageNumber) || arrow.pageNumber < 1) {
        return err('INVALID_INPUT', '矢印注釈のページ番号が不正です。');
      }
      if (
        !isUnitInterval(arrow.x1) ||
        !isUnitInterval(arrow.y1) ||
        !isUnitInterval(arrow.x2) ||
        !isUnitInterval(arrow.y2)
      ) {
        return err('INVALID_INPUT', '矢印注釈の座標は 0〜1 の正規化範囲で指定してください。');
      }
      if (arrow.x1 === arrow.x2 && arrow.y1 === arrow.y2) {
        return err('INVALID_INPUT', '矢印注釈の始点と終点が同一座標です。');
      }
      if (arrow.colorHex !== undefined && !HEX_COLOR_PATTERN.test(arrow.colorHex)) {
        return err('INVALID_INPUT', '矢印注釈の色は #RRGGBB 形式で指定してください。');
      }
    }
  }

  if (annotations !== undefined) {
    if (!Array.isArray(annotations)) {
      return err('INVALID_INPUT', 'テキスト注釈 (annotations) は配列で指定してください。');
    }
    for (const ann of annotations) {
      if (!ann || typeof ann !== 'object') {
        return err('INVALID_INPUT', 'テキスト注釈の要素が不正です。');
      }
      if (!Number.isInteger(ann.pageNumber) || ann.pageNumber < 1) {
        return err('INVALID_INPUT', 'テキスト注釈のページ番号が不正です。');
      }
      if (!isUnitInterval(ann.x) || !isUnitInterval(ann.y)) {
        return err('INVALID_INPUT', 'テキスト注釈の座標は 0〜1 の正規化範囲で指定してください。');
      }
      const text = typeof ann.text === 'string' ? ann.text.trim() : '';
      if (text.length === 0 || text.length > 200) {
        return err('INVALID_INPUT', 'テキスト注釈は 1〜200 文字で指定してください。');
      }
      if (ann.colorHex !== undefined && !HEX_COLOR_PATTERN.test(ann.colorHex)) {
        return err('INVALID_INPUT', 'テキスト注釈の色は #RRGGBB 形式で指定してください。');
      }
    }
  }

  return ok(undefined);
}

export function createBrowserOcrAndPdfInspectAdapter(
  deps?: BrowserOcrAndPdfInspectAdapterDeps,
): BrowserOcrAndPdfInspectAdapter {
  return {
    async inspectPdf(pdfBytes: Uint8Array): Promise<Result<PdfInspectionResult>> {
      return inspectPdfBytesSync(pdfBytes);
    },

    async extractOcrText(
      sourceBytes: Uint8Array,
      mimeType: string,
      onProgress?: (percent: number) => void,
    ): Promise<Result<readonly OcrExtractedBlock[]>> {
      if (!sourceBytes || sourceBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'OCR 対象のバイト列が空です。');
      }
      if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
        return err('INVALID_INPUT', `未対応の MIME タイプが指定されました: ${mimeType}`);
      }

      const reportProgress = createMonotonicProgressReporter(onProgress);

      if (mimeType === 'application/pdf') {
        const inspection = inspectPdfBytesSync(sourceBytes);
        if (!inspection.ok) {
          return inspection;
        }
        if (inspection.value.isPasswordProtected) {
          return err(
            'PASSWORD_PROTECTED_PDF',
            'パスワード保護された PDF は OCR テキスト抽出を実行できません。',
          );
        }

        if (deps?.pdfTextExtractor) {
          try {
            reportProgress(10);
            const extractedPages = await deps.pdfTextExtractor.extractPagesText(sourceBytes);
            const totalPages = Math.max(1, extractedPages.length);
            const blocks: OcrExtractedBlock[] = [];

            for (let idx = 0; idx < extractedPages.length; idx += 1) {
              const pageEntry = extractedPages[idx];
              if (!pageEntry) continue;
              const pageStartPct = Math.round(15 + (idx / totalPages) * 80);
              const pageEndPct = Math.round(15 + ((idx + 1) / totalPages) * 80);
              reportProgress(pageStartPct);

              const trimmed = pageEntry.text.trim();
              if (trimmed.length > 0) {
                blocks.push({
                  pageNumber: pageEntry.pageNumber,
                  text: trimmed,
                  confidence: 0.95,
                  lowConfidence: false,
                });
                reportProgress(pageEndPct);
                continue;
              }

              // スキャン PDF（埋込テキスト空頁）の 2 段階フォールバック
              if (deps.pdfPageRenderer && deps.localImageOcr) {
                const renderedPage = await deps.pdfPageRenderer.renderPageToPng({
                  pdfBytes: sourceBytes,
                  pageNumber: pageEntry.pageNumber,
                  dpi: DEFAULT_PREVIEW_DPI,
                });
                const recognized = await deps.localImageOcr.recognizeImage(
                  renderedPage.pngBytes,
                  'image/png',
                  (subPct) => {
                    const scaled =
                      pageStartPct + ((pageEndPct - pageStartPct) * Math.max(0, subPct)) / 100;
                    reportProgress(scaled);
                  },
                );
                const text = recognized.text.trim();
                const confidence = text.length > 0 ? normalizeConfidence(recognized.confidence) : 0;
                blocks.push({
                  pageNumber: pageEntry.pageNumber,
                  text,
                  confidence,
                  lowConfidence: confidence < 0.7,
                });
              } else {
                blocks.push({
                  pageNumber: pageEntry.pageNumber,
                  text: '',
                  confidence: 0,
                  lowConfidence: true,
                });
              }
              reportProgress(pageEndPct);
            }

            reportProgress(100);
            return ok(blocks);
          } catch (cause) {
            const message =
              cause instanceof Error
                ? cause.message
                : 'PDF ローカル OCR 実行中に予期しないエラーが発生しました。';
            return err('EXTERNAL_IO_ERROR', `ローカル OCR 実行に失敗しました: ${message}`);
          }
        }
      } else if (deps?.localImageOcr) {
        try {
          reportProgress(5);
          const recognized = await deps.localImageOcr.recognizeImage(
            sourceBytes,
            mimeType,
            reportProgress,
          );
          const text = recognized.text.trim();
          const confidence = text.length > 0 ? normalizeConfidence(recognized.confidence) : 0;
          reportProgress(100);
          return ok([
            {
              pageNumber: 1,
              text,
              confidence,
              lowConfidence: confidence < 0.7,
            },
          ]);
        } catch (cause) {
          const message =
            cause instanceof Error
              ? cause.message
              : '画像ローカル OCR 実行中に予期しないエラーが発生しました。';
          return err('EXTERNAL_IO_ERROR', `ローカル OCR 実行に失敗しました: ${message}`);
        }
      }

      if (!deps?.ocrRunner) {
        return err(
          'EXTERNAL_IO_ERROR',
          'ローカル OCR 実行ポート (ocrRunner / pdfTextExtractor / localImageOcr) が設定されていません。',
        );
      }

      try {
        const blocks = await deps.ocrRunner.recognize(sourceBytes, mimeType, reportProgress);
        reportProgress(100);
        return ok(blocks);
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'ローカル OCR 実行中に予期しないエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `ローカル OCR 実行に失敗しました: ${message}`);
      }
    },

    async renderPdfPagePreview(input: PdfPageRenderInput): Promise<Result<RasterizedPngResult>> {
      const inspection = inspectPdfBytesSync(input.pdfBytes);
      if (!inspection.ok) {
        return inspection;
      }
      if (inspection.value.isPasswordProtected) {
        return err(
          'PASSWORD_PROTECTED_PDF',
          'パスワード保護された PDF はプレビュー描画を実行できません。',
        );
      }
      if (
        !Number.isInteger(input.pageNumber) ||
        input.pageNumber < 1 ||
        input.pageNumber > inspection.value.pageCount
      ) {
        return err(
          'INVALID_INPUT',
          `ページ番号 (pageNumber) は 1〜${inspection.value.pageCount} の整数で指定してください。`,
        );
      }

      const dpi = input.dpi ?? DEFAULT_PREVIEW_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }

      if (!deps?.pdfPageRenderer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'PDF ページ描画ポート (pdfPageRenderer) が設定されていません。',
        );
      }

      try {
        const rendered = await deps.pdfPageRenderer.renderPageToPng({
          pdfBytes: input.pdfBytes,
          pageNumber: input.pageNumber,
          dpi,
        });
        if (!rendered.pngBytes || rendered.pngBytes.byteLength === 0) {
          return err('EXTERNAL_IO_ERROR', 'PDF プレビュー描画結果の PNG バイト列が空です。');
        }
        return ok(rendered);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : 'PDF ページプレビュー描画に失敗しました。';
        return err('EXTERNAL_IO_ERROR', `PDF ページ描画に失敗しました: ${message}`);
      }
    },

    async rasterizePageWithRedactions(input): Promise<Result<RasterizedPngResult>> {
      if (!input.sourceBytes || input.sourceBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'ラスタライズ対象のバイト列が空です。');
      }
      if (!ALLOWED_MEDIA_MIME_TYPES.has(input.mimeType)) {
        return err('INVALID_INPUT', `未対応の MIME タイプが指定されました: ${input.mimeType}`);
      }
      if (!Number.isInteger(input.pageNumber) || input.pageNumber < 1) {
        return err(
          'INVALID_INPUT',
          'ページ番号 (pageNumber) は 1 以上の整数である必要があります。',
        );
      }

      const dpi = input.dpi ?? DEFAULT_RASTERIZE_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }
      if (input.paperSize !== undefined && !VALID_PAPER_SIZES.has(input.paperSize)) {
        return err('INVALID_INPUT', '用紙サイズ指定 (paperSize) が不正です。');
      }

      let normalizedStamp: string | undefined;
      if (input.exhibitStampLabel !== undefined) {
        const trimmedStamp = input.exhibitStampLabel.trim();
        if (trimmedStamp.length > MAX_EXHIBIT_STAMP_CHARS) {
          return err(
            'INVALID_INPUT',
            `号証スタンプ文字列は ${MAX_EXHIBIT_STAMP_CHARS} 文字以内で指定してください。`,
          );
        }
        normalizedStamp = trimmedStamp.length > 0 ? trimmedStamp : undefined;
      }

      let effectiveSourceBytes = input.sourceBytes;
      let effectiveMimeType = input.mimeType;

      if (input.mimeType === 'application/pdf') {
        const inspection = inspectPdfBytesSync(input.sourceBytes);
        if (!inspection.ok) {
          return inspection;
        }
        if (inspection.value.isPasswordProtected) {
          return err(
            'PASSWORD_PROTECTED_PDF',
            'パスワード保護された PDF はラスタライズ処理を実行できません。',
          );
        }
        if (deps?.pdfPageRenderer) {
          try {
            const renderedPdfPage = await deps.pdfPageRenderer.renderPageToPng({
              pdfBytes: input.sourceBytes,
              pageNumber: input.pageNumber,
              dpi,
            });
            if (!renderedPdfPage.pngBytes || renderedPdfPage.pngBytes.byteLength === 0) {
              return err('EXTERNAL_IO_ERROR', 'PDF ページ PNG 化結果のバイト列が空です。');
            }
            effectiveSourceBytes = renderedPdfPage.pngBytes;
            effectiveMimeType = 'image/png';
          } catch (cause) {
            const message =
              cause instanceof Error ? cause.message : 'PDF ページ PNG 化に失敗しました。';
            return err('EXTERNAL_IO_ERROR', `PDF ページラスタライズに失敗しました: ${message}`);
          }
        }
      }

      if (!deps?.rasterizer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'ページラスタライズ実行ポート (rasterizer) が設定されていません。',
        );
      }

      const overlayCheck = validateOverlayArrays(input.arrows, input.annotations);
      if (!overlayCheck.ok) {
        return overlayCheck;
      }

      try {
        const rendered = await deps.rasterizer.rasterizeToPng({
          sourceBytes: effectiveSourceBytes,
          mimeType: effectiveMimeType,
          pageNumber: input.pageNumber,
          redactions: input.redactions,
          highlights: input.highlights,
          ...(input.arrows !== undefined ? { arrows: input.arrows } : {}),
          ...(input.annotations !== undefined ? { annotations: input.annotations } : {}),
          ...(normalizedStamp !== undefined ? { exhibitStampLabel: normalizedStamp } : {}),
          dpi,
          ...(input.paperSize !== undefined ? { paperSize: input.paperSize } : {}),
        });
        if (!rendered.pngBytes || rendered.pngBytes.byteLength === 0) {
          return err('EXTERNAL_IO_ERROR', 'ラスタライズ結果の PNG バイト列が空です。');
        }
        return ok(rendered);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : 'ラスタライズ処理中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `ページラスタライズに失敗しました: ${message}`);
      }
    },

    async rasterizePageWithLayout(
      input: EvidencePageLayoutRasterizeInput,
    ): Promise<Result<readonly RasterizedPngResult[]>> {
      if (!input.sourceBytes || input.sourceBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'ラスタライズ対象のバイト列が空です。');
      }
      if (!ALLOWED_MEDIA_MIME_TYPES.has(input.mimeType)) {
        return err('INVALID_INPUT', `未対応の MIME タイプが指定されました: ${input.mimeType}`);
      }
      if (!Number.isInteger(input.pageNumber) || input.pageNumber < 1) {
        return err(
          'INVALID_INPUT',
          'ページ番号 (pageNumber) は 1 以上の整数である必要があります。',
        );
      }

      const dpi = input.dpi ?? DEFAULT_RASTERIZE_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }

      const layoutMode = input.layoutMode ?? 'a4-sequential-recommended';
      if (!VALID_LAYOUT_MODES.has(layoutMode)) {
        return err('INVALID_INPUT', 'レイアウトモード (layoutMode) が不正です。');
      }
      if (input.paperSize !== undefined && !VALID_PAPER_SIZES.has(input.paperSize)) {
        return err('INVALID_INPUT', '用紙サイズ指定 (paperSize) が不正です。');
      }

      let normalizedStamp: string | undefined;
      if (input.exhibitStampLabel !== undefined) {
        const trimmedStamp = input.exhibitStampLabel.trim();
        if (trimmedStamp.length > MAX_EXHIBIT_STAMP_CHARS) {
          return err(
            'INVALID_INPUT',
            `号証スタンプ文字列は ${MAX_EXHIBIT_STAMP_CHARS} 文字以内で指定してください。`,
          );
        }
        normalizedStamp = trimmedStamp.length > 0 ? trimmedStamp : undefined;
      }

      let effectiveSourceBytes = input.sourceBytes;
      let effectiveMimeType = input.mimeType;

      if (input.mimeType === 'application/pdf') {
        const inspection = inspectPdfBytesSync(input.sourceBytes);
        if (!inspection.ok) {
          return inspection;
        }
        if (inspection.value.isPasswordProtected) {
          return err(
            'PASSWORD_PROTECTED_PDF',
            'パスワード保護された PDF はラスタライズ処理を実行できません。',
          );
        }
        if (deps?.pdfPageRenderer) {
          try {
            const renderedPdfPage = await deps.pdfPageRenderer.renderPageToPng({
              pdfBytes: input.sourceBytes,
              pageNumber: input.pageNumber,
              dpi,
            });
            if (!renderedPdfPage.pngBytes || renderedPdfPage.pngBytes.byteLength === 0) {
              return err('EXTERNAL_IO_ERROR', 'PDF ページ PNG 化結果のバイト列が空です。');
            }
            effectiveSourceBytes = renderedPdfPage.pngBytes;
            effectiveMimeType = 'image/png';
          } catch (cause) {
            const message =
              cause instanceof Error ? cause.message : 'PDF ページ PNG 化に失敗しました。';
            return err('EXTERNAL_IO_ERROR', `PDF ページラスタライズに失敗しました: ${message}`);
          }
        }
      }

      if (!deps?.rasterizer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'ページラスタライズ実行ポート (rasterizer) が設定されていません。',
        );
      }

      const overlayCheck = validateOverlayArrays(input.arrows, input.annotations);
      if (!overlayCheck.ok) {
        return overlayCheck;
      }

      const resolvedPaperSize = resolvePaperSize(input.paperSize, layoutMode);

      try {
        const pages = deps.rasterizer.rasterizeWithLayoutToPages
          ? await deps.rasterizer.rasterizeWithLayoutToPages({
              sourceBytes: effectiveSourceBytes,
              mimeType: effectiveMimeType,
              pageNumber: input.pageNumber,
              redactions: input.redactions,
              highlights: input.highlights,
              ...(input.arrows !== undefined ? { arrows: input.arrows } : {}),
              ...(input.annotations !== undefined ? { annotations: input.annotations } : {}),
              ...(normalizedStamp !== undefined ? { exhibitStampLabel: normalizedStamp } : {}),
              dpi,
              paperSize: resolvedPaperSize,
              layoutMode,
            })
          : [
              await deps.rasterizer.rasterizeToPng({
                sourceBytes: effectiveSourceBytes,
                mimeType: effectiveMimeType,
                pageNumber: input.pageNumber,
                redactions: input.redactions,
                highlights: input.highlights,
                ...(input.arrows !== undefined ? { arrows: input.arrows } : {}),
                ...(input.annotations !== undefined ? { annotations: input.annotations } : {}),
                ...(normalizedStamp !== undefined ? { exhibitStampLabel: normalizedStamp } : {}),
                dpi,
                paperSize: resolvedPaperSize,
              }),
            ];

        if (pages.length === 0) {
          return err('EXTERNAL_IO_ERROR', 'レイアウトラスタライズ結果が 0 ページです。');
        }
        if (pages.length > MAX_LAYOUT_SPLIT_PAGES) {
          return err(
            'SIZE_LIMIT_EXCEEDED',
            `縦長分割ページ数（${pages.length}頁）が安全上限（${MAX_LAYOUT_SPLIT_PAGES}頁）を超過しました。`,
          );
        }
        for (const page of pages) {
          if (!page.pngBytes || page.pngBytes.byteLength === 0) {
            return err('EXTERNAL_IO_ERROR', 'レイアウトラスタライズ結果の PNG バイト列が空です。');
          }
        }
        return ok(pages);
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'レイアウトラスタライズ処理中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `ページラスタライズに失敗しました: ${message}`);
      }
    },

    async stitchImagesWithLayout(
      input: StitchImagesLayoutInput,
    ): Promise<Result<readonly RasterizedPngResult[]>> {
      if (
        !Array.isArray(input.items) ||
        input.items.length === 0 ||
        input.items.length > MAX_STITCH_ITEMS
      ) {
        return err(
          'INVALID_INPUT',
          `結合対象画像 (items) は 1〜${MAX_STITCH_ITEMS} 件で指定してください。`,
        );
      }
      const trimmedWarning =
        typeof input.warningHeaderText === 'string' ? input.warningHeaderText.trim() : '';
      if (trimmedWarning.length === 0) {
        return err(
          'INVALID_INPUT',
          '参考結合警告ヘッダ (warningHeaderText) は空文字にできません。',
        );
      }

      let normalizedStamp: string | undefined;
      if (input.exhibitStampLabel !== undefined) {
        const trimmedStamp = input.exhibitStampLabel.trim();
        if (trimmedStamp.length > MAX_EXHIBIT_STAMP_CHARS) {
          return err(
            'INVALID_INPUT',
            `号証スタンプ文字列は ${MAX_EXHIBIT_STAMP_CHARS} 文字以内で指定してください。`,
          );
        }
        normalizedStamp = trimmedStamp.length > 0 ? trimmedStamp : undefined;
      }

      const paperSize = input.paperSize ?? 'A4';
      if (paperSize !== 'A4' && paperSize !== 'A3') {
        return err(
          'INVALID_INPUT',
          '結合用紙サイズ (paperSize) は A4 または A3 を指定してください。',
        );
      }

      const dpi = input.dpi ?? DEFAULT_STITCH_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }

      for (const item of input.items) {
        if (!item.sourceBytes || item.sourceBytes.byteLength === 0) {
          return err('INVALID_INPUT', '結合対象画像のバイト列が空です。');
        }
        if (!ALLOWED_IMAGE_MIME_TYPES.has(item.mimeType)) {
          return err(
            'INVALID_INPUT',
            `結合対象画像は image/png・image/jpeg・image/webp のみ対応しています: ${String(item.mimeType)}`,
          );
        }
        const itemOverlayCheck = validateOverlayArrays(item.arrows, item.annotations);
        if (!itemOverlayCheck.ok) {
          return itemOverlayCheck;
        }
      }

      if (!deps?.imageStitcher) {
        return err(
          'EXTERNAL_IO_ERROR',
          '複数画像結合ポート (imageStitcher) が設定されていません。',
        );
      }

      try {
        const pages = await deps.imageStitcher.stitchImagesToPages({
          items: input.items,
          warningHeaderText: trimmedWarning,
          ...(normalizedStamp !== undefined ? { exhibitStampLabel: normalizedStamp } : {}),
          paperSize,
          dpi,
        });
        if (pages.length === 0) {
          return err('EXTERNAL_IO_ERROR', '複数画像結合結果が 0 ページです。');
        }
        if (pages.length > MAX_LAYOUT_SPLIT_PAGES) {
          return err(
            'SIZE_LIMIT_EXCEEDED',
            `参考結合の分割ページ数（${pages.length}頁）が安全上限（${MAX_LAYOUT_SPLIT_PAGES}頁）を超過しました。`,
          );
        }
        for (const page of pages) {
          if (!page.pngBytes || page.pngBytes.byteLength === 0) {
            return err('EXTERNAL_IO_ERROR', '複数画像結合結果の PNG バイト列が空です。');
          }
        }
        return ok(pages);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : '複数画像結合処理中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `複数画像の参考結合に失敗しました: ${message}`);
      }
    },

    async rasterizeTextSheetToPng(
      input: TextSheetRasterizeInput,
    ): Promise<Result<RasterizedPngResult>> {
      if (typeof input.heading !== 'string' || input.heading.trim().length === 0) {
        return err('INVALID_INPUT', 'シート見出し (heading) は空文字にできません。');
      }

      const dpi = input.dpi ?? DEFAULT_TEXT_SHEET_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }

      if (!deps?.textSheetRasterizer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'テキストシートラスタライズ実行ポート (textSheetRasterizer) が設定されていません。',
        );
      }

      const normalizedHeading = input.heading.trim();
      const normalizedSubHeading = input.subHeading?.trim();

      try {
        const rendered = await deps.textSheetRasterizer.rasterizeTextSheetToPng({
          heading: normalizedHeading,
          ...(normalizedSubHeading ? { subHeading: normalizedSubHeading } : {}),
          lines: input.lines,
          dpi,
        });
        if (!rendered.pngBytes || rendered.pngBytes.byteLength === 0) {
          return err('EXTERNAL_IO_ERROR', 'テキストシートの PNG バイト列が空です。');
        }
        return ok(rendered);
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'テキストシートのラスタライズ中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `テキストシート生成に失敗しました: ${message}`);
      }
    },

    async rasterizeTextSheetToPages(
      input: TextSheetRasterizeInput,
    ): Promise<Result<readonly RasterizedPngResult[]>> {
      if (typeof input.heading !== 'string' || input.heading.trim().length === 0) {
        return err('INVALID_INPUT', 'シート見出し (heading) は空文字にできません。');
      }

      const dpi = input.dpi ?? DEFAULT_TEXT_SHEET_DPI;
      if (!isValidDpi(dpi)) {
        return err(
          'INVALID_INPUT',
          `DPI は ${MIN_RASTERIZE_DPI}〜${MAX_RASTERIZE_DPI} の整数で指定してください。`,
        );
      }

      const maxLinesPerPage = input.maxLinesPerPage ?? DEFAULT_MAX_LINES_PER_PAGE;
      if (!isValidMaxLinesPerPage(maxLinesPerPage)) {
        return err(
          'INVALID_INPUT',
          `1ページ当たり行数 (maxLinesPerPage) は ${MIN_MAX_LINES_PER_PAGE}〜${MAX_MAX_LINES_PER_PAGE} の整数で指定してください。`,
        );
      }

      if (!deps?.textSheetRasterizer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'テキストシートラスタライズ実行ポート (textSheetRasterizer) が設定されていません。',
        );
      }

      const normalizedHeading = input.heading.trim();
      const normalizedSubHeading = input.subHeading?.trim();

      try {
        if (deps.textSheetRasterizer.rasterizeTextSheetToPages) {
          const pages = await deps.textSheetRasterizer.rasterizeTextSheetToPages({
            heading: normalizedHeading,
            ...(normalizedSubHeading ? { subHeading: normalizedSubHeading } : {}),
            lines: input.lines,
            dpi,
            maxLinesPerPage,
          });
          if (pages.length === 0) {
            return err('EXTERNAL_IO_ERROR', '複数頁テキストシートの生成結果が 0 ページです。');
          }
          for (const page of pages) {
            if (!page.pngBytes || page.pngBytes.byteLength === 0) {
              return err('EXTERNAL_IO_ERROR', 'テキストシートの PNG バイト列が空です。');
            }
          }
          return ok(pages);
        }

        const totalPages = Math.max(1, Math.ceil(input.lines.length / maxLinesPerPage));
        const renderedPages: RasterizedPngResult[] = [];
        for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
          const slice = input.lines.slice(
            pageIdx * maxLinesPerPage,
            (pageIdx + 1) * maxLinesPerPage,
          );
          const pageSubHeading = normalizedSubHeading
            ? `${normalizedSubHeading} (${pageIdx + 1}/${totalPages})`
            : `${pageIdx + 1} / ${totalPages} 頁`;
          const rendered = await deps.textSheetRasterizer.rasterizeTextSheetToPng({
            heading: normalizedHeading,
            subHeading: pageSubHeading,
            lines: slice,
            dpi,
          });
          if (!rendered.pngBytes || rendered.pngBytes.byteLength === 0) {
            return err('EXTERNAL_IO_ERROR', 'テキストシートの PNG バイト列が空です。');
          }
          renderedPages.push(rendered);
        }
        return ok(renderedPages);
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : '複数頁テキストシートのラスタライズ中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `テキストシート生成に失敗しました: ${message}`);
      }
    },

    async rasterizeSvgToPng(input: SvgRasterizeInput): Promise<Result<RasterizedPngResult>> {
      const safeSvgRes = validateSafeSvgMarkup(input.svgMarkup);
      if (!safeSvgRes.ok) {
        return safeSvgRes;
      }
      if (!isValidSvgDimension(input.widthPx) || !isValidSvgDimension(input.heightPx)) {
        return err(
          'INVALID_INPUT',
          `出力解像度は ${MIN_SVG_DIMENSION_PX}〜${MAX_SVG_DIMENSION_PX} の整数で指定してください。`,
        );
      }

      const backgroundHex = (input.backgroundHex ?? DEFAULT_SVG_BACKGROUND_HEX).trim();
      if (!HEX_COLOR_PATTERN.test(backgroundHex)) {
        return err('INVALID_INPUT', '背景色 (backgroundHex) は #RRGGBB 形式で指定してください。');
      }

      if (!deps?.svgRasterizer) {
        return err(
          'EXTERNAL_IO_ERROR',
          'SVG ラスタライズ実行ポート (svgRasterizer) が設定されていません。',
        );
      }

      try {
        const rendered = await deps.svgRasterizer.rasterizeSvgToPng({
          svgMarkup: safeSvgRes.value,
          widthPx: input.widthPx,
          heightPx: input.heightPx,
          backgroundHex,
        });
        if (!rendered.pngBytes || rendered.pngBytes.byteLength === 0) {
          return err('EXTERNAL_IO_ERROR', 'SVG ラスタライズ結果の PNG バイト列が空です。');
        }
        return ok(rendered);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : 'SVG ラスタライズ中にエラーが発生しました。';
        return err('EXTERNAL_IO_ERROR', `SVG 画像化に失敗しました: ${message}`);
      }
    },
  };
}

export const defaultBrowserOcrAndPdfInspectAdapter: BrowserOcrAndPdfInspectAdapter =
  createBrowserOcrAndPdfInspectAdapter({
    ocrRunner: browserLocalOcrRunnerPort,
    pdfTextExtractor: browserPdfTextExtractorPort,
    ...(typeof document !== 'undefined' ? { pdfPageRenderer: browserPdfPageRendererPort } : {}),
    localImageOcr: browserLocalImageOcrPort,
    rasterizer: browserPageRasterizerPort,
    imageStitcher: browserImageStitcherPort,
    textSheetRasterizer: browserTextSheetRasterizerPort,
    svgRasterizer: browserSvgRasterizerPort,
  });
