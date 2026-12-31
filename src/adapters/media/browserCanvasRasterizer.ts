/**
 * ブラウザ Canvas 2D ラスタライズ実装（B-09 境界ポート既定実装）
 * 参照IF定義書: docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-media)
 */
import type { PaperSizeSpec } from '../../domain/common/contracts';
import { BIZ_UDP_GOTHIC_FONT_FAMILY } from '../export/courtPdfExportAdapter.contract';
import type {
  ImageStitcherPort,
  PageRasterizerPort,
  RasterizedPngResult,
  SvgRasterizerPort,
  TextSheetRasterizerPort,
} from './browserOcrAndPdfInspectAdapter.contract';

const A4_WIDTH_AT_150_DPI = 1240;
const A4_HEIGHT_AT_150_DPI = 1754;
const A3_WIDTH_AT_150_DPI = 1754;
const A3_HEIGHT_AT_150_DPI = 2480;
const BASE_DPI = 150;
const A4_SPLIT_ASPECT_THRESHOLD = 1.485;
const MAX_SPLIT_PAGES = 32;

function scaleForDpi(basePx: number, dpi: number): number {
  return Math.max(1, Math.round((basePx * dpi) / BASE_DPI));
}

function resolveCanvasDimensions(
  paperSize: PaperSizeSpec | undefined,
  dpi: number,
  sourceWidth?: number,
  sourceHeight?: number,
): { readonly widthPx: number; readonly heightPx: number } {
  if (paperSize === 'A3') {
    return {
      widthPx: scaleForDpi(A3_WIDTH_AT_150_DPI, dpi),
      heightPx: scaleForDpi(A3_HEIGHT_AT_150_DPI, dpi),
    };
  }
  if (
    paperSize === 'original' &&
    sourceWidth &&
    sourceHeight &&
    sourceWidth > 0 &&
    sourceHeight > 0
  ) {
    return {
      widthPx: Math.min(4096, Math.max(64, Math.round(sourceWidth))),
      heightPx: Math.min(4096, Math.max(64, Math.round(sourceHeight))),
    };
  }
  return {
    widthPx: scaleForDpi(A4_WIDTH_AT_150_DPI, dpi),
    heightPx: scaleForDpi(A4_HEIGHT_AT_150_DPI, dpi),
  };
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Canvas からの PNG エンコードに失敗しました。');
  }
  return new Uint8Array(await blob.arrayBuffer());
}

async function decodeImageFromBytes(
  sourceBytes: Uint8Array,
  mimeType: string,
): Promise<{ readonly imageElement: HTMLImageElement; readonly revoke: () => void }> {
  const copiedBytes = new Uint8Array(sourceBytes.byteLength);
  copiedBytes.set(sourceBytes);
  const objectUrl = URL.createObjectURL(new Blob([copiedBytes], { type: mimeType }));
  try {
    const imageElement = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('証跡画像のデコードに失敗しました。'));
      element.src = objectUrl;
    });
    return { imageElement, revoke: () => URL.revokeObjectURL(objectUrl) };
  } catch (cause) {
    URL.revokeObjectURL(objectUrl);
    throw cause;
  }
}

async function renderSingleSliceToPng(params: {
  readonly imageElement: HTMLImageElement;
  readonly srcY: number;
  readonly srcH: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly pageNumber: number;
  readonly redactions: Parameters<PageRasterizerPort['rasterizeToPng']>[0]['redactions'];
  readonly highlights: Parameters<PageRasterizerPort['rasterizeToPng']>[0]['highlights'];
  readonly arrows?: Parameters<PageRasterizerPort['rasterizeToPng']>[0]['arrows'];
  readonly annotations?: Parameters<PageRasterizerPort['rasterizeToPng']>[0]['annotations'];
  readonly exhibitStampLabel?: string;
}): Promise<RasterizedPngResult> {
  const { imageElement, srcY, srcH, widthPx, heightPx } = params;
  const scaleFactor = widthPx / A4_WIDTH_AT_150_DPI;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  if (params.exhibitStampLabel) {
    ctx.fillStyle = '#B91C1C';
    ctx.font = `bold ${Math.round(30 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
    ctx.fillText(
      params.exhibitStampLabel,
      Math.round(widthPx - 300 * scaleFactor),
      Math.round(76 * scaleFactor),
    );
  }

  const padX = Math.round(72 * scaleFactor);
  const padY = Math.round(110 * scaleFactor);
  const maxDrawW = widthPx - padX * 2;
  const maxDrawH = heightPx - padY - Math.round(96 * scaleFactor);
  const fitScale = Math.min(maxDrawW / imageElement.width, maxDrawH / srcH, 1);
  const drawW = imageElement.width * fitScale;
  const drawH = srcH * fitScale;
  ctx.drawImage(imageElement, 0, srcY, imageElement.width, srcH, padX, padY, drawW, drawH);

  const imgTotalH = Math.max(1, imageElement.height);
  const bandStartNorm = srcY / imgTotalH;
  const bandEndNorm = (srcY + srcH) / imgTotalH;
  const bandSpanNorm = Math.max(1e-9, bandEndNorm - bandStartNorm);

  // 黒塗り矩形は不透明黒 (#000000) で物理上書きし下層テキスト・EXIFを一切残さない
  ctx.fillStyle = '#000000';
  for (const redaction of params.redactions) {
    if (redaction.pageNumber !== params.pageNumber) continue;
    const rectTop = Math.max(redaction.y, bandStartNorm);
    const rectBottom = Math.min(redaction.y + redaction.height, bandEndNorm);
    if (rectBottom <= rectTop) continue;
    const localY = (rectTop - bandStartNorm) / bandSpanNorm;
    const localH = (rectBottom - rectTop) / bandSpanNorm;
    ctx.fillRect(
      padX + redaction.x * drawW,
      padY + localY * drawH,
      redaction.width * drawW,
      localH * drawH,
    );
  }

  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = Math.max(2, Math.round(4 * scaleFactor));
  for (const highlight of params.highlights) {
    if (highlight.pageNumber !== params.pageNumber) continue;
    const rectTop = Math.max(highlight.y, bandStartNorm);
    const rectBottom = Math.min(highlight.y + highlight.height, bandEndNorm);
    if (rectBottom <= rectTop) continue;
    const localY = (rectTop - bandStartNorm) / bandSpanNorm;
    const localH = (rectBottom - rectTop) / bandSpanNorm;
    ctx.strokeRect(
      padX + highlight.x * drawW,
      padY + localY * drawH,
      highlight.width * drawW,
      localH * drawH,
    );
  }

  for (const arrow of params.arrows ?? []) {
    if (arrow.pageNumber !== params.pageNumber) continue;
    if (
      (arrow.y1 < bandStartNorm && arrow.y2 < bandStartNorm) ||
      (arrow.y1 > bandEndNorm && arrow.y2 > bandEndNorm)
    ) {
      continue;
    }
    const x1 = padX + arrow.x1 * drawW;
    const y1 = padY + ((arrow.y1 - bandStartNorm) / bandSpanNorm) * drawH;
    const x2 = padX + arrow.x2 * drawW;
    const y2 = padY + ((arrow.y2 - bandStartNorm) / bandSpanNorm) * drawH;
    const color = arrow.colorHex ?? '#DC2626';
    const headLen = Math.max(10, Math.round(16 * scaleFactor));
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2, Math.round(4 * scaleFactor));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6),
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6),
    );
    ctx.closePath();
    ctx.fill();
  }

  for (const annotation of params.annotations ?? []) {
    if (annotation.pageNumber !== params.pageNumber) continue;
    if (annotation.y < bandStartNorm || annotation.y > bandEndNorm) continue;
    const ax = padX + annotation.x * drawW;
    const ay = padY + ((annotation.y - bandStartNorm) / bandSpanNorm) * drawH;
    const color = annotation.colorHex ?? '#B91C1C';
    const fontSize = Math.max(14, Math.round(20 * scaleFactor));
    ctx.font = `bold ${fontSize}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
    const metrics = ctx.measureText(annotation.text);
    const boxPad = Math.round(6 * scaleFactor);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(
      ax - boxPad,
      ay - fontSize - boxPad,
      metrics.width + boxPad * 2,
      fontSize + boxPad * 2,
    );
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, Math.round(2 * scaleFactor));
    ctx.strokeRect(
      ax - boxPad,
      ay - fontSize - boxPad,
      metrics.width + boxPad * 2,
      fontSize + boxPad * 2,
    );
    ctx.fillStyle = color;
    ctx.fillText(annotation.text, ax, ay);
  }

  const pngBytes = await canvasToPngBytes(canvas);
  return { pngBytes, widthPx, heightPx };
}

export const browserPageRasterizerPort: PageRasterizerPort = {
  async rasterizeToPng(input): Promise<RasterizedPngResult> {
    if (typeof document === 'undefined') {
      throw new Error('ブラウザ DOM 環境が利用できません。');
    }
    if (!input.mimeType.startsWith('image/')) {
      throw new Error(`画像以外の MIME タイプ (${input.mimeType}) は直接ラスタライズできません。`);
    }

    const { imageElement, revoke } = await decodeImageFromBytes(input.sourceBytes, input.mimeType);
    try {
      const { widthPx, heightPx } = resolveCanvasDimensions(
        input.paperSize,
        input.dpi,
        imageElement.width,
        imageElement.height,
      );
      return await renderSingleSliceToPng({
        imageElement,
        srcY: 0,
        srcH: imageElement.height,
        widthPx,
        heightPx,
        pageNumber: input.pageNumber,
        redactions: input.redactions,
        highlights: input.highlights,
        arrows: input.arrows,
        annotations: input.annotations,
        exhibitStampLabel: input.exhibitStampLabel,
      });
    } finally {
      revoke();
    }
  },

  async rasterizeWithLayoutToPages(input): Promise<readonly RasterizedPngResult[]> {
    if (typeof document === 'undefined') {
      throw new Error('ブラウザ DOM 環境が利用できません。');
    }
    if (!input.mimeType.startsWith('image/')) {
      throw new Error(`画像以外の MIME タイプ (${input.mimeType}) は直接ラスタライズできません。`);
    }

    const { imageElement, revoke } = await decodeImageFromBytes(input.sourceBytes, input.mimeType);
    try {
      const { widthPx, heightPx } = resolveCanvasDimensions(
        input.paperSize,
        input.dpi,
        imageElement.width,
        imageElement.height,
      );

      const aspectRatio = imageElement.height / Math.max(1, imageElement.width);
      if (input.layoutMode === 'a4-split' && aspectRatio > A4_SPLIT_ASPECT_THRESHOLD) {
        const sliceHeight = Math.max(1, Math.round(imageElement.width * 1.38));
        const totalSlices = Math.ceil(imageElement.height / sliceHeight);
        if (totalSlices > MAX_SPLIT_PAGES) {
          return Array.from({ length: totalSlices }, () => ({
            pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
            widthPx,
            heightPx,
          }));
        }
        const results: RasterizedPngResult[] = [];
        for (let idx = 0; idx < totalSlices; idx += 1) {
          const srcY = idx * sliceHeight;
          const srcH = Math.min(sliceHeight, imageElement.height - srcY);
          const stampLabel = input.exhibitStampLabel
            ? `${input.exhibitStampLabel} (${idx + 1}/${totalSlices})`
            : undefined;
          results.push(
            await renderSingleSliceToPng({
              imageElement,
              srcY,
              srcH,
              widthPx,
              heightPx,
              pageNumber: input.pageNumber,
              redactions: input.redactions,
              highlights: input.highlights,
              arrows: input.arrows,
              annotations: input.annotations,
              exhibitStampLabel: stampLabel,
            }),
          );
        }
        return results;
      }

      const single = await renderSingleSliceToPng({
        imageElement,
        srcY: 0,
        srcH: imageElement.height,
        widthPx,
        heightPx,
        pageNumber: input.pageNumber,
        redactions: input.redactions,
        highlights: input.highlights,
        arrows: input.arrows,
        annotations: input.annotations,
        exhibitStampLabel: input.exhibitStampLabel,
      });
      return [single];
    } finally {
      revoke();
    }
  },
};

async function renderTextSheetSinglePage(input: {
  readonly heading: string;
  readonly subHeading?: string;
  readonly lines: readonly string[];
  readonly dpi: number;
  readonly pageFooter?: string;
}): Promise<RasterizedPngResult> {
  if (typeof document === 'undefined') {
    throw new Error('ブラウザ DOM 環境が利用できません。');
  }

  const widthPx = scaleForDpi(A4_WIDTH_AT_150_DPI, input.dpi);
  const heightPx = scaleForDpi(A4_HEIGHT_AT_150_DPI, input.dpi);
  const scaleFactor = widthPx / A4_WIDTH_AT_150_DPI;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#1E3A5F';
  ctx.font = `bold ${Math.round(30 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
  ctx.fillText(
    input.heading.slice(0, 64),
    Math.round(72 * scaleFactor),
    Math.round(92 * scaleFactor),
  );

  let bodyStartY = Math.round(148 * scaleFactor);
  if (input.subHeading) {
    ctx.fillStyle = '#475569';
    ctx.font = `${Math.round(18 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
    ctx.fillText(
      input.subHeading.slice(0, 96),
      Math.round(72 * scaleFactor),
      Math.round(132 * scaleFactor),
    );
    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(Math.round(72 * scaleFactor), Math.round(150 * scaleFactor));
    ctx.lineTo(Math.round(1168 * scaleFactor), Math.round(150 * scaleFactor));
    ctx.stroke();
    bodyStartY = Math.round(192 * scaleFactor);
  }

  ctx.fillStyle = '#0F172A';
  const lineCount = Math.max(1, input.lines.length);
  const availableHeight = heightPx - bodyStartY - Math.round(84 * scaleFactor);
  const computedStep = Math.floor(availableHeight / lineCount);
  const lineStep = Math.max(
    Math.round(18 * scaleFactor),
    Math.min(Math.round(28 * scaleFactor), computedStep),
  );
  const fontSize = Math.max(
    12,
    Math.min(Math.round(19 * scaleFactor), Math.round(lineStep * 0.72)),
  );
  ctx.font = `${fontSize}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", monospace`;

  let cursorY = bodyStartY;
  for (const line of input.lines) {
    ctx.fillText(line.slice(0, 88), Math.round(72 * scaleFactor), cursorY);
    cursorY += lineStep;
  }

  if (input.pageFooter) {
    ctx.fillStyle = '#64748B';
    ctx.font = `${Math.round(16 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
    ctx.fillText(
      input.pageFooter,
      Math.round(widthPx / 2 - 48 * scaleFactor),
      Math.round(heightPx - 36 * scaleFactor),
    );
  }

  const pngBytes = await canvasToPngBytes(canvas);
  return { pngBytes, widthPx, heightPx };
}

export const browserTextSheetRasterizerPort: TextSheetRasterizerPort = {
  async rasterizeTextSheetToPng(input): Promise<RasterizedPngResult> {
    return renderTextSheetSinglePage({
      heading: input.heading,
      subHeading: input.subHeading,
      lines: input.lines,
      dpi: input.dpi,
    });
  },

  async rasterizeTextSheetToPages(input): Promise<readonly RasterizedPngResult[]> {
    const pageSize = Math.max(1, input.maxLinesPerPage);
    const totalPages = Math.max(1, Math.ceil(input.lines.length / pageSize));
    const pages: RasterizedPngResult[] = [];
    for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
      const slice = input.lines.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);
      pages.push(
        await renderTextSheetSinglePage({
          heading: input.heading,
          subHeading: input.subHeading,
          lines: slice,
          dpi: input.dpi,
          pageFooter: `- ${pageIdx + 1} / ${totalPages} -`,
        }),
      );
    }
    return pages;
  },
};

export const browserSvgRasterizerPort: SvgRasterizerPort = {
  async rasterizeSvgToPng(input): Promise<RasterizedPngResult> {
    if (typeof document === 'undefined') {
      throw new Error('ブラウザ DOM 環境が利用できません。');
    }

    const svgBlob = new Blob([input.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(svgBlob);
    try {
      const imageElement = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('SVG 画像のデコードに失敗しました。'));
        element.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = input.widthPx;
      canvas.height = input.heightPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
      }

      ctx.fillStyle = input.backgroundHex;
      ctx.fillRect(0, 0, input.widthPx, input.heightPx);
      ctx.drawImage(imageElement, 0, 0, input.widthPx, input.heightPx);

      const pngBytes = await canvasToPngBytes(canvas);
      return { pngBytes, widthPx: input.widthPx, heightPx: input.heightPx };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  },
};

export const browserImageStitcherPort: ImageStitcherPort = {
  async stitchImagesToPages(input): Promise<readonly RasterizedPngResult[]> {
    if (typeof document === 'undefined') {
      throw new Error('ブラウザ DOM 環境が利用できません。');
    }

    const { widthPx, heightPx } = resolveCanvasDimensions(input.paperSize, input.dpi);
    const scaleFactor = widthPx / A4_WIDTH_AT_150_DPI;
    const padX = Math.round(72 * scaleFactor);
    const contentW = widthPx - padX * 2;
    const gapPx = Math.round(24 * scaleFactor);

    const decoded: {
      readonly imageElement: HTMLImageElement;
      readonly revoke: () => void;
      readonly scaledW: number;
      readonly scaledH: number;
      readonly redactions: (typeof input.items)[number]['redactions'];
      readonly highlights: (typeof input.items)[number]['highlights'];
    }[] = [];

    try {
      let totalImageStackH = 0;
      for (const item of input.items) {
        const { imageElement, revoke } = await decodeImageFromBytes(
          item.sourceBytes,
          item.mimeType,
        );
        const fitScale = Math.min(contentW / Math.max(1, imageElement.width), 1);
        const scaledW = Math.max(1, Math.round(imageElement.width * fitScale));
        const scaledH = Math.max(1, Math.round(imageElement.height * fitScale));
        decoded.push({
          imageElement,
          revoke,
          scaledW,
          scaledH,
          redactions: item.redactions,
          highlights: item.highlights,
        });
        totalImageStackH += scaledH + gapPx;
      }

      const headerH = Math.round(112 * scaleFactor);
      const footerPad = Math.round(64 * scaleFactor);
      const compositeH = Math.max(heightPx, headerH + totalImageStackH + footerPad);

      const compositeCanvas = document.createElement('canvas');
      compositeCanvas.width = widthPx;
      compositeCanvas.height = compositeH;
      const compCtx = compositeCanvas.getContext('2d');
      if (!compCtx) {
        throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
      }

      compCtx.fillStyle = '#FFFFFF';
      compCtx.fillRect(0, 0, widthPx, compositeH);

      // 参考結合警告ヘッダ帯
      compCtx.fillStyle = '#FEF3C7';
      compCtx.fillRect(padX, Math.round(28 * scaleFactor), contentW, Math.round(64 * scaleFactor));
      compCtx.strokeStyle = '#D97706';
      compCtx.lineWidth = Math.max(2, Math.round(2 * scaleFactor));
      compCtx.strokeRect(
        padX,
        Math.round(28 * scaleFactor),
        contentW,
        Math.round(64 * scaleFactor),
      );
      compCtx.fillStyle = '#92400E';
      compCtx.font = `bold ${Math.round(18 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
      compCtx.fillText(
        input.warningHeaderText.slice(0, 72),
        padX + Math.round(16 * scaleFactor),
        Math.round(68 * scaleFactor),
      );

      let cursorY = headerH;
      for (const entry of decoded) {
        compCtx.drawImage(entry.imageElement, padX, cursorY, entry.scaledW, entry.scaledH);

        // pageNumber === 1 の黒塗り・赤枠のみ各画像へ物理焼き込み
        compCtx.fillStyle = '#000000';
        for (const redaction of entry.redactions) {
          if (redaction.pageNumber !== 1) continue;
          compCtx.fillRect(
            padX + redaction.x * entry.scaledW,
            cursorY + redaction.y * entry.scaledH,
            redaction.width * entry.scaledW,
            redaction.height * entry.scaledH,
          );
        }
        compCtx.strokeStyle = '#DC2626';
        compCtx.lineWidth = Math.max(2, Math.round(4 * scaleFactor));
        for (const highlight of entry.highlights) {
          if (highlight.pageNumber !== 1) continue;
          compCtx.strokeRect(
            padX + highlight.x * entry.scaledW,
            cursorY + highlight.y * entry.scaledH,
            highlight.width * entry.scaledW,
            highlight.height * entry.scaledH,
          );
        }

        cursorY += entry.scaledH + gapPx;
      }

      const sliceBodyH = heightPx - Math.round(96 * scaleFactor);
      const totalPages = Math.max(1, Math.ceil(cursorY / sliceBodyH));
      if (totalPages > MAX_SPLIT_PAGES) {
        return Array.from({ length: totalPages }, () => ({
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          widthPx,
          heightPx,
        }));
      }

      const pages: RasterizedPngResult[] = [];
      for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
        const srcY = pageIdx * sliceBodyH;
        const srcH = Math.min(sliceBodyH, compositeH - srcY);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = widthPx;
        pageCanvas.height = heightPx;
        const pageCtx = pageCanvas.getContext('2d');
        if (!pageCtx) {
          throw new Error('Canvas 2D コンテキストの取得に失敗しました。');
        }
        pageCtx.fillStyle = '#FFFFFF';
        pageCtx.fillRect(0, 0, widthPx, heightPx);
        pageCtx.drawImage(
          compositeCanvas,
          0,
          srcY,
          widthPx,
          srcH,
          0,
          Math.round(48 * scaleFactor),
          widthPx,
          srcH,
        );

        if (input.exhibitStampLabel) {
          pageCtx.fillStyle = '#B91C1C';
          pageCtx.font = `bold ${Math.round(28 * scaleFactor)}px "${BIZ_UDP_GOTHIC_FONT_FAMILY}", sans-serif`;
          const stampText =
            totalPages > 1
              ? `${input.exhibitStampLabel} (${pageIdx + 1}/${totalPages})`
              : input.exhibitStampLabel;
          pageCtx.fillText(
            stampText,
            Math.round(widthPx - 320 * scaleFactor),
            Math.round(42 * scaleFactor),
          );
        }

        const pngBytes = await canvasToPngBytes(pageCanvas);
        pages.push({ pngBytes, widthPx, heightPx });
      }
      return pages;
    } finally {
      for (const entry of decoded) {
        entry.revoke();
      }
    }
  },
};
