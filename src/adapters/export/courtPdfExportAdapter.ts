/**
 * 実装 B-10: CourtPdfExportAdapter
 * 参照IF定義書: docs/interfaces/B10-court-pdf-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';
import type { DomainErrorCode, PaperSizeSpec, Result } from '../../domain/common/contracts';
import type {
  RasterizedPngResult,
  TextSheetRasterizerPort,
} from '../media/browserOcrAndPdfInspectAdapter.contract';
import {
  BIZ_UDP_GOTHIC_FONT_FAMILY,
  BIZ_UDP_GOTHIC_PUBLIC_FONT_URL,
  BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH,
  type ChartPdfInput,
  type CourtPdfExportAdapter,
  type CourtPdfExportAdapterDeps,
  type CourtSubmissionPdfInput,
  type MintsExhibitPdfInput,
  type PaymentStatementPdfInput,
  type PdfExhibitPageInput,
  type PdfUnicodeFontPort,
} from './courtPdfExportAdapter.contract';

export {
  BIZ_UDP_GOTHIC_FONT_FAMILY,
  BIZ_UDP_GOTHIC_PUBLIC_FONT_URL,
  BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH,
};

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const A3_WIDTH = 841.89;
const A3_HEIGHT = 1190.55;
const DEFAULT_COVER_MAX_LINES = 48;
const DEFAULT_SHEET_MAX_LINES = 44;
const CHART_PAGE_MARGIN = 36;
const LATIN1_DECODER = new TextDecoder('latin1');

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function toWinAnsiSafe(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0x20;
    if (code >= 0x20 && code <= 0x7e) {
      out += ch;
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      out += ' ';
    } else {
      out += '?';
    }
  }
  return out;
}

function isPngBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function isEncryptedPdfBytes(bytes: Uint8Array): boolean {
  if (!isPdfBytes(bytes)) {
    return false;
  }
  return /\/Encrypt\b/.test(LATIN1_DECODER.decode(bytes));
}

function resolvePageDimensions(paperSize?: PaperSizeSpec): readonly [number, number] {
  if (paperSize === 'A3') {
    return [A3_WIDTH, A3_HEIGHT];
  }
  return [A4_WIDTH, A4_HEIGHT];
}

function stripPdfMetadata(pdfDoc: PDFDocument): void {
  pdfDoc.setTitle('');
  pdfDoc.setAuthor('');
  pdfDoc.setSubject('');
  pdfDoc.setKeywords([]);
  pdfDoc.setCreator('');
  pdfDoc.setProducer('');
}

function validateExhibitPageInput(page: PdfExhibitPageInput): Result<void> {
  if (!Number.isInteger(page.pageNumber) || page.pageNumber < 1) {
    return err('INVALID_INPUT', 'pageNumber は1以上の整数である必要があります。');
  }
  if (page.processingMode === 'rasterize-burn-in-no-text-layer') {
    const runtimeRecord = page as unknown as Record<string, unknown>;
    if (runtimeRecord.transparentOcrText !== undefined) {
      return err(
        'INVARIANT_VIOLATION',
        '黒塗り焼き込み対象ページに transparentOcrText が混入しています。下層テキスト残存防止のため出力を拒否しました。',
      );
    }
    if (
      !(page.rasterizedPngBytes instanceof Uint8Array) ||
      page.rasterizedPngBytes.byteLength === 0
    ) {
      return err('INVALID_INPUT', '黒塗り焼き込みページの rasterizedPngBytes が空です。');
    }
    if (!isPngBytes(page.rasterizedPngBytes)) {
      return err(
        'INVALID_INPUT',
        '黒塗り焼き込みページは有効な PNG バイト列である必要があります。',
      );
    }
    return ok(undefined);
  }

  if (
    !(page.originalPageImageOrPdfBytes instanceof Uint8Array) ||
    page.originalPageImageOrPdfBytes.byteLength === 0
  ) {
    return err('INVALID_INPUT', '通常ページの originalPageImageOrPdfBytes が空です。');
  }

  const treatAsPdf =
    page.sourceMimeType === 'application/pdf' || isPdfBytes(page.originalPageImageOrPdfBytes);
  if (treatAsPdf) {
    if (!isPdfBytes(page.originalPageImageOrPdfBytes)) {
      return err('INVALID_INPUT', 'PDF 原本バイト列に有効な %PDF- ヘッダがありません。');
    }
    if (isEncryptedPdfBytes(page.originalPageImageOrPdfBytes)) {
      return err(
        'PASSWORD_PROTECTED_PDF',
        'パスワード保護された PDF は提出用 PDF へ組み込めません。',
      );
    }
    if (
      page.sourcePdfPageIndex !== undefined &&
      (!Number.isInteger(page.sourcePdfPageIndex) || page.sourcePdfPageIndex < 0)
    ) {
      return err('INVALID_INPUT', 'sourcePdfPageIndex は0以上の整数である必要があります。');
    }
  }

  return ok(undefined);
}

function formatPositionJapanese(position: CourtSubmissionPdfInput['position']): string {
  if (position === 'plaintiff') return '原告側提出用';
  if (position === 'defendant') return '被告側提出用';
  return '中立整理資料';
}

function buildCoverAndEvidenceLines(input: CourtSubmissionPdfInput): readonly string[] {
  const copyLabel = input.copyKind === 'original-sei' ? '正本' : '副本';
  const lines: string[] = [
    `事案名: ${input.caseTitle}`,
    `種別: ${copyLabel} / 立場: ${formatPositionJapanese(input.position)}`,
    `提出先裁判所: ${input.courtName}`,
    `印紙代目安: ${input.stampFeeYen.toLocaleString('ja-JP')}円`,
    `予納郵券目安: ${input.postageHintYen.toLocaleString('ja-JP')}円${
      input.postageBreakdownNote ? `（内訳: ${input.postageBreakdownNote}）` : ''
    }`,
  ];

  if (input.originalChecklistItems && input.originalChecklistItems.length > 0) {
    lines.push('------------------------------------------------------------------');
    lines.push('持参原本チェックリスト:');
    for (const item of input.originalChecklistItems) {
      lines.push(`  [ ] ${item}`);
    }
  }

  lines.push('------------------------------------------------------------------');
  lines.push(`証拠説明書（全${input.evidenceDescriptionRows.length}件）`);

  for (const row of input.evidenceDescriptionRows) {
    lines.push(`${row.exhibitLabel} [${row.evidenceId}] ${row.title}`);
    lines.push(`  SHA-256: ${row.sha256} | 最終検証: ${row.lastVerifiedAtIso ?? '未実施'}`);
    lines.push(
      `  加工要約: ${row.processingSummary} | 根拠法令: ${
        row.basisLawIds.length > 0 ? row.basisLawIds.join('、') : '指定なし'
      }`,
    );
    if (row.redactionDetails && row.redactionDetails.length > 0) {
      for (const detail of row.redactionDetails) {
        const lawsSuffix =
          detail.basisLawIds.length > 0 ? `（根拠: ${detail.basisLawIds.join('、')}）` : '';
        lines.push(`  - 黒塗り P.${detail.pageNumber}: ${detail.reason}${lawsSuffix}`);
      }
    }
    if (row.auditHistorySummary) {
      lines.push(`  - 監査履歴: ${row.auditHistorySummary}`);
    }
  }

  return lines;
}

async function rasterizeTextSheets(
  rasterizer: TextSheetRasterizerPort,
  heading: string,
  subHeading: string,
  lines: readonly string[],
  maxLinesPerPage: number,
): Promise<readonly RasterizedPngResult[]> {
  if (rasterizer.rasterizeTextSheetToPages) {
    return rasterizer.rasterizeTextSheetToPages({
      heading,
      subHeading,
      lines,
      dpi: 150,
      maxLinesPerPage,
    });
  }

  const totalPages = Math.max(1, Math.ceil(lines.length / maxLinesPerPage));
  const pages: RasterizedPngResult[] = [];
  for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
    const suffix = totalPages > 1 ? ` (${pageIdx + 1}/${totalPages})` : '';
    pages.push(
      await rasterizer.rasterizeTextSheetToPng({
        heading,
        subHeading: `${subHeading}${suffix}`,
        lines: lines.slice(pageIdx * maxLinesPerPage, (pageIdx + 1) * maxLinesPerPage),
        dpi: 150,
      }),
    );
  }
  return pages;
}

async function embedRasterizedA4Sheets(
  pdfDoc: PDFDocument,
  sheets: readonly RasterizedPngResult[],
): Promise<void> {
  for (const sheetPng of sheets) {
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const embeddedPng = await pdfDoc.embedPng(sheetPng.pngBytes);
    page.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: A4_WIDTH,
      height: A4_HEIGHT,
    });
  }
}

async function resolveOptionalUnicodeFont(
  pdfDoc: PDFDocument,
  deps?: CourtPdfExportAdapterDeps,
): Promise<Result<PDFFont | null>> {
  if (!deps?.unicodeFontProvider) {
    return ok(null);
  }
  let fontBytes: Uint8Array | null;
  try {
    fontBytes = await deps.unicodeFontProvider.loadJapaneseFontBytes();
  } catch {
    return err('EXTERNAL_IO_ERROR', '日本語 Unicode フォントの読み込みに失敗しました。');
  }
  if (fontBytes === null) {
    return ok(null);
  }
  if (!(fontBytes instanceof Uint8Array) || fontBytes.byteLength === 0) {
    return err('EXTERNAL_IO_ERROR', '日本語 Unicode フォントのバイト列が空です。');
  }
  try {
    pdfDoc.registerFontkit(fontkit);
    const embedded = await pdfDoc.embedFont(fontBytes, { subset: true });
    return ok(embedded);
  } catch {
    return err(
      'EXTERNAL_IO_ERROR',
      '日本語 Unicode フォントの埋め込み（fontkit 解析）に失敗しました。',
    );
  }
}

function drawPaginatedLines(params: {
  readonly pdfDoc: PDFDocument;
  readonly startPage: PDFPage;
  readonly startY: number;
  readonly font: PDFFont;
  readonly lines: readonly string[];
  readonly sanitizeForWinAnsi: boolean;
}): void {
  const { pdfDoc, font, lines, sanitizeForWinAnsi } = params;
  let currentPage = params.startPage;
  let cursorY = params.startY;

  for (const line of lines) {
    if (cursorY < 48) {
      currentPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      cursorY = A4_HEIGHT - 56;
    }
    const text = sanitizeForWinAnsi ? toWinAnsiSafe(line) : line;
    currentPage.drawText(text, {
      x: 40,
      y: cursorY,
      size: 9,
      font,
      color: rgb(0.15, 0.15, 0.15),
    });
    cursorY -= 15;
  }
}

function drawTitleHeader(params: {
  readonly page: PDFPage;
  readonly title: string;
  readonly subtitle: string;
  readonly font: PDFFont;
  readonly sanitizeForWinAnsi: boolean;
}): void {
  const { page, title, subtitle, font, sanitizeForWinAnsi } = params;
  page.drawText(sanitizeForWinAnsi ? toWinAnsiSafe(title) : title, {
    x: 40,
    y: A4_HEIGHT - 48,
    size: 14,
    font,
    color: rgb(0.1, 0.1, 0.1),
  });
  if (subtitle.trim().length > 0) {
    page.drawText(sanitizeForWinAnsi ? toWinAnsiSafe(subtitle) : subtitle, {
      x: 40,
      y: A4_HEIGHT - 68,
      size: 10,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
  }
}

function drawAspectFitPngOnPage(
  page: PDFPage,
  pngImage: Awaited<ReturnType<PDFDocument['embedPng']>>,
  box: { readonly x: number; readonly y: number; readonly maxW: number; readonly maxH: number },
): void {
  const fitScale = Math.min(box.maxW / pngImage.width, box.maxH / pngImage.height);
  const drawW = pngImage.width * fitScale;
  const drawH = pngImage.height * fitScale;
  page.drawImage(pngImage, {
    x: box.x + (box.maxW - drawW) / 2,
    y: box.y + (box.maxH - drawH) / 2,
    width: drawW,
    height: drawH,
  });
}

function drawTransparentOcrLayer(params: {
  readonly page: PDFPage;
  readonly text: string;
  readonly font: PDFFont;
  readonly isUnicodeFont: boolean;
}): void {
  const { page, text, font, isUnicodeFont } = params;
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return;
  }
  const { height } = page.getSize();
  const lines = text.split(/\r?\n/);
  let cursorY = Math.max(12, height - 24);
  for (const rawLine of lines) {
    const cleanLine = rawLine.trim();
    if (cleanLine.length === 0) {
      continue;
    }
    const drawable = isUnicodeFont ? cleanLine : toWinAnsiSafe(cleanLine);
    page.drawText(drawable, {
      x: 24,
      y: cursorY,
      size: 6,
      font,
      opacity: 0,
    });
    cursorY = Math.max(12, cursorY - 8);
  }
}

async function appendExhibitPageToDoc(params: {
  readonly pdfDoc: PDFDocument;
  readonly font: PDFFont;
  readonly isUnicodeFont: boolean;
  readonly exhibitLabel: string;
  readonly copyTag?: string;
  readonly runningPageNum?: number;
  readonly pageInput: PdfExhibitPageInput;
  readonly forcedPaperSize?: 'A4' | 'A3';
}): Promise<Result<void>> {
  const {
    pdfDoc,
    font,
    isUnicodeFont,
    exhibitLabel,
    copyTag,
    runningPageNum,
    pageInput,
    forcedPaperSize,
  } = params;
  const targetPaperSize = forcedPaperSize ?? pageInput.paperSize ?? 'A4';
  const [pageW, pageH] = resolvePageDimensions(targetPaperSize);

  if (pageInput.processingMode === 'rasterize-burn-in-no-text-layer') {
    const pdfPage = pdfDoc.addPage([pageW, pageH]);
    const pngImage = await pdfDoc.embedPng(pageInput.rasterizedPngBytes);
    const margin = 24;
    // 黒塗りページは PNG 画像のみ描画し、テキスト描画命令を一切発行しない
    drawAspectFitPngOnPage(pdfPage, pngImage, {
      x: margin,
      y: margin,
      maxW: pageW - margin * 2,
      maxH: pageH - margin * 2,
    });
    return ok(undefined);
  }

  const isSourcePdf =
    pageInput.sourceMimeType === 'application/pdf' ||
    isPdfBytes(pageInput.originalPageImageOrPdfBytes);

  let targetPage: PDFPage;
  if (isSourcePdf) {
    let srcDoc: PDFDocument;
    try {
      srcDoc = await PDFDocument.load(pageInput.originalPageImageOrPdfBytes, {
        ignoreEncryption: false,
      });
    } catch {
      return err('INVALID_INPUT', '原本 PDF の読み込みに失敗しました。');
    }

    const srcIndex = pageInput.sourcePdfPageIndex ?? pageInput.pageNumber - 1;
    if (!Number.isInteger(srcIndex) || srcIndex < 0 || srcIndex >= srcDoc.getPageCount()) {
      return err(
        'INVALID_INPUT',
        `原本 PDF のページインデックス (${srcIndex}) が総ページ数 (${srcDoc.getPageCount()}) の範囲外です。`,
      );
    }

    const [copiedPage] = await pdfDoc.copyPages(srcDoc, [srcIndex]);
    if (!copiedPage) {
      return err('INVALID_INPUT', '原本 PDF ページの複製に失敗しました。');
    }
    if (forcedPaperSize) {
      copiedPage.setSize(pageW, pageH);
    }
    targetPage = pdfDoc.addPage(copiedPage);
  } else {
    targetPage = pdfDoc.addPage([pageW, pageH]);
    if (isPngBytes(pageInput.originalPageImageOrPdfBytes)) {
      const pngImage = await pdfDoc.embedPng(pageInput.originalPageImageOrPdfBytes);
      targetPage.drawImage(pngImage, {
        x: 36,
        y: 56,
        width: pageW - 72,
        height: pageH - 112,
      });
    } else if (isJpegBytes(pageInput.originalPageImageOrPdfBytes)) {
      const jpgImage = await pdfDoc.embedJpg(pageInput.originalPageImageOrPdfBytes);
      targetPage.drawImage(jpgImage, {
        x: 36,
        y: 56,
        width: pageW - 72,
        height: pageH - 112,
      });
    }
  }

  const actualSize = targetPage.getSize();
  if (copyTag !== undefined && runningPageNum !== undefined) {
    const headerText = `${exhibitLabel} [${copyTag}]`;
    targetPage.drawText(isUnicodeFont ? headerText : toWinAnsiSafe(headerText), {
      x: Math.max(24, actualSize.width - 200),
      y: Math.max(24, actualSize.height - 32),
      size: 10,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
    targetPage.drawText(`- ${runningPageNum} -`, {
      x: actualSize.width / 2 - 18,
      y: 22,
      size: 9,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
  }

  // 透明 OCR テキスト層（opacity: 0）
  if (pageInput.transparentOcrText && pageInput.transparentOcrText.trim().length > 0) {
    drawTransparentOcrLayer({
      page: targetPage,
      text: pageInput.transparentOcrText,
      font,
      isUnicodeFont,
    });
  }

  return ok(undefined);
}

function isSafeSameOriginRelativeFontUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return false;
  }
  if (trimmed.includes('\\') || /[\r\n\0]/.test(trimmed)) {
    return false;
  }
  return true;
}

export function createBrowserJapaneseFontProvider(
  fontUrl: string = BIZ_UDP_GOTHIC_PUBLIC_FONT_URL,
): PdfUnicodeFontPort {
  let cached: Uint8Array | null | undefined;
  return {
    async loadJapaneseFontBytes(): Promise<Uint8Array | null> {
      if (cached !== undefined) {
        return cached;
      }
      if (!isSafeSameOriginRelativeFontUrl(fontUrl)) {
        cached = null;
        return null;
      }
      if (typeof fetch !== 'function') {
        cached = null;
        return null;
      }
      try {
        const res = await fetch(fontUrl.trim());
        if (!res.ok) {
          cached = null;
          return null;
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        cached = bytes.byteLength > 0 ? bytes : null;
        return cached;
      } catch {
        cached = null;
        return null;
      }
    },
  };
}

export function createCourtPdfExportAdapter(
  deps?: CourtPdfExportAdapterDeps,
): CourtPdfExportAdapter {
  return {
    async generateSubmissionPdf(input: CourtSubmissionPdfInput): Promise<Result<Uint8Array>> {
      if (typeof input.caseTitle !== 'string' || input.caseTitle.trim().length === 0) {
        return err('INVALID_INPUT', 'caseTitle は空文字にできません。');
      }
      if (!Number.isInteger(input.stampFeeYen) || input.stampFeeYen < 0) {
        return err('INVALID_INPUT', 'stampFeeYen は0以上の整数である必要があります。');
      }
      if (!Number.isInteger(input.postageHintYen) || input.postageHintYen < 0) {
        return err('INVALID_INPUT', 'postageHintYen は0以上の整数である必要があります。');
      }

      // 事前不変条件検証（黒塗り焼込ページOCR混入・暗号化PDF・空バイトを即拒否）
      for (const exhibit of input.exhibitPages) {
        for (const page of exhibit.pages) {
          const validPage = validateExhibitPageInput(page);
          if (!validPage.ok) {
            return validPage;
          }
        }
      }

      try {
        const pdfDoc = await PDFDocument.create({ updateMetadata: false });
        stripPdfMetadata(pdfDoc);
        const unicodeFontRes = await resolveOptionalUnicodeFont(pdfDoc, deps);
        if (!unicodeFontRes.ok) {
          return unicodeFontRes;
        }
        const isUnicodeFont = unicodeFontRes.value !== null;
        const font = unicodeFontRes.value ?? (await pdfDoc.embedFont(StandardFonts.Helvetica));
        const copyTag = input.copyKind === 'original-sei' ? 'ORIGINAL (SEI)' : 'DUPLICATE (FUKU)';
        const copyLabelJa = input.copyKind === 'original-sei' ? '正本' : '副本';

        // 1. 表紙・証拠説明書ページ（複数頁自動分割・日本語完全描画対応）
        const textSheetRasterizer = deps?.textSheetRasterizer;
        if (textSheetRasterizer) {
          const coverLines = buildCoverAndEvidenceLines(input);
          const heading = `提出表紙・証拠説明書（${copyLabelJa}）`;
          const subHeading = `${input.courtName} / ${formatPositionJapanese(input.position)}`;
          const sheetPages = await rasterizeTextSheets(
            textSheetRasterizer,
            heading,
            subHeading,
            coverLines,
            DEFAULT_COVER_MAX_LINES,
          );
          await embedRasterizedA4Sheets(pdfDoc, sheetPages);
        } else {
          // 既定ヘッドレス経路（textSheetRasterizer未注入時も複数頁へ自動折り返し）
          let currentPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          let cursorY = A4_HEIGHT - 56;
          const titleLine = `[${copyTag}] ${input.caseTitle}`;
          currentPage.drawText(isUnicodeFont ? titleLine : toWinAnsiSafe(titleLine), {
            x: 40,
            y: cursorY,
            size: 14,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
          cursorY -= 22;
          const metaLine = `Court: ${input.courtName} | Position: ${input.position} | Stamp: ${input.stampFeeYen} JPY | Postage: ${input.postageHintYen} JPY`;
          currentPage.drawText(isUnicodeFont ? metaLine : toWinAnsiSafe(metaLine), {
            x: 40,
            y: cursorY,
            size: 9,
            font,
            color: rgb(0.25, 0.25, 0.25),
          });
          cursorY -= 24;

          for (const row of input.evidenceDescriptionRows) {
            if (cursorY < 70) {
              currentPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
              cursorY = A4_HEIGHT - 56;
            }
            const line = `${row.exhibitLabel} [${row.evidenceId}] ${row.title} | SHA256:${row.sha256.slice(0, 12)} | Verified:${row.lastVerifiedAtIso ?? 'N/A'} | Laws:${row.basisLawIds.join(',')}`;
            currentPage.drawText(isUnicodeFont ? line : toWinAnsiSafe(line), {
              x: 40,
              y: cursorY,
              size: 8.5,
              font,
              color: rgb(0.1, 0.1, 0.1),
            });
            cursorY -= 14;
          }
        }

        // 2. 各号証ページ（二層出力ポリシー・PDF原本組込厳守）
        let runningPageNum = pdfDoc.getPageCount() + 1;
        for (const exhibit of input.exhibitPages) {
          for (const pageInput of exhibit.pages) {
            const appendRes = await appendExhibitPageToDoc({
              pdfDoc,
              font,
              isUnicodeFont,
              exhibitLabel: exhibit.exhibitLabel,
              copyTag,
              runningPageNum,
              pageInput,
            });
            if (!appendRes.ok) {
              return appendRes;
            }
            runningPageNum += 1;
          }
        }

        stripPdfMetadata(pdfDoc);
        const bytes = await pdfDoc.save({ useObjectStreams: false });
        return ok(new Uint8Array(bytes));
      } catch {
        return err('EXTERNAL_IO_ERROR', '提出用 PDF の生成処理に失敗しました。');
      }
    },

    async generateMintsExhibitPdf(input: MintsExhibitPdfInput): Promise<Result<Uint8Array>> {
      if (typeof input.exhibitLabel !== 'string' || input.exhibitLabel.trim().length === 0) {
        return err('INVALID_INPUT', 'exhibitLabel は空文字にできません。');
      }
      if (!Array.isArray(input.pages) || input.pages.length === 0) {
        return err('INVALID_INPUT', 'mints 提出 PDF には 1 ページ以上が必要です。');
      }
      if (input.paperSize !== 'A4' && input.paperSize !== 'A3') {
        return err(
          'INVALID_INPUT',
          'mints 提出 PDF の paperSize は A4 または A3 のみ指定可能です。',
        );
      }

      for (const page of input.pages) {
        const validPage = validateExhibitPageInput(page);
        if (!validPage.ok) {
          return validPage;
        }
      }

      try {
        const pdfDoc = await PDFDocument.create({ updateMetadata: false });
        stripPdfMetadata(pdfDoc);
        const unicodeFontRes = await resolveOptionalUnicodeFont(pdfDoc, deps);
        if (!unicodeFontRes.ok) {
          return unicodeFontRes;
        }
        const isUnicodeFont = unicodeFontRes.value !== null;
        const font = unicodeFontRes.value ?? (await pdfDoc.embedFont(StandardFonts.Helvetica));

        for (const pageInput of input.pages) {
          const appendRes = await appendExhibitPageToDoc({
            pdfDoc,
            font,
            isUnicodeFont,
            exhibitLabel: input.exhibitLabel.trim(),
            pageInput,
            forcedPaperSize: input.paperSize,
          });
          if (!appendRes.ok) {
            return appendRes;
          }
        }

        stripPdfMetadata(pdfDoc);
        const bytes = await pdfDoc.save({ useObjectStreams: false });
        return ok(new Uint8Array(bytes));
      } catch {
        return err('EXTERNAL_IO_ERROR', 'mints 提出用単体 PDF の生成処理に失敗しました。');
      }
    },

    async generateChartPdf(input: ChartPdfInput): Promise<Result<Uint8Array>> {
      if (typeof input.title !== 'string' || input.title.trim().length === 0) {
        return err('INVALID_INPUT', '相関図 PDF の title は空文字にできません。');
      }
      if (!(input.svgOrPngBytes instanceof Uint8Array) || input.svgOrPngBytes.byteLength === 0) {
        return err('INVALID_INPUT', '相関図画像データ（svgOrPngBytes）が空です。');
      }

      try {
        const pdfDoc = await PDFDocument.create({ updateMetadata: false });
        stripPdfMetadata(pdfDoc);

        const unicodeFontRes = await resolveOptionalUnicodeFont(pdfDoc, deps);
        if (!unicodeFontRes.ok) {
          return unicodeFontRes;
        }
        const unicodeFont = unicodeFontRes.value;
        if (unicodeFont) {
          const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          drawTitleHeader({
            page,
            title: input.title,
            subtitle: input.subtitle,
            font: unicodeFont,
            sanitizeForWinAnsi: false,
          });
          if (isPngBytes(input.svgOrPngBytes)) {
            const pngImage = await pdfDoc.embedPng(input.svgOrPngBytes);
            drawAspectFitPngOnPage(page, pngImage, {
              x: 40,
              y: A4_HEIGHT - 420,
              maxW: A4_WIDTH - 80,
              maxH: 320,
            });
          }
          drawPaginatedLines({
            pdfDoc,
            startPage: page,
            startY: A4_HEIGHT - 450,
            font: unicodeFont,
            lines: input.relationSummaryLines,
            sanitizeForWinAnsi: false,
          });
        } else if (deps?.textSheetRasterizer) {
          // 1頁目: 図表 PNG のみを縦横比保持で A4 36pt マージン内へ描画（WinAnsi 文字化けゼロ）
          const diagramPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          if (isPngBytes(input.svgOrPngBytes)) {
            const pngImage = await pdfDoc.embedPng(input.svgOrPngBytes);
            drawAspectFitPngOnPage(diagramPage, pngImage, {
              x: CHART_PAGE_MARGIN,
              y: CHART_PAGE_MARGIN,
              maxW: A4_WIDTH - CHART_PAGE_MARGIN * 2,
              maxH: A4_HEIGHT - CHART_PAGE_MARGIN * 2,
            });
          }
          // 2頁目以降: タイトル・サブタイトル・関係明細全行を複数頁ラスタライズ出力
          const detailLines =
            input.relationSummaryLines.length > 0
              ? input.relationSummaryLines
              : ['（関連明細なし）'];
          const sheetPages = await rasterizeTextSheets(
            deps.textSheetRasterizer,
            input.title,
            input.subtitle,
            detailLines,
            DEFAULT_SHEET_MAX_LINES,
          );
          await embedRasterizedA4Sheets(pdfDoc, sheetPages);
        } else {
          // ヘッドレス経路: 複数頁継続描画（無言行切捨て禁止）
          const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
          const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          drawTitleHeader({
            page,
            title: input.title,
            subtitle: input.subtitle,
            font,
            sanitizeForWinAnsi: true,
          });
          if (isPngBytes(input.svgOrPngBytes)) {
            const pngImage = await pdfDoc.embedPng(input.svgOrPngBytes);
            drawAspectFitPngOnPage(page, pngImage, {
              x: 40,
              y: A4_HEIGHT - 420,
              maxW: A4_WIDTH - 80,
              maxH: 320,
            });
          }
          drawPaginatedLines({
            pdfDoc,
            startPage: page,
            startY: A4_HEIGHT - 450,
            font,
            lines: input.relationSummaryLines,
            sanitizeForWinAnsi: true,
          });
        }

        stripPdfMetadata(pdfDoc);
        const bytes = await pdfDoc.save({ useObjectStreams: false });
        return ok(new Uint8Array(bytes));
      } catch {
        return err('EXTERNAL_IO_ERROR', '組織図・相関図 PDF の生成処理に失敗しました。');
      }
    },

    async generatePaymentStatementPdf(
      input: PaymentStatementPdfInput,
    ): Promise<Result<Uint8Array>> {
      if (typeof input.title !== 'string' || input.title.trim().length === 0) {
        return err('INVALID_INPUT', '支払計算書 PDF の title は空文字にできません。');
      }
      const summaryLines = Array.isArray(input.summaryLines) ? input.summaryLines : [];
      const tableLines = Array.isArray(input.tableLines) ? input.tableLines : [];
      if (summaryLines.length === 0 && tableLines.length === 0) {
        return err(
          'INVALID_INPUT',
          '支払計算書 PDF には summaryLines または tableLines が 1 行以上必要です。',
        );
      }

      const trimmedDisclaimer = input.disclaimerNote?.trim() ?? '';
      const combinedLines: string[] = [
        ...summaryLines,
        ...(tableLines.length > 0 ? ['--- 明細一覧 ---', ...tableLines] : []),
        ...(trimmedDisclaimer.length > 0 ? ['--- 注記 ---', trimmedDisclaimer] : []),
      ];

      try {
        const pdfDoc = await PDFDocument.create({ updateMetadata: false });
        stripPdfMetadata(pdfDoc);

        const unicodeFontRes = await resolveOptionalUnicodeFont(pdfDoc, deps);
        if (!unicodeFontRes.ok) {
          return unicodeFontRes;
        }
        const unicodeFont = unicodeFontRes.value;
        if (unicodeFont) {
          const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          drawTitleHeader({
            page,
            title: input.title,
            subtitle: input.subtitle,
            font: unicodeFont,
            sanitizeForWinAnsi: false,
          });
          drawPaginatedLines({
            pdfDoc,
            startPage: page,
            startY: A4_HEIGHT - 96,
            font: unicodeFont,
            lines: combinedLines,
            sanitizeForWinAnsi: false,
          });
        } else if (deps?.textSheetRasterizer) {
          const sheetPages = await rasterizeTextSheets(
            deps.textSheetRasterizer,
            input.title,
            input.subtitle,
            combinedLines,
            DEFAULT_SHEET_MAX_LINES,
          );
          await embedRasterizedA4Sheets(pdfDoc, sheetPages);
        } else {
          const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
          const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
          drawTitleHeader({
            page,
            title: input.title,
            subtitle: input.subtitle,
            font,
            sanitizeForWinAnsi: true,
          });
          drawPaginatedLines({
            pdfDoc,
            startPage: page,
            startY: A4_HEIGHT - 96,
            font,
            lines: combinedLines,
            sanitizeForWinAnsi: true,
          });
        }

        stripPdfMetadata(pdfDoc);
        const bytes = await pdfDoc.save({ useObjectStreams: false });
        return ok(new Uint8Array(bytes));
      } catch {
        return err('EXTERNAL_IO_ERROR', '支払計算書 PDF の生成処理に失敗しました。');
      }
    },
  };
}

export const courtPdfExportAdapter: CourtPdfExportAdapter = createCourtPdfExportAdapter();
