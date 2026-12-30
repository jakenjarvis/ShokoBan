/**
 * Phase 4 (Red) テスト: B-09 BrowserOcrAndPdfInspectAdapter
 * SSOT: docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (B09-C01..C03, B09-F01..F03)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createBrowserOcrAndPdfInspectAdapter,
  defaultBrowserOcrAndPdfInspectAdapter,
} from '../browserOcrAndPdfInspectAdapter';
import type { OcrExtractedBlock } from '../browserOcrAndPdfInspectAdapter.contract';

const MINIMAL_NORMAL_PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n4 0 obj << /Length 12 >> stream\nBT (Hi) Tj ET\nendstream endobj\n%%EOF',
);

const MINIMAL_ENCRYPTED_PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 1 >> endobj\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF',
);

const MINIMAL_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

describe('B-09: BrowserOcrAndPdfInspectAdapter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B09-C01: inspectPdf は通常PDFと /Encrypt 辞書付パスワード保護PDFを正確に判別する', async () => {
      // Arrange
      const adapter = createBrowserOcrAndPdfInspectAdapter();

      // Act
      const normalRes = await adapter.inspectPdf(MINIMAL_NORMAL_PDF);
      const encryptedRes = await adapter.inspectPdf(MINIMAL_ENCRYPTED_PDF);

      // Assert
      expect(normalRes.ok).toBe(true);
      expect(encryptedRes.ok).toBe(true);
      if (normalRes.ok && encryptedRes.ok) {
        expect(normalRes.value.isPasswordProtected).toBe(false);
        expect(normalRes.value.pageCount).toBe(1);
        expect(normalRes.value.hasEmbeddedTextLayer).toBe(true);
        expect(encryptedRes.value.isPasswordProtected).toBe(true);
      }
    });

    it('[Confirmation] B09-C02: rasterizePageWithRedactions は黒塗り済PNGバイト列を返しEXIFや元テキスト層を含まない', async () => {
      // Arrange
      const rasterizer = {
        rasterizeToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer });

      // Act
      const result = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_NORMAL_PDF,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [
          {
            id: 'r1',
            pageNumber: 1,
            x: 0.1,
            y: 0.1,
            width: 0.2,
            height: 0.1,
            reason: '口座番号保護',
          },
        ],
        highlights: [],
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(Array.from(result.value.pngBytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
        expect(result.value.widthPx).toBe(1240);
        expect(result.value.heightPx).toBe(1754);
      }
      expect(rasterizer.rasterizeToPng).toHaveBeenCalledTimes(1);
    });

    it('[Confirmation] B09-C03: extractOcrText は外部通信なしでローカルOCRブロックと進捗を返す', async () => {
      // Arrange
      const progressValues: number[] = [];
      const mockBlocks: readonly OcrExtractedBlock[] = [
        { pageNumber: 1, text: '領収書 合計 50,000円', confidence: 0.92, lowConfidence: false },
        { pageNumber: 1, text: '不鮮明箇所', confidence: 0.52, lowConfidence: true },
      ];
      const ocrRunner = {
        recognize: vi.fn(
          async (_bytes: Uint8Array, _mime: string, onProgress?: (p: number) => void) => {
            onProgress?.(50);
            onProgress?.(100);
            return mockBlocks;
          },
        ),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ ocrRunner });

      // Act
      const result = await adapter.extractOcrText(MINIMAL_PNG, 'image/png', (p: number) =>
        progressValues.push(p),
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(2);
        expect(result.value[1]?.lowConfidence).toBe(true);
      }
      expect(progressValues).toEqual([50, 100]);
    });
  });

  describe('[Falsification] 破壊的テスト・空データ・保護PDFラスタライズ・破損バイナリ', () => {
    it('[Falsification #1/#2] B09-F01: 空バイト列・pageNumber=0・非対応MIMEは INVALID_INPUT を返す', async () => {
      // Arrange
      const adapter = createBrowserOcrAndPdfInspectAdapter();

      // Act
      const emptyInspect = await adapter.inspectPdf(new Uint8Array(0));
      const badMimeOcr = await adapter.extractOcrText(MINIMAL_PNG, 'application/x-msdownload');
      const zeroPageRaster = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 0,
        redactions: [],
        highlights: [],
      });

      // Assert
      for (const failure of [emptyInspect, badMimeOcr, zeroPageRaster]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #11] B09-F02: /Encrypt 辞書付PDFへの rasterizePageWithRedactions は PASSWORD_PROTECTED_PDF を返す', async () => {
      // Arrange
      const rasterizer = { rasterizeToPng: vi.fn() };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer });

      // Act
      const result = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_ENCRYPTED_PDF,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [],
        highlights: [],
      });

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('PASSWORD_PROTECTED_PDF');
      }
      expect(rasterizer.rasterizeToPng).not.toHaveBeenCalled();
    });

    it('[Falsification #3/#8] B09-F03: %PDF-欠落の破損バイナリは UNSUPPORTED_FORMAT、ランタイム例外は EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const failingOcr = {
        recognize: vi.fn(async () => {
          throw new Error('WASM OOM');
        }),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ ocrRunner: failingOcr });

      // Act
      const brokenPdf = await adapter.inspectPdf(new TextEncoder().encode('NOT_A_PDF_HEADER'));
      const ocrCrash = await adapter.extractOcrText(MINIMAL_PNG, 'image/png');

      // Assert
      expect(brokenPdf.ok).toBe(false);
      if (!brokenPdf.ok) {
        expect(brokenPdf.error.code).toBe('UNSUPPORTED_FORMAT');
      }
      expect(ocrCrash.ok).toBe(false);
      if (!ocrCrash.ok) {
        expect(ocrCrash.error.code).toBe('EXTERNAL_IO_ERROR');
      }
    });

    it('[Confirmation] B09-C04: exhibitStampLabel をトリム伝播し rasterizeTextSheetToPng で A4 テキストシート PNG を生成する', async () => {
      // Arrange
      const rasterizer = {
        rasterizeToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const textSheetRasterizer = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer, textSheetRasterizer });

      // Act
      const stamped = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        exhibitStampLabel: '  甲第1号証  ',
      });
      const sheet = await adapter.rasterizeTextSheetToPng({
        heading: '  支払経過一覧  ',
        subHeading: '2026-04-01 時点',
        lines: ['合計未払元金: 300,000円'],
      });

      // Assert
      expect(stamped.ok).toBe(true);
      expect(rasterizer.rasterizeToPng).toHaveBeenCalledWith(
        expect.objectContaining({ exhibitStampLabel: '甲第1号証', dpi: 200 }),
      );
      expect(sheet.ok).toBe(true);
      if (sheet.ok) {
        expect(sheet.value.widthPx).toBe(1240);
      }
      expect(textSheetRasterizer.rasterizeTextSheetToPng).toHaveBeenCalledWith(
        expect.objectContaining({ heading: '支払経過一覧', dpi: 150 }),
      );
    });

    it('[Falsification #1/#2/#8] B09-F04: 空heading・DPI範囲外・81文字超スタンプは INVALID_INPUT、ポート例外は EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const crashingSheet = {
        rasterizeTextSheetToPng: vi.fn(async () => {
          throw new Error('Canvas context unavailable');
        }),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ textSheetRasterizer: crashingSheet });

      // Act
      const emptyHeading = await adapter.rasterizeTextSheetToPng({ heading: '   ', lines: ['a'] });
      const lowDpi = await adapter.rasterizeTextSheetToPng({
        heading: '見出し',
        lines: [],
        dpi: 71,
      });
      const highDpi = await adapter.rasterizeTextSheetToPng({
        heading: '見出し',
        lines: [],
        dpi: 601,
      });
      const longStamp = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        exhibitStampLabel: '甲'.repeat(81),
      });
      const runtimeErr = await adapter.rasterizeTextSheetToPng({
        heading: '正常見出し',
        lines: ['行1'],
      });

      // Assert
      for (const failure of [emptyHeading, lowDpi, highDpi, longStamp]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
      expect(runtimeErr.ok).toBe(false);
      if (!runtimeErr.ok) {
        expect(runtimeErr.error.code).toBe('EXTERNAL_IO_ERROR');
      }
    });

    it('[Confirmation] B09-C05: rasterizeSvgToPng は安全な SVG マークアップを SvgRasterizerPort へ委譲し PNG を返す', async () => {
      // Arrange
      const svgRasterizer = {
        rasterizeSvgToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 960,
          heightPx: 540,
        })),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ svgRasterizer });
      const safeSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="100" height="40" fill="#ffffff" /></svg>';

      // Act
      const res = await adapter.rasterizeSvgToPng({
        svgMarkup: safeSvg,
        widthPx: 960,
        heightPx: 540,
      });

      // Assert
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.widthPx).toBe(960);
        expect(res.value.heightPx).toBe(540);
      }
      expect(svgRasterizer.rasterizeSvgToPng).toHaveBeenCalledWith({
        svgMarkup: safeSvg,
        widthPx: 960,
        heightPx: 540,
        backgroundHex: '#FFFFFF',
      });
    });

    it('[Falsification #1/#2/#8/#11] B09-F05: 危険SVG（script/foreignObject/on*/javascript:/外部href）・サイズ範囲外・不正背景色は INVALID_INPUT でポート未呼出、ポート障害は EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const svgRasterizer = {
        rasterizeSvgToPng: vi.fn(async () => {
          throw new Error('SVG decode failed');
        }),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ svgRasterizer });

      // Act
      const invalidCases = await Promise.all([
        adapter.rasterizeSvgToPng({ svgMarkup: '   ', widthPx: 400, heightPx: 300 }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg><script>alert(1)</script></svg>',
          widthPx: 400,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg><foreignObject><div>x</div></foreignObject></svg>',
          widthPx: 400,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg onload="alert(1)"></svg>',
          widthPx: 400,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg><a href="javascript:alert(1)">x</a></svg>',
          widthPx: 400,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg><image href="https://evil.example/a.png" /></svg>',
          widthPx: 400,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg></svg>',
          widthPx: 63,
          heightPx: 300,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg></svg>',
          widthPx: 400,
          heightPx: 4097,
        }),
        adapter.rasterizeSvgToPng({
          svgMarkup: '<svg></svg>',
          widthPx: 400,
          heightPx: 300,
          backgroundHex: '#ZZZ',
        }),
      ]);

      // Assert invalid inputs never reach port
      for (const failure of invalidCases) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
      expect(svgRasterizer.rasterizeSvgToPng).not.toHaveBeenCalled();

      // Act: runtime failure on valid SVG
      const runtimeFailure = await adapter.rasterizeSvgToPng({
        svgMarkup: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        widthPx: 640,
        heightPx: 360,
      });
      expect(runtimeFailure.ok).toBe(false);
      if (!runtimeFailure.ok) {
        expect(runtimeFailure.error.code).toBe('EXTERNAL_IO_ERROR');
      }
    });

    it('[Confirmation] B09-C06: 既定アダプタの extractOcrText は外部通信ゼロで PDF 埋込テキスト層と進捗をローカル抽出する', async () => {
      // Arrange
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const progressEvents: number[] = [];
      const pdfWithText = new TextEncoder().encode(
        '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 1 >> endobj\n3 0 obj << /Length 42 >> stream\nBT (Invoice 2026-04-25 Total 50000 JPY) Tj ET\nendstream endobj\n%%EOF',
      );

      // Act
      const res = await defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
        pdfWithText,
        'application/pdf',
        (pct) => progressEvents.push(pct),
      );

      // Assert
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.length).toBeGreaterThan(0);
        expect(res.value[0]?.text).toContain('Invoice 2026-04-25 Total 50000 JPY');
        expect(res.value[0]?.lowConfidence).toBe(false);
      }
      expect(progressEvents.length).toBeGreaterThan(0);
      expect(progressEvents[progressEvents.length - 1]).toBe(100);
    });

    it('[Falsification #1/#8/#11] B09-F06: 埋込テキストなし PDF・画像は lowConfidence=true ブロックをローカル返却し、暗号化 PDF は PASSWORD_PROTECTED_PDF で拒否する', async () => {
      // Arrange
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const scannedPdf = new TextEncoder().encode(
        '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 1 >> endobj\n%%EOF',
      );

      // Act
      const scannedRes = await defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
        scannedPdf,
        'application/pdf',
      );
      const encryptedRes = await defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
        MINIMAL_ENCRYPTED_PDF,
        'application/pdf',
      );
      const imageRes = await defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
        MINIMAL_PNG,
        'image/png',
      );

      // Assert
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();

      expect(scannedRes.ok).toBe(true);
      if (scannedRes.ok) {
        expect(scannedRes.value.length).toBeGreaterThan(0);
        expect(scannedRes.value[0]?.lowConfidence).toBe(true);
      }
      expect(encryptedRes.ok).toBe(false);
      if (!encryptedRes.ok) {
        expect(encryptedRes.error.code).toBe('PASSWORD_PROTECTED_PDF');
      }
      expect(imageRes.ok).toBe(true);
      if (imageRes.ok) {
        expect(imageRes.value.length).toBeGreaterThan(0);
        expect(imageRes.value[0]?.lowConfidence).toBe(true);
      }
    });

    it('[Confirmation] B09-C07: rasterizeTextSheetToPages は 120 行日本語シートを無言切捨てせず 3 ページへ自動分割し、専用ポート未実装時も rasterizeTextSheetToPng へフォールバック分割する', async () => {
      // Arrange
      const lines = Array.from({ length: 120 }, (_, i) => `第${i + 1}行: 証拠説明書詳細`);
      const pagedPort = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeTextSheetToPages: vi.fn(
          async (input: {
            readonly lines: readonly string[];
            readonly maxLinesPerPage: number;
          }) => {
            const count = Math.ceil(input.lines.length / input.maxLinesPerPage);
            return Array.from({ length: count }, () => ({
              pngBytes: MINIMAL_PNG,
              widthPx: 1240,
              heightPx: 1754,
            }));
          },
        ),
      };
      const fallbackOnlyPort = {
        rasterizeTextSheetToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const adapterPaged = createBrowserOcrAndPdfInspectAdapter({ textSheetRasterizer: pagedPort });
      const adapterFallback = createBrowserOcrAndPdfInspectAdapter({
        textSheetRasterizer: fallbackOnlyPort,
      });

      // Act
      const resPaged = await adapterPaged.rasterizeTextSheetToPages({
        heading: '  証拠説明書  ',
        lines,
        maxLinesPerPage: 48,
      });
      const resFallback = await adapterFallback.rasterizeTextSheetToPages({
        heading: '証拠説明書',
        lines,
        maxLinesPerPage: 48,
      });

      // Assert
      expect(resPaged.ok).toBe(true);
      if (resPaged.ok) {
        expect(resPaged.value).toHaveLength(3);
      }
      expect(pagedPort.rasterizeTextSheetToPages).toHaveBeenCalledWith(
        expect.objectContaining({ heading: '証拠説明書', dpi: 150, maxLinesPerPage: 48 }),
      );
      expect(resFallback.ok).toBe(true);
      if (resFallback.ok) {
        expect(resFallback.value).toHaveLength(3);
      }
      expect(fallbackOnlyPort.rasterizeTextSheetToPng).toHaveBeenCalledTimes(3);
    });

    it.each<
      [
        string,
        'original' | 'a4-sequential-recommended' | 'a4-split' | 'a3-merge',
        'original' | 'A4' | 'A3' | undefined,
        'original' | 'A4' | 'A3',
      ]
    >([
      ['明示A3最優先', 'a4-split', 'A3', 'A3'],
      ['a3-merge既定A3', 'a3-merge', undefined, 'A3'],
      ['a4-split既定A4', 'a4-split', undefined, 'A4'],
      ['a4-sequential既定A4', 'a4-sequential-recommended', undefined, 'A4'],
      ['original既定original', 'original', undefined, 'original'],
    ])(
      '[Confirmation] B09-C08: rasterizePageWithLayout は用紙サイズ優先順位 (%s) を決定論的に解決し、縦長分割 PNG 配列を返す',
      async (_label, layoutMode, explicitPaperSize, expectedPaperSize) => {
        // Arrange
        const rasterizer = {
          rasterizeToPng: vi.fn(async () => ({
            pngBytes: MINIMAL_PNG,
            widthPx: 1240,
            heightPx: 1754,
          })),
          rasterizeWithLayoutToPages: vi.fn(async () => [
            { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
            { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
          ]),
        };
        const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer });

        // Act
        const res = await adapter.rasterizePageWithLayout({
          sourceBytes: MINIMAL_PNG,
          mimeType: 'image/png',
          pageNumber: 1,
          redactions: [],
          highlights: [],
          layoutMode,
          paperSize: explicitPaperSize,
        });

        // Assert
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value).toHaveLength(2);
        }
        expect(rasterizer.rasterizeWithLayoutToPages).toHaveBeenCalledWith(
          expect.objectContaining({ paperSize: expectedPaperSize, layoutMode, dpi: 200 }),
        );
      },
    );

    it('[Falsification #1/#2/#8] B09-F07: rasterizeTextSheetToPages の空白heading・DPI/maxLinesPerPage範囲外は INVALID_INPUT（ポート未呼出）、ポート例外は EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const crashingPort = {
        rasterizeTextSheetToPng: vi.fn(async () => {
          throw new Error('sheet crash');
        }),
        rasterizeTextSheetToPages: vi.fn(async () => {
          throw new Error('paged sheet crash');
        }),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ textSheetRasterizer: crashingPort });

      // Act
      const invalidCases = await Promise.all([
        adapter.rasterizeTextSheetToPages({ heading: '   ', lines: ['a'] }),
        adapter.rasterizeTextSheetToPages({ heading: '見出し', lines: ['a'], dpi: 71 }),
        adapter.rasterizeTextSheetToPages({ heading: '見出し', lines: ['a'], dpi: 601 }),
        adapter.rasterizeTextSheetToPages({ heading: '見出し', lines: ['a'], maxLinesPerPage: 9 }),
        adapter.rasterizeTextSheetToPages({ heading: '見出し', lines: ['a'], maxLinesPerPage: 81 }),
        adapter.rasterizeTextSheetToPages({
          heading: '見出し',
          lines: ['a'],
          maxLinesPerPage: Number.NaN,
        }),
      ]);

      // Assert
      for (const failure of invalidCases) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(crashingPort.rasterizeTextSheetToPages).not.toHaveBeenCalled();

      const runtimeErr = await adapter.rasterizeTextSheetToPages({
        heading: '正常見出し',
        lines: ['1行目'],
      });
      expect(runtimeErr.ok).toBe(false);
      if (!runtimeErr.ok) expect(runtimeErr.error.code).toBe('EXTERNAL_IO_ERROR');
    });

    it('[Falsification #1/#2/#10/#11] B09-F08: rasterizePageWithLayout は暗号化PDFを PASSWORD_PROTECTED_PDF、不正入力を INVALID_INPUT、a4-split 32頁超過を SIZE_LIMIT_EXCEEDED で拒否する', async () => {
      // Arrange
      const overflowRasterizer = {
        rasterizeToPng: vi.fn(),
        rasterizeWithLayoutToPages: vi.fn(async () =>
          Array.from({ length: 33 }, () => ({
            pngBytes: MINIMAL_PNG,
            widthPx: 1240,
            heightPx: 1754,
          })),
        ),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer: overflowRasterizer });

      // Act
      const encryptedRes = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_ENCRYPTED_PDF,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        layoutMode: 'a4-split',
      });
      const invalidMimeRes = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'application/octet-stream',
        pageNumber: 1,
        redactions: [],
        highlights: [],
      });
      const zeroPageRes = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 0,
        redactions: [],
        highlights: [],
      });
      const longStampRes = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        exhibitStampLabel: '甲'.repeat(81),
      });

      // Assert pre-port rejections
      expect(encryptedRes.ok).toBe(false);
      if (!encryptedRes.ok) expect(encryptedRes.error.code).toBe('PASSWORD_PROTECTED_PDF');
      for (const bad of [invalidMimeRes, zeroPageRes, longStampRes]) {
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }
      expect(overflowRasterizer.rasterizeWithLayoutToPages).not.toHaveBeenCalled();

      // Act: > 32 split pages
      const overflowRes = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        layoutMode: 'a4-split',
      });
      expect(overflowRes.ok).toBe(false);
      if (!overflowRes.ok) expect(overflowRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    });
  });

  describe('[Wave 6] PDF プレビュー描画・ローカル OCR ポート・PDF 黒塗り焼込・複数スクショ参考結合', () => {
    it('[Confirmation] B09-C09: renderPdfPagePreview は非暗号化PDFの頁番号検証と既定DPI(150)解決を行い pdfPageRenderer へ委譲する', async () => {
      // Arrange
      const pdfPageRenderer = {
        renderPageToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ pdfPageRenderer });

      // Act
      const res = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 1,
      });

      // Assert
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.widthPx).toBe(1240);
      }
      expect(pdfPageRenderer.renderPageToPng).toHaveBeenCalledWith({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 1,
        dpi: 150,
      });
    });

    it('[Confirmation] B09-C10: extractOcrText は PDF抽出・スキャンPDF2段階OCR・未提供時空確定・画像OCRと単調整数進捗(0..100)を満たす', async () => {
      // Arrange
      const progressPdf: number[] = [];
      const pdfTextExtractor = {
        extractPagesText: vi.fn(async () => [
          { pageNumber: 1, text: '契約書本文（埋込テキスト）' },
          { pageNumber: 2, text: '   ' },
        ]),
      };
      const pdfPageRenderer = {
        renderPageToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1200,
          heightPx: 1600,
        })),
      };
      const localImageOcr = {
        recognizeImage: vi.fn(
          async (_bytes: Uint8Array, _mime: string, onProg?: (p: number) => void) => {
            onProg?.(50);
            onProg?.(100);
            return { text: 'スキャン頁OCR結果', confidence: 0.62 };
          },
        ),
      };
      const adapterWithScanFallback = createBrowserOcrAndPdfInspectAdapter({
        pdfTextExtractor,
        pdfPageRenderer,
        localImageOcr,
      });
      const adapterWithoutScanPorts = createBrowserOcrAndPdfInspectAdapter({
        pdfTextExtractor: {
          extractPagesText: vi.fn(async () => [{ pageNumber: 1, text: '' }]),
        },
      });

      // Act
      const pdfRes = await adapterWithScanFallback.extractOcrText(
        MINIMAL_NORMAL_PDF,
        'application/pdf',
        (p) => progressPdf.push(p),
      );
      const scannedEmptyRes = await adapterWithoutScanPorts.extractOcrText(
        MINIMAL_NORMAL_PDF,
        'application/pdf',
      );
      const progressImg: number[] = [];
      const imgRes = await adapterWithScanFallback.extractOcrText(MINIMAL_PNG, 'image/png', (p) =>
        progressImg.push(p),
      );

      // Assert
      expect(pdfRes.ok && scannedEmptyRes.ok && imgRes.ok).toBe(true);
      if (pdfRes.ok) {
        expect(pdfRes.value).toHaveLength(2);
        expect(pdfRes.value[0]?.text).toBe('契約書本文（埋込テキスト）');
        expect(pdfRes.value[0]?.lowConfidence).toBe(false);
        expect(pdfRes.value[1]?.text).toBe('スキャン頁OCR結果');
        expect(pdfRes.value[1]?.lowConfidence).toBe(true);
      }
      if (scannedEmptyRes.ok) {
        expect(scannedEmptyRes.value[0]).toEqual({
          pageNumber: 1,
          text: '',
          confidence: 0,
          lowConfidence: true,
        });
      }
      if (imgRes.ok) {
        expect(imgRes.value[0]?.text).toBe('スキャン頁OCR結果');
        expect(imgRes.value[0]?.lowConfidence).toBe(true);
      }
      for (const series of [progressPdf, progressImg]) {
        expect(series.length).toBeGreaterThan(0);
        for (let i = 0; i < series.length; i += 1) {
          const val = series[i] ?? -1;
          expect(Number.isInteger(val) && val >= 0 && val <= 100).toBe(true);
          if (i > 0) expect(val).toBeGreaterThanOrEqual(series[i - 1] ?? 0);
        }
      }
    });

    it('[Confirmation] B09-C11: application/pdf 原本への rasterizePageWithRedactions / rasterizePageWithLayout は pdfPageRenderer でPNG化してから rasterizer へ連鎖委譲する', async () => {
      // Arrange
      const renderedPdfPage = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x99,
      ]);
      const pdfPageRenderer = {
        renderPageToPng: vi.fn(async () => ({
          pngBytes: renderedPdfPage,
          widthPx: 1240,
          heightPx: 1754,
        })),
      };
      const rasterizer = {
        rasterizeToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeWithLayoutToPages: vi.fn(async () => [
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
        ]),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ pdfPageRenderer, rasterizer });
      const pdfCopy = new Uint8Array(MINIMAL_NORMAL_PDF);

      // Act
      const singleRes = await adapter.rasterizePageWithRedactions({
        sourceBytes: pdfCopy,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [
          { id: 'r1', pageNumber: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.05, reason: '住所' },
        ],
        highlights: [],
      });
      const layoutRes = await adapter.rasterizePageWithLayout({
        sourceBytes: pdfCopy,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [
          { id: 'r1', pageNumber: 1, x: 0.1, y: 0.1, width: 0.2, height: 0.05, reason: '住所' },
        ],
        highlights: [],
        layoutMode: 'a4-sequential-recommended',
      });

      // Assert
      expect(singleRes.ok && layoutRes.ok).toBe(true);
      expect(pdfPageRenderer.renderPageToPng).toHaveBeenCalledTimes(2);
      expect(rasterizer.rasterizeToPng).toHaveBeenCalledWith(
        expect.objectContaining({ sourceBytes: renderedPdfPage, mimeType: 'image/png' }),
      );
      expect(rasterizer.rasterizeWithLayoutToPages).toHaveBeenCalledWith(
        expect.objectContaining({ sourceBytes: renderedPdfPage, mimeType: 'image/png' }),
      );
      expect(Array.from(pdfCopy)).toEqual(Array.from(MINIMAL_NORMAL_PDF));
    });

    it('[Confirmation] B09-C12: stitchImagesWithLayout は複数画像のトリム済警告ヘッダ・スタンプ・既定A4/明示A3を imageStitcher へ委譲する', async () => {
      // Arrange
      const imageStitcher = {
        stitchImagesToPages: vi.fn(async () => [
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
        ]),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ imageStitcher });
      const items = [
        {
          sourceBytes: MINIMAL_PNG,
          mimeType: 'image/png' as const,
          redactions: [
            {
              id: 'r1',
              pageNumber: 1,
              x: 0.1,
              y: 0.1,
              width: 0.2,
              height: 0.05,
              reason: '個人情報',
            },
          ],
          highlights: [],
        },
        {
          sourceBytes: MINIMAL_PNG,
          mimeType: 'image/jpeg' as const,
          redactions: [],
          highlights: [],
        },
      ];

      // Act
      const defaultA4 = await adapter.stitchImagesWithLayout({
        items,
        warningHeaderText: '  参考結合資料（原本は個別証跡として保全）  ',
        exhibitStampLabel: '  甲第1号証の1  ',
      });
      const explicitA3 = await adapter.stitchImagesWithLayout({
        items,
        warningHeaderText: '参考結合資料',
        paperSize: 'A3',
        dpi: 200,
      });

      // Assert
      expect(defaultA4.ok && explicitA3.ok).toBe(true);
      if (defaultA4.ok) expect(defaultA4.value).toHaveLength(2);
      expect(imageStitcher.stitchImagesToPages).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          warningHeaderText: '参考結合資料（原本は個別証跡として保全）',
          exhibitStampLabel: '甲第1号証の1',
          paperSize: 'A4',
          dpi: 150,
        }),
      );
      expect(imageStitcher.stitchImagesToPages).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ paperSize: 'A3', dpi: 200 }),
      );
    });

    it('[Falsification #1/#2/#8/#11] B09-F09: renderPdfPagePreview の空/破損/暗号化PDF・範囲外頁/DPI・ポート例外を正しくエラー変換する', async () => {
      // Arrange
      const crashingRenderer = {
        renderPageToPng: vi.fn(async () => {
          throw new Error('pdfjs render crash');
        }),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ pdfPageRenderer: crashingRenderer });

      // Act
      const emptyPdf = await adapter.renderPdfPagePreview({
        pdfBytes: new Uint8Array(0),
        pageNumber: 1,
      });
      const corruptPdf = await adapter.renderPdfPagePreview({
        pdfBytes: new TextEncoder().encode('NOT_A_PDF'),
        pageNumber: 1,
      });
      const encPdf = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_ENCRYPTED_PDF,
        pageNumber: 1,
      });
      const zeroPage = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 0,
      });
      const overPage = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 2,
      });
      const badDpi = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 1,
        dpi: 601,
      });

      // Assert pre-port rejections
      expect(emptyPdf.ok).toBe(false);
      if (!emptyPdf.ok) expect(emptyPdf.error.code).toBe('INVALID_INPUT');
      expect(corruptPdf.ok).toBe(false);
      if (!corruptPdf.ok) expect(corruptPdf.error.code).toBe('UNSUPPORTED_FORMAT');
      expect(encPdf.ok).toBe(false);
      if (!encPdf.ok) expect(encPdf.error.code).toBe('PASSWORD_PROTECTED_PDF');
      for (const bad of [zeroPage, overPage, badDpi]) {
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }
      expect(crashingRenderer.renderPageToPng).toHaveBeenCalledTimes(0);

      // Act: runtime exception
      const crashRes = await adapter.renderPdfPagePreview({
        pdfBytes: MINIMAL_NORMAL_PDF,
        pageNumber: 1,
      });
      expect(crashRes.ok).toBe(false);
      if (!crashRes.ok) expect(crashRes.error.code).toBe('EXTERNAL_IO_ERROR');
    });

    it('[Falsification #1/#8/#11] B09-F10: extractOcrText は暗号化PDF・空/非対応MIME・ポート例外を未捕捉なくResultエラー変換する', async () => {
      // Arrange
      const adapter = createBrowserOcrAndPdfInspectAdapter({
        pdfTextExtractor: {
          extractPagesText: vi.fn(async () => {
            throw new Error('pdf text crash');
          }),
        },
        localImageOcr: {
          recognizeImage: vi.fn(async () => {
            throw new Error('tesseract crash');
          }),
        },
      });

      // Act
      const encPdf = await adapter.extractOcrText(MINIMAL_ENCRYPTED_PDF, 'application/pdf');
      const emptyBytes = await adapter.extractOcrText(new Uint8Array(0), 'image/png');
      const badMime = await adapter.extractOcrText(MINIMAL_PNG, 'audio/mpeg');
      const pdfCrash = await adapter.extractOcrText(MINIMAL_NORMAL_PDF, 'application/pdf');
      const imgCrash = await adapter.extractOcrText(MINIMAL_PNG, 'image/png');

      // Assert
      expect(encPdf.ok).toBe(false);
      if (!encPdf.ok) expect(encPdf.error.code).toBe('PASSWORD_PROTECTED_PDF');
      expect(emptyBytes.ok).toBe(false);
      if (!emptyBytes.ok) expect(emptyBytes.error.code).toBe('INVALID_INPUT');
      expect(badMime.ok).toBe(false);
      if (!badMime.ok) expect(badMime.error.code).toBe('INVALID_INPUT');
      expect(pdfCrash.ok).toBe(false);
      if (!pdfCrash.ok) expect(pdfCrash.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(imgCrash.ok).toBe(false);
      if (!imgCrash.ok) expect(imgCrash.error.code).toBe('EXTERNAL_IO_ERROR');
    });

    it('[Falsification #1/#2/#10/#11] B09-F11: stitchImagesWithLayout は不正入力をポート未呼出で INVALID_INPUT、33頁超過結果を SIZE_LIMIT_EXCEEDED で拒否する', async () => {
      // Arrange
      const overflowStitcher = {
        stitchImagesToPages: vi.fn(async () =>
          Array.from({ length: 33 }, () => ({
            pngBytes: MINIMAL_PNG,
            widthPx: 1240,
            heightPx: 1754,
          })),
        ),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ imageStitcher: overflowStitcher });
      const validItem = {
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png' as const,
        redactions: [],
        highlights: [],
      };

      // Act
      const emptyItems = await adapter.stitchImagesWithLayout({
        items: [],
        warningHeaderText: '警告',
      });
      const tooManyItems = await adapter.stitchImagesWithLayout({
        items: Array.from({ length: 33 }, () => validItem),
        warningHeaderText: '警告',
      });
      const blankWarning = await adapter.stitchImagesWithLayout({
        items: [validItem],
        warningHeaderText: '   ',
      });
      const longStamp = await adapter.stitchImagesWithLayout({
        items: [validItem],
        warningHeaderText: '警告',
        exhibitStampLabel: '甲'.repeat(81),
      });
      const badMime = await adapter.stitchImagesWithLayout({
        items: [
          {
            sourceBytes: MINIMAL_PNG,
            mimeType: 'application/pdf' as unknown as 'image/png',
            redactions: [],
            highlights: [],
          },
        ],
        warningHeaderText: '警告',
      });
      const emptyItemBytes = await adapter.stitchImagesWithLayout({
        items: [{ ...validItem, sourceBytes: new Uint8Array(0) }],
        warningHeaderText: '警告',
      });
      const badDpi = await adapter.stitchImagesWithLayout({
        items: [validItem],
        warningHeaderText: '警告',
        dpi: 71,
      });

      // Assert invalid pre-checks
      for (const bad of [
        emptyItems,
        tooManyItems,
        blankWarning,
        longStamp,
        badMime,
        emptyItemBytes,
        badDpi,
      ]) {
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }
      expect(overflowStitcher.stitchImagesToPages).toHaveBeenCalledTimes(0);

      // Act: > 32 output pages
      const overflowRes = await adapter.stitchImagesWithLayout({
        items: [validItem],
        warningHeaderText: '警告',
      });
      expect(overflowRes.ok).toBe(false);
      if (!overflowRes.ok) expect(overflowRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    });

    it('[Falsification #8/#11] B09-F12: PDF黒塗りラスタライズ時の暗号化PDF・pdfPageRenderer例外・imageStitcher例外を正しく変換する', async () => {
      // Arrange
      const adapter = createBrowserOcrAndPdfInspectAdapter({
        pdfPageRenderer: {
          renderPageToPng: vi.fn(async () => {
            throw new Error('pdf render failed');
          }),
        },
        imageStitcher: {
          stitchImagesToPages: vi.fn(async () => {
            throw new Error('stitch failed');
          }),
        },
      });

      // Act
      const encRes = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_ENCRYPTED_PDF,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [],
        highlights: [],
      });
      const pdfRenderCrash = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_NORMAL_PDF,
        mimeType: 'application/pdf',
        pageNumber: 1,
        redactions: [],
        highlights: [],
      });
      const stitchCrash = await adapter.stitchImagesWithLayout({
        items: [
          { sourceBytes: MINIMAL_PNG, mimeType: 'image/png', redactions: [], highlights: [] },
        ],
        warningHeaderText: '警告',
      });

      // Assert
      expect(encRes.ok).toBe(false);
      if (!encRes.ok) expect(encRes.error.code).toBe('PASSWORD_PROTECTED_PDF');
      expect(pdfRenderCrash.ok).toBe(false);
      if (!pdfRenderCrash.ok) expect(pdfRenderCrash.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(stitchCrash.ok).toBe(false);
      if (!stitchCrash.ok) expect(stitchCrash.error.code).toBe('EXTERNAL_IO_ERROR');
    });

    it('[Confirmation] B09-C13: arrows / annotations を rasterizePageWithRedactions・rasterizePageWithLayout・stitchImagesWithLayout で検証してポートへ伝播する', async () => {
      const rasterizer = {
        rasterizeToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeWithLayoutToPages: vi.fn(async () => [
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
        ]),
      };
      const imageStitcher = {
        stitchImagesToPages: vi.fn(async () => [
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
        ]),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer, imageStitcher });
      const arrows = [
        {
          id: 'arr-1',
          pageNumber: 1,
          x1: 0.1,
          y1: 0.2,
          x2: 0.6,
          y2: 0.4,
          colorHex: '#DC2626',
          label: '署名欄',
        },
      ];
      const annotations = [
        {
          id: 'ann-1',
          pageNumber: 1,
          x: 0.62,
          y: 0.4,
          text: '甲署名と一致',
          colorHex: '#1D4ED8',
          fontSizePx: 16,
        },
      ];

      const r1 = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        arrows,
        annotations,
      });
      const r2 = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        arrows,
        annotations,
      });
      const r3 = await adapter.stitchImagesWithLayout({
        items: [
          {
            sourceBytes: MINIMAL_PNG,
            mimeType: 'image/png',
            redactions: [],
            highlights: [],
            arrows,
            annotations,
          },
        ],
        warningHeaderText: '参考結合資料',
      });

      expect(r1.ok && r2.ok && r3.ok).toBe(true);
      expect(rasterizer.rasterizeToPng).toHaveBeenCalledWith(
        expect.objectContaining({ arrows, annotations }),
      );
      expect(rasterizer.rasterizeWithLayoutToPages).toHaveBeenCalledWith(
        expect.objectContaining({ arrows, annotations }),
      );
      expect(imageStitcher.stitchImagesToPages).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [expect.objectContaining({ arrows, annotations })],
        }),
      );
    });

    it('[Falsification #1/#2] B09-F13: 不正な arrows（長さ0・座標範囲外・不正色）や annotations（空文字・201文字・不正色）はポート呼出前に INVALID_INPUT で拒否する', async () => {
      const rasterizer = {
        rasterizeToPng: vi.fn(async () => ({
          pngBytes: MINIMAL_PNG,
          widthPx: 1240,
          heightPx: 1754,
        })),
        rasterizeWithLayoutToPages: vi.fn(async () => [
          { pngBytes: MINIMAL_PNG, widthPx: 1240, heightPx: 1754 },
        ]),
      };
      const adapter = createBrowserOcrAndPdfInspectAdapter({ rasterizer });

      const zeroLenArrow = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        arrows: [
          {
            id: 'a0',
            pageNumber: 1,
            x1: 0.5,
            y1: 0.5,
            x2: 0.5,
            y2: 0.5,
            colorHex: '#DC2626',
          },
        ],
      });
      const badColorArrow = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        arrows: [
          {
            id: 'ac',
            pageNumber: 1,
            x1: 0.1,
            y1: 0.1,
            x2: 0.5,
            y2: 0.5,
            colorHex: 'red',
          },
        ],
      });
      const blankAnnotation = await adapter.rasterizePageWithRedactions({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        annotations: [
          {
            id: 'n1',
            pageNumber: 1,
            x: 0.2,
            y: 0.2,
            text: '   ',
            colorHex: '#111111',
          },
        ],
      });
      const longAnnotation = await adapter.rasterizePageWithLayout({
        sourceBytes: MINIMAL_PNG,
        mimeType: 'image/png',
        pageNumber: 1,
        redactions: [],
        highlights: [],
        annotations: [
          {
            id: 'n2',
            pageNumber: 1,
            x: 0.2,
            y: 0.2,
            text: 'あ'.repeat(201),
            colorHex: '#111111',
          },
        ],
      });

      for (const bad of [zeroLenArrow, badColorArrow, blankAnnotation, longAnnotation]) {
        expect(bad.ok).toBe(false);
        if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }
      expect(rasterizer.rasterizeToPng).not.toHaveBeenCalled();
      expect(rasterizer.rasterizeWithLayoutToPages).not.toHaveBeenCalled();
    });
  });
});
