/**
 * 実装 B-13: OfficePreviewAdapter (Phase 2 確定契約)
 * 参照IF定義書: docs/interfaces/B13-office-preview-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  B13OfficePreviewResult,
  OfficePreviewAdapter,
  OfficeSheetPreview,
} from './officePreviewAdapter.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

const MAX_OFFICE_FILE_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_CELLS = 10_000;
const DEFAULT_MAX_CHARS = 100_000;

function hasZipSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) {
    return false;
  }
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];
  return (
    b0 === 0x50 &&
    b1 === 0x4b &&
    ((b2 === 0x03 && b3 === 0x04) || (b2 === 0x05 && b3 === 0x06) || (b2 === 0x07 && b3 === 0x08))
  );
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractDocxParagraphs(
  documentXml: string,
  maxChars: number,
): { readonly paragraphs: readonly string[]; readonly truncated: boolean } {
  const paragraphs: string[] = [];
  let accumulatedChars = 0;
  let truncated = false;

  const paragraphPattern = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let paragraphMatch = paragraphPattern.exec(documentXml);

  while (paragraphMatch !== null) {
    const innerXml = paragraphMatch[1] ?? '';
    const textParts: string[] = [];
    const textPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let textMatch = textPattern.exec(innerXml);
    while (textMatch !== null) {
      textParts.push(decodeXmlEntities(textMatch[1] ?? ''));
      textMatch = textPattern.exec(innerXml);
    }

    const paragraphText = textParts.join('');
    if (paragraphText.length > 0) {
      if (accumulatedChars + paragraphText.length > maxChars) {
        const remaining = maxChars - accumulatedChars;
        if (remaining > 0) {
          paragraphs.push(paragraphText.slice(0, remaining));
        }
        truncated = true;
        break;
      }
      paragraphs.push(paragraphText);
      accumulatedChars += paragraphText.length;
    }

    paragraphMatch = paragraphPattern.exec(documentXml);
  }

  return { paragraphs, truncated };
}

function extractXlsxSheets(
  fileBytes: Uint8Array,
  maxCells: number,
): Result<{ readonly sheets: readonly OfficeSheetPreview[]; readonly truncated: boolean }> {
  try {
    const workbook = XLSX.read(fileBytes, {
      type: 'array',
      cellFormula: false,
      cellHTML: false,
    });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return err('UNSUPPORTED_FORMAT', '有効なワークシートが含まれていません。');
    }

    const sheets: OfficeSheetPreview[] = [];
    let totalCells = 0;
    let truncated = false;

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) {
        continue;
      }
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });

      const boundedRows: string[][] = [];
      for (const rawRow of rawRows) {
        if (totalCells >= maxCells) {
          truncated = true;
          break;
        }
        const stringCells: string[] = [];
        for (const cell of rawRow) {
          if (totalCells >= maxCells) {
            truncated = true;
            break;
          }
          stringCells.push(cell === null || cell === undefined ? '' : String(cell));
          totalCells += 1;
        }
        boundedRows.push(stringCells);
      }

      sheets.push({ sheetName, rows: boundedRows });
      if (truncated) {
        break;
      }
    }

    return ok({ sheets, truncated });
  } catch {
    return err('UNSUPPORTED_FORMAT', '有効な .xlsx ファイルとして解析できませんでした。');
  }
}

export function createB13OfficePreviewAdapter(): OfficePreviewAdapter {
  return {
    async extractReadOnlyPreview(
      fileBytes: Uint8Array,
      kind: 'docx' | 'xlsx',
      options?: { readonly maxCells?: number; readonly maxChars?: number },
    ): Promise<Result<B13OfficePreviewResult>> {
      if (
        !fileBytes ||
        typeof fileBytes.byteLength !== 'number' ||
        fileBytes.byteLength === 0 ||
        fileBytes.byteLength > MAX_OFFICE_FILE_BYTES
      ) {
        return err(
          'INVALID_INPUT',
          'ファイルサイズは 1 バイト以上 50MB 以下である必要があります。',
        );
      }

      const maxCells = options?.maxCells ?? DEFAULT_MAX_CELLS;
      const maxChars = options?.maxChars ?? DEFAULT_MAX_CHARS;
      if (!Number.isInteger(maxCells) || maxCells < 1) {
        return err('INVALID_INPUT', 'maxCells は 1 以上の整数である必要があります。');
      }
      if (!Number.isInteger(maxChars) || maxChars < 1) {
        return err('INVALID_INPUT', 'maxChars は 1 以上の整数である必要があります。');
      }

      if (!hasZipSignature(fileBytes)) {
        return err('UNSUPPORTED_FORMAT', 'OOXML (ZIP) 形式の署名が見つかりませんでした。');
      }

      let archive: JSZip;
      try {
        archive = await JSZip.loadAsync(fileBytes);
      } catch {
        return err('UNSUPPORTED_FORMAT', '破損または未対応の ZIP アーカイブです。');
      }

      if (kind === 'docx') {
        const docXmlEntry = archive.file('word/document.xml');
        if (!docXmlEntry) {
          return err('UNSUPPORTED_FORMAT', 'word/document.xml が含まれない不正な .docx です。');
        }
        const documentXml = await docXmlEntry.async('string');
        const extracted = extractDocxParagraphs(documentXml, maxChars);
        return ok({
          kind: 'docx',
          paragraphs: extracted.paragraphs,
          truncated: extracted.truncated,
        });
      }

      const xlsxResult = extractXlsxSheets(fileBytes, maxCells);
      if (!xlsxResult.ok) {
        return xlsxResult;
      }

      return ok({
        kind: 'xlsx',
        sheets: xlsxResult.value.sheets,
        truncated: xlsxResult.value.truncated,
      });
    },
  };
}
