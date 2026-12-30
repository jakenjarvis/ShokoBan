/**
 * Phase 4 (Red) テスト: B-10 CourtPdfExportAdapter
 * SSOT: docs/interfaces/B10-court-pdf-export-adapter.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-10)
 */
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import * as courtPdfModule from '../courtPdfExportAdapter';
import { courtPdfExportAdapter } from '../courtPdfExportAdapter';
import type {
  CourtPdfExportAdapter,
  CourtPdfExportAdapterDeps,
  PdfExhibitPageInput,
} from '../courtPdfExportAdapter.contract';

// 1x1 白色 PNG（有効な PNG シグネチャ・IHDR・IDAT・IEND）
const MINIMAL_VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('B-10: CourtPdfExportAdapter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B10-C01: generateSubmissionPdf (通常透明OCR層＋黒塗り焼込PNG混在) と generateChartPdf が有効な %PDF- バイナリを生成する', async () => {
      // Act
      const submissionRes = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'Case-A Security Deposit',
        position: 'plaintiff',
        courtName: 'Tokyo Summary Court',
        stampFeeYen: 3000,
        postageHintYen: 6400,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [
          {
            exhibitLabel: 'Ko-1',
            evidenceId: 'E-001',
            title: 'Lease Contract',
            sha256: 'a'.repeat(64),
            lastVerifiedAtIso: '2026-04-01T00:00:00.000Z',
            processingSummary: 'Page 2 redacted',
            basisLawIds: ['LAW-001#art622_2'],
            auditHistorySummary: 'v1 initial',
          },
        ],
        exhibitPages: [
          {
            exhibitLabel: 'Ko-1',
            pages: [
              {
                pageNumber: 1,
                processingMode: 'preserve-with-transparent-ocr-layer',
                originalPageImageOrPdfBytes: MINIMAL_VALID_PNG,
                transparentOcrText: 'Lease contract page 1 OCR text',
              },
              {
                pageNumber: 2,
                processingMode: 'rasterize-burn-in-no-text-layer',
                rasterizedPngBytes: MINIMAL_VALID_PNG,
              },
            ],
          },
        ],
      });

      const chartRes = await courtPdfExportAdapter.generateChartPdf({
        title: 'Party Relation Chart',
        subtitle: 'Case-A',
        svgOrPngBytes: MINIMAL_VALID_PNG,
        relationSummaryLines: ['Party A -> Party B: Lease Agreement'],
      });

      // Assert
      expect(submissionRes.ok && chartRes.ok).toBe(true);
      if (submissionRes.ok && chartRes.ok) {
        const subHeader = new TextDecoder().decode(submissionRes.value.slice(0, 5));
        const chartHeader = new TextDecoder().decode(chartRes.value.slice(0, 5));
        expect(subHeader).toBe('%PDF-');
        expect(chartHeader).toBe('%PDF-');
        expect(submissionRes.value.byteLength).toBeGreaterThan(200);
      }
    });

    it('[Confirmation] B10-C02: createCourtPdfExportAdapter は textSheetRasterizer（複数頁分割）を用いて日本語表紙必須項目・60行超証拠説明書（redactionDetails/検証日時）を無言切捨てゼロで描画する', async () => {
      // Arrange
      const capturedInputs: Array<{ readonly heading: string; readonly lines: readonly string[] }> =
        [];
      const textSheetRasterizer = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_VALID_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeTextSheetToPages: vi.fn(
          async (input: {
            readonly heading: string;
            readonly subHeading?: string;
            readonly lines: readonly string[];
            readonly dpi: number;
            readonly maxLinesPerPage: number;
          }) => {
            capturedInputs.push({ heading: input.heading, lines: input.lines });
            const pageCount = Math.max(1, Math.ceil(input.lines.length / input.maxLinesPerPage));
            return Array.from({ length: pageCount }, () => ({
              pngBytes: MINIMAL_VALID_PNG,
              widthPx: 1240,
              heightPx: 1754,
            }));
          },
        ),
      };
      const factory = (
        courtPdfModule as unknown as {
          createCourtPdfExportAdapter?: (deps?: CourtPdfExportAdapterDeps) => CourtPdfExportAdapter;
        }
      ).createCourtPdfExportAdapter;
      expect(typeof factory).toBe('function');
      if (!factory) return;
      const adapter = factory({ textSheetRasterizer });

      const rows = Array.from({ length: 20 }, (_, i) => ({
        exhibitLabel: `甲第${i + 1}号証`,
        evidenceId: `E-${String(i + 1).padStart(3, '0')}`,
        title: `賃貸借契約書_${i + 1}`,
        sha256: 'a'.repeat(64),
        lastVerifiedAtIso: '2026-04-12T08:00:00.000Z',
        processingSummary: '黒塗り1箇所（EXIF除去）',
        basisLawIds: ['個人情報保護法23条'],
        auditHistorySummary: '改訂なし',
        redactionDetails: [
          {
            pageNumber: 1,
            reason: `第三者口座番号保護_${i + 1}`,
            basisLawIds: ['個人情報保護法23条', '民訴法92条'],
          },
        ],
      }));

      // Act
      const res = await adapter.generateSubmissionPdf({
        caseTitle: '敷金返還請求事件（日本語テスト）',
        position: 'plaintiff',
        courtName: '東京簡易裁判所',
        stampFeeYen: 4000,
        postageHintYen: 6400,
        postageBreakdownNote: '500円×8枚＋100円×24枚',
        originalChecklistItems: ['賃貸借契約書原本', '退去立会確認書原本'],
        copyKind: 'original-sei',
        evidenceDescriptionRows: rows,
        exhibitPages: [],
      });

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(textSheetRasterizer.rasterizeTextSheetToPages).toHaveBeenCalled();
      const allLinesJoined = capturedInputs.flatMap((c) => [c.heading, ...c.lines]).join('\n');
      expect(allLinesJoined).toContain('東京簡易裁判所');
      expect(allLinesJoined).toContain('4,000');
      expect(allLinesJoined).toContain('500円×8枚＋100円×24枚');
      expect(allLinesJoined).toContain('賃貸借契約書原本');
      expect(allLinesJoined).toContain('2026-04-12T08:00:00.000Z');
      expect(allLinesJoined).toContain('第三者口座番号保護_20');
      expect(allLinesJoined).toContain('民訴法92条');
      const loaded = await PDFDocument.load(res.value);
      expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
    });

    it('[Confirmation] B10-C03: generateSubmissionPdf は application/pdf 原本ページ（sourcePdfPageIndex 省略時 pageNumber-1 および明示指定）を透明OCR層付で組み込み、黒塗り焼込PNGと混在出力する', async () => {
      // Arrange: 2-page source PDF
      const srcDoc = await PDFDocument.create();
      srcDoc.addPage([595, 842]);
      srcDoc.addPage([595, 842]);
      const srcPdfBytes = new Uint8Array(await srcDoc.save());

      // Act
      const res = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'PDF Embed Case',
        position: 'plaintiff',
        courtName: 'Tokyo Summary Court',
        stampFeeYen: 3000,
        postageHintYen: 6400,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [],
        exhibitPages: [
          {
            exhibitLabel: 'Ko-1',
            pages: [
              {
                pageNumber: 1,
                processingMode: 'preserve-with-transparent-ocr-layer',
                originalPageImageOrPdfBytes: srcPdfBytes,
                sourceMimeType: 'application/pdf',
                transparentOcrText: 'Original PDF Page 1 OCR',
              },
              {
                pageNumber: 2,
                processingMode: 'rasterize-burn-in-no-text-layer',
                rasterizedPngBytes: MINIMAL_VALID_PNG,
              },
              {
                pageNumber: 3,
                processingMode: 'preserve-with-transparent-ocr-layer',
                originalPageImageOrPdfBytes: srcPdfBytes,
                sourceMimeType: 'application/pdf',
                sourcePdfPageIndex: 1,
                transparentOcrText: 'Original PDF Page 2 Explicit Index OCR',
              },
            ],
          },
        ],
      });

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const loaded = await PDFDocument.load(res.value);
      // 1 cover + 3 exhibit pages = 4 pages
      expect(loaded.getPageCount()).toBe(4);
    });

    it('[Confirmation] B10-C04: generateMintsExhibitPdf は全ページを A4 / A3 にサイズ統一し PDF メタデータを物理クリアする', async () => {
      // Act
      const a4Res = await courtPdfExportAdapter.generateMintsExhibitPdf({
        exhibitLabel: '甲第1号証',
        paperSize: 'A4',
        pages: [
          {
            pageNumber: 1,
            processingMode: 'rasterize-burn-in-no-text-layer',
            rasterizedPngBytes: MINIMAL_VALID_PNG,
          },
        ],
      });
      const a3Res = await courtPdfExportAdapter.generateMintsExhibitPdf({
        exhibitLabel: '甲第2号証',
        paperSize: 'A3',
        pages: [
          {
            pageNumber: 1,
            processingMode: 'rasterize-burn-in-no-text-layer',
            rasterizedPngBytes: MINIMAL_VALID_PNG,
          },
        ],
      });

      // Assert
      expect(a4Res.ok && a3Res.ok).toBe(true);
      if (!a4Res.ok || !a3Res.ok) return;

      const a4Doc = await PDFDocument.load(a4Res.value, { updateMetadata: false });
      const a3Doc = await PDFDocument.load(a3Res.value, { updateMetadata: false });
      expect(a4Doc.getPageCount()).toBe(1);
      expect(a3Doc.getPageCount()).toBe(1);

      const a4Size = a4Doc.getPage(0).getSize();
      const a3Size = a3Doc.getPage(0).getSize();
      expect(Math.round(a4Size.width)).toBe(595);
      expect(Math.round(a4Size.height)).toBe(842);
      expect(Math.round(a3Size.width)).toBe(842);
      expect(Math.round(a3Size.height)).toBe(1191);

      expect(a4Doc.getTitle() ?? '').toBe('');
      expect(a4Doc.getAuthor() ?? '').toBe('');
      expect(a4Doc.getSubject() ?? '').toBe('');
      expect(a4Doc.getKeywords() ?? '').toBe('');
      expect(a4Doc.getCreator() ?? '').toBe('');
      expect(a4Doc.getProducer() ?? '').toBe('');
    });
  });

  describe('[Falsification] 破壊的テスト・空入力・黒塗りページ透明OCR混入即拒否', () => {
    it('[Falsification #1/#2] B10-F01: 空caseTitle・pageNumber<1・空画像バイト列は INVALID_INPUT を返す', async () => {
      // Act
      const emptyTitle = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: '   ',
        position: 'neutral',
        courtName: 'Tokyo',
        stampFeeYen: 1000,
        postageHintYen: 6000,
        copyKind: 'duplicate-fuku',
        evidenceDescriptionRows: [],
        exhibitPages: [],
      });
      const zeroPage = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'Case-A',
        position: 'neutral',
        courtName: 'Tokyo',
        stampFeeYen: 1000,
        postageHintYen: 6000,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [],
        exhibitPages: [
          {
            exhibitLabel: 'Doc-1',
            pages: [
              {
                pageNumber: 0,
                processingMode: 'rasterize-burn-in-no-text-layer',
                rasterizedPngBytes: MINIMAL_VALID_PNG,
              },
            ],
          },
        ],
      });
      const emptyChartBytes = await courtPdfExportAdapter.generateChartPdf({
        title: 'Chart',
        subtitle: 'Sub',
        svgOrPngBytes: new Uint8Array(0),
        relationSummaryLines: [],
      });

      // Assert
      for (const failure of [emptyTitle, zeroPage, emptyChartBytes]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #11] B10-F02: 黒塗り焼込ページへ実行時キャストで transparentOcrText が混入した場合は INVARIANT_VIOLATION で即拒否する', async () => {
      // Arrange
      const tamperedBurnInPage = {
        pageNumber: 2,
        processingMode: 'rasterize-burn-in-no-text-layer',
        rasterizedPngBytes: MINIMAL_VALID_PNG,
        transparentOcrText: 'SECRET_REAL_NAME_SHOULD_NEVER_BE_EMBEDDED',
      } as unknown as PdfExhibitPageInput;

      // Act
      const result = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'Case-A',
        position: 'plaintiff',
        courtName: 'Tokyo',
        stampFeeYen: 1000,
        postageHintYen: 6400,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [],
        exhibitPages: [{ exhibitLabel: 'Ko-1', pages: [tamperedBurnInPage] }],
      });

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVARIANT_VIOLATION');
      }
    });

    it('[Falsification #1/#2/#11] B10-F03: 暗号化PDFは PASSWORD_PROTECTED_PDF、範囲外 sourcePdfPageIndex・空入力は INVALID_INPUT、mints焼込ページOCR混入は INVARIANT_VIOLATION を返す', async () => {
      // Arrange
      const encryptedPdf = new TextEncoder().encode(
        '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R /Encrypt 2 0 R >>\n%%EOF',
      );
      const srcDoc = await PDFDocument.create();
      srcDoc.addPage([595, 842]);
      const onePagePdf = new Uint8Array(await srcDoc.save());

      const tamperedBurnInPage = {
        pageNumber: 1,
        processingMode: 'rasterize-burn-in-no-text-layer',
        rasterizedPngBytes: MINIMAL_VALID_PNG,
        transparentOcrText: 'LEAKED_SECRET_OCR',
      } as unknown as PdfExhibitPageInput;

      // Act
      const encryptedRes = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'Encrypted Test',
        position: 'plaintiff',
        courtName: 'Tokyo',
        stampFeeYen: 1000,
        postageHintYen: 6000,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [],
        exhibitPages: [
          {
            exhibitLabel: 'Ko-1',
            pages: [
              {
                pageNumber: 1,
                processingMode: 'preserve-with-transparent-ocr-layer',
                originalPageImageOrPdfBytes: encryptedPdf,
                sourceMimeType: 'application/pdf',
              },
            ],
          },
        ],
      });
      const outOfRangeIdxRes = await courtPdfExportAdapter.generateSubmissionPdf({
        caseTitle: 'Range Test',
        position: 'plaintiff',
        courtName: 'Tokyo',
        stampFeeYen: 1000,
        postageHintYen: 6000,
        copyKind: 'original-sei',
        evidenceDescriptionRows: [],
        exhibitPages: [
          {
            exhibitLabel: 'Ko-1',
            pages: [
              {
                pageNumber: 1,
                processingMode: 'preserve-with-transparent-ocr-layer',
                originalPageImageOrPdfBytes: onePagePdf,
                sourceMimeType: 'application/pdf',
                sourcePdfPageIndex: 5,
              },
            ],
          },
        ],
      });
      const emptyMintsRes = await courtPdfExportAdapter.generateMintsExhibitPdf({
        exhibitLabel: '   ',
        paperSize: 'A4',
        pages: [],
      });
      const tamperedMintsRes = await courtPdfExportAdapter.generateMintsExhibitPdf({
        exhibitLabel: '甲第1号証',
        paperSize: 'A4',
        pages: [tamperedBurnInPage],
      });

      // Assert
      expect(encryptedRes.ok).toBe(false);
      if (!encryptedRes.ok) expect(encryptedRes.error.code).toBe('PASSWORD_PROTECTED_PDF');

      for (const bad of [outOfRangeIdxRes, emptyMintsRes]) {
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }

      expect(tamperedMintsRes.ok).toBe(false);
      if (!tamperedMintsRes.ok) expect(tamperedMintsRes.error.code).toBe('INVARIANT_VIOLATION');
    });

    it('[Confirmation] B10-C05: createCourtPdfExportAdapter の generateChartPdf は textSheetRasterizer 経由で 1 頁目 PNG＋2 頁目以降 60 行超日本語を無言切捨てゼロ・メタデータ全空で描画する', async () => {
      // Arrange
      const captured: Array<{
        readonly heading: string;
        readonly subHeading?: string;
        readonly lines: readonly string[];
      }> = [];
      const textSheetRasterizer = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_VALID_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeTextSheetToPages: vi.fn(
          async (input: {
            readonly heading: string;
            readonly subHeading?: string;
            readonly lines: readonly string[];
            readonly dpi: number;
            readonly maxLinesPerPage: number;
          }) => {
            captured.push({
              heading: input.heading,
              subHeading: input.subHeading,
              lines: input.lines,
            });
            const pageCount = Math.max(1, Math.ceil(input.lines.length / input.maxLinesPerPage));
            return Array.from({ length: pageCount }, () => ({
              pngBytes: MINIMAL_VALID_PNG,
              widthPx: 1240,
              heightPx: 1754,
            }));
          },
        ),
      };
      const adapter = courtPdfModule.createCourtPdfExportAdapter({ textSheetRasterizer });
      const lines = Array.from(
        { length: 60 },
        (_, idx) => `関係行_${idx + 1}: 山田太郎 → 佐藤花子`,
      );

      // Act
      const chartRes = await adapter.generateChartPdf({
        title: '人物相関図（日本語テスト）',
        subtitle: '事案A：未払報酬請求',
        svgOrPngBytes: MINIMAL_VALID_PNG,
        relationSummaryLines: lines,
      });
      const emptyLinesRes = await adapter.generateChartPdf({
        title: '組織図（関連明細なし）',
        subtitle: '事案A',
        svgOrPngBytes: MINIMAL_VALID_PNG,
        relationSummaryLines: [],
      });

      // Assert
      expect(chartRes.ok && emptyLinesRes.ok).toBe(true);
      if (!chartRes.ok || !emptyLinesRes.ok) return;
      expect(textSheetRasterizer.rasterizeTextSheetToPages).toHaveBeenCalledTimes(2);
      expect(captured[0]?.heading).toBe('人物相関図（日本語テスト）');
      expect(captured[0]?.subHeading).toBe('事案A：未払報酬請求');
      expect(captured[0]?.lines).toHaveLength(60);
      expect(captured[0]?.lines[59]).toContain('関係行_60');
      expect(captured[1]?.lines).toEqual(['（関連明細なし）']);

      const loaded = await PDFDocument.load(chartRes.value, { updateMetadata: false });
      expect(loaded.getPageCount()).toBe(3); // 1 diagram page + 2 rasterized summary pages (ceil(60/44)=2)
      expect(loaded.getTitle() ?? '').toBe('');
      expect(loaded.getAuthor() ?? '').toBe('');
      expect(loaded.getProducer() ?? '').toBe('');
    });

    it('[Confirmation] B10-C06: ヘッドレス generateChartPdf でも 60 行超の relationSummaryLines を無言切捨てせず複数頁へ継続描画する', async () => {
      // Arrange
      const lines = Array.from({ length: 65 }, (_, idx) => `Relation Line ${idx + 1}: A -> B`);

      // Act
      const res = await courtPdfExportAdapter.generateChartPdf({
        title: 'Headless Chart',
        subtitle: 'Multi-page test',
        svgOrPngBytes: MINIMAL_VALID_PNG,
        relationSummaryLines: lines,
      });

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const loaded = await PDFDocument.load(res.value, { updateMetadata: false });
      expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
      expect(loaded.getAuthor() ?? '').toBe('');
    });

    it('[Confirmation] B10-C07: generatePaymentStatementPdf はダミー画像なしで日本語サマリ・60 行超明細・注記を複数頁 A4 PDF 出力しメタデータを全空にする', async () => {
      // Arrange
      const captured: Array<{
        readonly heading: string;
        readonly subHeading?: string;
        readonly lines: readonly string[];
      }> = [];
      const textSheetRasterizer = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_VALID_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeTextSheetToPages: vi.fn(
          async (input: {
            readonly heading: string;
            readonly subHeading?: string;
            readonly lines: readonly string[];
            readonly dpi: number;
            readonly maxLinesPerPage: number;
          }) => {
            captured.push({
              heading: input.heading,
              subHeading: input.subHeading,
              lines: input.lines,
            });
            const pageCount = Math.max(1, Math.ceil(input.lines.length / input.maxLinesPerPage));
            return Array.from({ length: pageCount }, () => ({
              pngBytes: MINIMAL_VALID_PNG,
              widthPx: 1240,
              heightPx: 1754,
            }));
          },
        ),
      };
      const adapter = courtPdfModule.createCourtPdfExportAdapter({ textSheetRasterizer });
      const tableLines = Array.from(
        { length: 55 },
        (_, idx) =>
          `TX-202604${String((idx % 28) + 1).padStart(2, '0')}-${String(idx + 1).padStart(4, '0')} | 50,000円 | 未払`,
      );

      // Act
      const jpRes = await adapter.generatePaymentStatementPdf({
        title: '支払計算書・未払残高一覧',
        subtitle: '事案A / 基準日: 2026-04-30',
        summaryLines: ['未払元本合計: 500,000円', '遅延損害金合計: 12,345円'],
        tableLines,
        disclaimerNote: '本計算書は整理用資料であり法的助言ではありません。',
      });
      const headlessRes = await courtPdfExportAdapter.generatePaymentStatementPdf({
        title: 'Payment Statement',
        subtitle: 'Case A',
        summaryLines: ['Unpaid Principal: 500,000 JPY'],
        tableLines: Array.from({ length: 60 }, (_, idx) => `Row ${idx + 1}: 10,000 JPY`),
      });

      // Assert
      expect(jpRes.ok && headlessRes.ok).toBe(true);
      if (!jpRes.ok || !headlessRes.ok) return;
      expect(textSheetRasterizer.rasterizeTextSheetToPages).toHaveBeenCalledTimes(1);
      expect(captured[0]?.heading).toBe('支払計算書・未払残高一覧');
      expect(captured[0]?.lines).toContain('未払元本合計: 500,000円');
      expect(captured[0]?.lines).toContain('--- 明細一覧 ---');
      expect(captured[0]?.lines).toContain('--- 注記 ---');
      expect(captured[0]?.lines).toContain('本計算書は整理用資料であり法的助言ではありません。');

      const jpDoc = await PDFDocument.load(jpRes.value, { updateMetadata: false });
      const headlessDoc = await PDFDocument.load(headlessRes.value, { updateMetadata: false });
      expect(jpDoc.getPageCount()).toBeGreaterThanOrEqual(2);
      expect(headlessDoc.getPageCount()).toBeGreaterThanOrEqual(2);
      expect(jpDoc.getTitle() ?? '').toBe('');
      expect(jpDoc.getAuthor() ?? '').toBe('');
      expect(jpDoc.getCreator() ?? '').toBe('');
      expect(jpDoc.getProducer() ?? '').toBe('');
    });

    it('[Falsification #1/#8] B10-F04: generatePaymentStatementPdf は空白 title・双方空配列をポート未呼出で INVALID_INPUT、ポート例外を EXTERNAL_IO_ERROR で返す', async () => {
      // Arrange
      const failingRasterizer = {
        rasterizeTextSheetToPng: vi.fn(async () => {
          throw new Error('canvas failed');
        }),
        rasterizeTextSheetToPages: vi.fn(async () => {
          throw new Error('canvas failed');
        }),
      };
      const adapter = courtPdfModule.createCourtPdfExportAdapter({
        textSheetRasterizer: failingRasterizer,
      });

      // Act
      const emptyTitle = await adapter.generatePaymentStatementPdf({
        title: '   ',
        subtitle: 'sub',
        summaryLines: ['合計: 10,000円'],
        tableLines: [],
      });
      const bothEmpty = await adapter.generatePaymentStatementPdf({
        title: '支払計算書',
        subtitle: 'sub',
        summaryLines: [],
        tableLines: [],
      });

      // Assert invalid inputs never invoke rasterizer
      expect(emptyTitle.ok).toBe(false);
      if (!emptyTitle.ok) expect(emptyTitle.error.code).toBe('INVALID_INPUT');
      expect(bothEmpty.ok).toBe(false);
      if (!bothEmpty.ok) expect(bothEmpty.error.code).toBe('INVALID_INPUT');
      expect(failingRasterizer.rasterizeTextSheetToPages).toHaveBeenCalledTimes(0);

      // Act: port exception
      const portError = await adapter.generatePaymentStatementPdf({
        title: '支払計算書',
        subtitle: 'sub',
        summaryLines: ['合計: 10,000円'],
        tableLines: [],
      });
      expect(portError.ok).toBe(false);
      if (!portError.ok) expect(portError.error.code).toBe('EXTERNAL_IO_ERROR');
    });
  });

  describe('[Wave 6] 日本語 Unicode フォント埋込（@pdf-lib/fontkit）＆ 透明 OCR 層', () => {
    const SYSTEM_JP_FONT_BYTES = new Uint8Array(
      readFileSync('/usr/share/fonts/truetype/unifont/unifont_sample.ttf'),
    );

    const makeBaseSubmissionInput = (pages: readonly PdfExhibitPageInput[]) => ({
      caseTitle: '山田太郎 報酬請求事件',
      position: 'plaintiff' as const,
      courtName: '東京簡易裁判所',
      stampFeeYen: 3000,
      postageHintYen: 6400,
      copyKind: 'original-sei' as const,
      evidenceDescriptionRows: [
        {
          exhibitLabel: '甲第1号証',
          evidenceId: 'E-001',
          title: '業務委託契約書',
          sha256: 'a'.repeat(64),
          lastVerifiedAtIso: '2026-04-01T00:00:00.000Z',
          processingSummary: '非黒塗り透明OCR層付',
          basisLawIds: ['LAW-001#art415'],
          auditHistorySummary: 'v1',
        },
      ],
      exhibitPages: [{ exhibitLabel: '甲第1号証', pages }],
    });

    it('[Confirmation] B10-C08: 有効TTF/OTFの unicodeFontProvider 注入時に @pdf-lib/fontkit 自動登録＋日本語透明OCR層（?非置換）・メタデータ全空で生成する', async () => {
      // Arrange
      const adapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => SYSTEM_JP_FONT_BYTES,
        },
      });

      // Act
      const res = await adapter.generateSubmissionPdf(
        makeBaseSubmissionInput([
          {
            pageNumber: 1,
            processingMode: 'preserve-with-transparent-ocr-layer',
            originalPageImageOrPdfBytes: MINIMAL_VALID_PNG,
            transparentOcrText: '業務委託契約書\n報酬金50万円を2026年5月31日までに支払う。',
          },
        ]),
      );

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const pdfText = new TextDecoder('latin1').decode(res.value);
      expect(pdfText.startsWith('%PDF-')).toBe(true);
      expect(pdfText).toContain('/Type /FontDescriptor');
      expect(pdfText).toContain('/ToUnicode');
      const loaded = await PDFDocument.load(res.value, { updateMetadata: false });
      expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
      expect(loaded.getTitle() ?? '').toBe('');
      expect(loaded.getAuthor() ?? '').toBe('');
      expect(loaded.getCreator() ?? '').toBe('');
      expect(loaded.getProducer() ?? '').toBe('');
    });

    it('[Confirmation] B10-C09: unicodeFontProvider が null 返却時は Helvetica フォールバックし、空白のみの transparentOcrText は描画を省略する', async () => {
      // Arrange
      const adapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => null,
        },
      });

      // Act
      const res = await adapter.generateSubmissionPdf(
        makeBaseSubmissionInput([
          {
            pageNumber: 1,
            processingMode: 'preserve-with-transparent-ocr-layer',
            originalPageImageOrPdfBytes: MINIMAL_VALID_PNG,
            transparentOcrText: '   \n\t  ',
          },
        ]),
      );

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const loaded = await PDFDocument.load(res.value, { updateMetadata: false });
      expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
    });

    it('[Falsification #1/#3/#8] B10-F05: 空 Uint8Array(0)・破損フォント・プロバイダ reject は Helvetica へ黙殺フォールバックせず EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const emptyFontAdapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => new Uint8Array(0),
        },
      });
      const corruptFontAdapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => new TextEncoder().encode('NOT_A_VALID_TTF_FONT'),
        },
      });
      const rejectFontAdapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => {
            throw new Error('font load io failure');
          },
        },
      });
      const input = makeBaseSubmissionInput([
        {
          pageNumber: 1,
          processingMode: 'preserve-with-transparent-ocr-layer',
          originalPageImageOrPdfBytes: MINIMAL_VALID_PNG,
          transparentOcrText: '日本語テキスト',
        },
      ]);

      // Act
      const emptyRes = await emptyFontAdapter.generateSubmissionPdf(input);
      const corruptRes = await corruptFontAdapter.generateSubmissionPdf(input);
      const rejectRes = await rejectFontAdapter.generateSubmissionPdf(input);

      // Assert
      for (const failure of [emptyRes, corruptRes, rejectRes]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('EXTERNAL_IO_ERROR');
      }
    });

    it('[Falsification #10/#11] B10-F06: 200行超の日本語透明OCRが安全生成され、黒塗り頁へのOCR混入は Unicodeフォント有効時でも INVARIANT_VIOLATION で拒否する', async () => {
      // Arrange
      const adapter = courtPdfModule.createCourtPdfExportAdapter({
        unicodeFontProvider: {
          loadJapaneseFontBytes: async () => SYSTEM_JP_FONT_BYTES,
        },
      });
      const longOcrText = Array.from(
        { length: 210 },
        (_, i) => `第${i + 1}行：契約履行確認記録`,
      ).join('\n');

      // Act
      const longRes = await adapter.generateSubmissionPdf(
        makeBaseSubmissionInput([
          {
            pageNumber: 1,
            processingMode: 'preserve-with-transparent-ocr-layer',
            originalPageImageOrPdfBytes: MINIMAL_VALID_PNG,
            transparentOcrText: longOcrText,
          },
        ]),
      );
      const leakedRedactedPage = {
        pageNumber: 1,
        processingMode: 'rasterize-burn-in-no-text-layer' as const,
        rasterizedPngBytes: MINIMAL_VALID_PNG,
        transparentOcrText: '漏洩してはならない文字列',
      } as unknown as PdfExhibitPageInput;
      const leakRes = await adapter.generateSubmissionPdf(
        makeBaseSubmissionInput([leakedRedactedPage]),
      );

      // Assert
      expect(longRes.ok).toBe(true);
      expect(leakRes.ok).toBe(false);
      if (!leakRes.ok) expect(leakRes.error.code).toBe('INVARIANT_VIOLATION');
    });
  });
});
