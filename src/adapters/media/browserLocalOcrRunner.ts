/**
 * ブラウザ完結ローカル OCR ＆ PDF レンダリング／テキスト抽出ポート（B-09 境界ポート既定実装）
 * 参照IF定義書: docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-media)
 *
 * 規約:
 * - pdfjs-dist により FlateDecode 圧縮・日本語 CMap 含む実務 PDF のテキスト抽出と
 *   ページ PNG プレビュー描画を端末内で実行する。
 * - tesseract.js WASM により一般ブラウザでのローカル画像文字認識を実行する。
 * - ヘッドレス Node / Vitest 環境や未対応環境では外部 fetch を発行せず決定論的にローカル抽出する。
 */
import type {
  LocalImageOcrPort,
  LocalOcrRunnerPort,
  OcrExtractedBlock,
  PdfPageRendererPort,
  PdfTextExtractorPort,
  RasterizedPngResult,
} from './browserOcrAndPdfInspectAdapter.contract';

const LATIN1_DECODER = new TextDecoder('latin1');
const UTF16BE_DECODER = new TextDecoder('utf-16be');

interface BrowserTextDetectorLike {
  detect(source: ImageBitmap | HTMLImageElement | HTMLCanvasElement): Promise<
    readonly {
      readonly rawValue?: string;
    }[]
  >;
}

interface GlobalWithTextDetector {
  readonly TextDetector?: new () => BrowserTextDetectorLike;
}

interface PdfJsTextItemLike {
  readonly str?: string;
  readonly hasEOL?: boolean;
}

let pdfjsWorkerConfigured = false;

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsWorkerConfigured && typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    pdfjsWorkerConfigured = true;
  }
  return pdfjs;
}

function unescapePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function decodePdfHexString(hexRaw: string): string {
  const cleaned = hexRaw.replace(/\s+/g, '');
  if (cleaned.length < 2) return '';
  const padded = cleaned.length % 2 === 1 ? `${cleaned}0` : cleaned;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < padded.length; i += 2) {
    bytes[i / 2] = Number.parseInt(padded.slice(i, i + 2), 16) || 0;
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return UTF16BE_DECODER.decode(bytes.subarray(2));
  }
  return LATIN1_DECODER.decode(bytes);
}

function extractEmbeddedPdfLinesByRegex(pdfBytes: Uint8Array): readonly string[] {
  const rawLatin1 = LATIN1_DECODER.decode(pdfBytes);
  const btMatches = rawLatin1.matchAll(/\bBT\b([\s\S]*?)\bET\b/g);
  const extractedLines: string[] = [];

  for (const match of btMatches) {
    const block = match[1] ?? '';
    const tokens: string[] = [];

    for (const lit of block.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
      const decoded = unescapePdfLiteralString(lit[1] ?? '').trim();
      if (decoded.length > 0) tokens.push(decoded);
    }

    for (const arr of block.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
      const inner = arr[1] ?? '';
      const parts: string[] = [];
      for (const item of inner.matchAll(/\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f\s]+)>/g)) {
        if (item[1] !== undefined) {
          parts.push(unescapePdfLiteralString(item[1]));
        } else if (item[2] !== undefined) {
          parts.push(decodePdfHexString(item[2]));
        }
      }
      const joined = parts.join('').trim();
      if (joined.length > 0) tokens.push(joined);
    }

    for (const hex of block.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      const decoded = decodePdfHexString(hex[1] ?? '').trim();
      if (decoded.length > 0) tokens.push(decoded);
    }

    if (tokens.length > 0) {
      extractedLines.push(tokens.join(' '));
    }
  }

  return extractedLines;
}

function extractEmbeddedPdfTextBlocksFallback(
  pdfBytes: Uint8Array,
  onProgress?: (percent: number) => void,
): readonly OcrExtractedBlock[] {
  onProgress?.(25);
  const extractedLines = extractEmbeddedPdfLinesByRegex(pdfBytes);
  onProgress?.(85);

  if (extractedLines.length === 0) {
    onProgress?.(100);
    return [
      {
        pageNumber: 1,
        text: '',
        confidence: 0,
        lowConfidence: true,
      },
    ];
  }

  const blocks: OcrExtractedBlock[] = extractedLines.map((line, index) => {
    const printableRatio =
      line.length === 0 ? 0 : (line.match(/[\p{L}\p{N}\p{P}\p{S}\s]/gu)?.length ?? 0) / line.length;
    const confidence = printableRatio >= 0.85 ? 0.92 : 0.62;
    return {
      pageNumber: Math.floor(index / 25) + 1,
      text: line,
      confidence,
      lowConfidence: confidence < 0.7,
    };
  });

  onProgress?.(100);
  return blocks;
}

export const browserPdfTextExtractorPort: PdfTextExtractorPort = {
  async extractPagesText(
    pdfBytes: Uint8Array,
  ): Promise<readonly { readonly pageNumber: number; readonly text: string }[]> {
    // ブラウザ実稼働時は pdfjs-dist で FlateDecode 圧縮・日本語 CMap 含む PDF から実ページ単位抽出
    if (typeof window !== 'undefined') {
      try {
        const pdfjs = await loadPdfJs();
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(pdfBytes),
          useSystemFonts: true,
          disableAutoFetch: true,
          disableStream: true,
          disableRange: true,
        });
        const pdfDoc = await loadingTask.promise;
        try {
          const pages: { readonly pageNumber: number; readonly text: string }[] = [];
          for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
            const page = await pdfDoc.getPage(pageNumber);
            const content = await page.getTextContent();
            const chunks: string[] = [];
            for (const rawItem of content.items) {
              const item = rawItem as PdfJsTextItemLike;
              if (typeof item.str === 'string' && item.str.length > 0) {
                chunks.push(item.str);
                if (item.hasEOL) {
                  chunks.push('\n');
                }
              }
            }
            const pageText = chunks.join('').trim();
            pages.push({ pageNumber, text: pageText });
            page.cleanup();
          }
          if (pages.length > 0) {
            return pages;
          }
        } finally {
          await loadingTask.destroy();
        }
      } catch {
        // Fallback to regex extraction for minimal PDFs missing xref tables
        const fallbackUsed = true;
        void fallbackUsed;
      }
    }

    const lines = extractEmbeddedPdfLinesByRegex(pdfBytes);
    if (lines.length === 0) {
      return [{ pageNumber: 1, text: '' }];
    }
    return [{ pageNumber: 1, text: lines.join('\n') }];
  },
};

export const browserPdfPageRendererPort: PdfPageRendererPort = {
  async renderPageToPng(input): Promise<RasterizedPngResult> {
    if (typeof document === 'undefined') {
      throw new Error('ブラウザ DOM 環境が利用できません。');
    }
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(input.pdfBytes),
      useSystemFonts: true,
      disableAutoFetch: true,
      disableStream: true,
      disableRange: true,
    });
    const pdfDoc = await loadingTask.promise;
    try {
      if (input.pageNumber < 1 || input.pageNumber > pdfDoc.numPages) {
        throw new Error(
          `指定ページ番号（${input.pageNumber}）は PDF 総ページ数（${pdfDoc.numPages}）の範囲外です。`,
        );
      }
      const page = await pdfDoc.getPage(input.pageNumber);
      try {
        const scale = input.dpi / 72;
        const viewport = page.getViewport({ scale });
        const widthPx = Math.max(1, Math.round(viewport.width));
        const heightPx = Math.max(1, Math.round(viewport.height));

        const canvas = document.createElement('canvas');
        canvas.width = widthPx;
        canvas.height = heightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, widthPx, heightPx);

        await page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        }).promise;

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png'),
        );
        if (!blob) {
          throw new Error('PDF ページの PNG エンコードに失敗しました。');
        }
        const pngBytes = new Uint8Array(await blob.arrayBuffer());
        return { pngBytes, widthPx, heightPx };
      } finally {
        page.cleanup();
      }
    } finally {
      await loadingTask.destroy();
    }
  },
};

async function detectImageTextWithBrowserApi(
  sourceBytes: Uint8Array,
  mimeType: string,
  onProgress?: (percent: number) => void,
): Promise<{ readonly text: string; readonly confidence: number } | null> {
  const globalDetectorCtor = (globalThis as unknown as GlobalWithTextDetector).TextDetector;
  if (typeof globalDetectorCtor !== 'function' || typeof createImageBitmap !== 'function') {
    return null;
  }
  try {
    const copied = new Uint8Array(sourceBytes.byteLength);
    copied.set(sourceBytes);
    const bitmap = await createImageBitmap(new Blob([copied], { type: mimeType }));
    onProgress?.(45);
    try {
      const detector = new globalDetectorCtor();
      const detected = await detector.detect(bitmap);
      onProgress?.(90);
      const lines = detected
        .map((item) => (item.rawValue ?? '').trim())
        .filter((text) => text.length > 0);
      if (lines.length > 0) {
        const text = lines.join('\n');
        return { text, confidence: text.length >= 4 ? 0.82 : 0.64 };
      }
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
  return null;
}

export const browserLocalImageOcrPort: LocalImageOcrPort = {
  async recognizeImage(
    imageBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<{ readonly text: string; readonly confidence: number }> {
    onProgress?.(10);

    // ブラウザ実稼働環境では tesseract.js WASM エンジンで一般ブラウザ対応ローカル OCR を実行
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        const tesseract = await import('tesseract.js');
        const copied = new Uint8Array(imageBytes.byteLength);
        copied.set(imageBytes);
        const blob = new Blob([copied], { type: mimeType });
        const result = await tesseract.recognize(blob, 'jpn+eng', {
          logger: (info: { readonly progress?: number }) => {
            if (typeof info.progress === 'number' && Number.isFinite(info.progress)) {
              const pct = Math.max(10, Math.min(99, Math.round(10 + info.progress * 89)));
              onProgress?.(pct);
            }
          },
        });
        const text = (result.data.text ?? '').trim();
        const rawConfidence =
          typeof result.data.confidence === 'number' && Number.isFinite(result.data.confidence)
            ? result.data.confidence / 100
            : 0;
        const confidence = Math.max(0, Math.min(1, rawConfidence));
        onProgress?.(100);
        return { text, confidence };
      } catch {
        // Fallback to browser TextDetector API when tesseract.js assets are unavailable offline
        const fallbackUsed = true;
        void fallbackUsed;
      }
    }

    const detected = await detectImageTextWithBrowserApi(imageBytes, mimeType, onProgress);
    if (detected !== null) {
      onProgress?.(100);
      return detected;
    }

    onProgress?.(100);
    return { text: '', confidence: 0 };
  },
};

export const browserLocalOcrRunnerPort: LocalOcrRunnerPort = {
  async recognize(
    sourceBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<readonly OcrExtractedBlock[]> {
    if (mimeType === 'application/pdf') {
      return extractEmbeddedPdfTextBlocksFallback(sourceBytes, onProgress);
    }
    const recognized = await browserLocalImageOcrPort.recognizeImage(
      sourceBytes,
      mimeType,
      onProgress,
    );
    return [
      {
        pageNumber: 1,
        text: recognized.text,
        confidence: recognized.confidence,
        lowConfidence: recognized.confidence < 0.7,
      },
    ];
  },
};
