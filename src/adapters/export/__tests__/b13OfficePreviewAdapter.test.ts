/**
 * Phase 4 (Red) テスト: B-13 OfficePreviewAdapter
 * SSOT: docs/interfaces/B13-office-preview-adapter.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (B13-C01..C02, B13-F01..F02)
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createB13OfficePreviewAdapter } from '../b13OfficePreviewAdapter';

function buildTestXlsxBytes(sheets: Record<string, string[][]>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

async function buildTestDocxBytes(paragraphs: readonly string[]): Promise<Uint8Array> {
  const zip = new JSZip();
  const escapedXml = paragraphs
    .map((text) => {
      const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<w:p><w:r><w:t>${safe}</w:t></w:r></w:p>`;
    })
    .join('');
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${escapedXml}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'uint8array' });
}

describe('B-13: OfficePreviewAdapter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B13-C01: 正常な .xlsx (複数シート・日本語) と .docx を判別共用体で安全に抽出する', async () => {
      // Arrange
      const adapter = createB13OfficePreviewAdapter();
      const xlsxBytes = buildTestXlsxBytes({
        入出金明細: [
          ['日付', '金額'],
          ['2026-04-01', '50000'],
        ],
        備考: [['敷金返還請求']],
      });
      const docxBytes = await buildTestDocxBytes(['第一 請求の趣旨', '金30万円を支払え。']);

      // Act
      const xlsxRes = await adapter.extractReadOnlyPreview(xlsxBytes, 'xlsx');
      const docxRes = await adapter.extractReadOnlyPreview(docxBytes, 'docx');

      // Assert
      expect(xlsxRes.ok).toBe(true);
      expect(docxRes.ok).toBe(true);
      if (xlsxRes.ok && xlsxRes.value.kind === 'xlsx') {
        expect(xlsxRes.value.truncated).toBe(false);
        expect(xlsxRes.value.sheets).toHaveLength(2);
        expect(xlsxRes.value.sheets[0]?.sheetName).toBe('入出金明細');
        expect(xlsxRes.value.sheets[0]?.rows[1]).toEqual(['2026-04-01', '50000']);
      }
      if (docxRes.ok && docxRes.value.kind === 'docx') {
        expect(docxRes.value.truncated).toBe(false);
        expect(docxRes.value.paragraphs).toContain('第一 請求の趣旨');
        expect(docxRes.value.paragraphs).toContain('金30万円を支払え。');
      }
    });

    it('[Confirmation] B13-C02: maxCells / maxChars 上限超過時は安全に打ち切り truncated: true を返す', async () => {
      // Arrange
      const adapter = createB13OfficePreviewAdapter();
      const bigRows = Array.from({ length: 30 }, (_, rowIdx) => [`R${rowIdx}C1`, `R${rowIdx}C2`]);
      const xlsxBytes = buildTestXlsxBytes({ LargeSheet: bigRows });
      const docxBytes = await buildTestDocxBytes(['あ'.repeat(100), 'い'.repeat(100)]);

      // Act
      const xlsxRes = await adapter.extractReadOnlyPreview(xlsxBytes, 'xlsx', { maxCells: 10 });
      const docxRes = await adapter.extractReadOnlyPreview(docxBytes, 'docx', { maxChars: 50 });

      // Assert
      expect(xlsxRes.ok).toBe(true);
      expect(docxRes.ok).toBe(true);
      if (xlsxRes.ok && xlsxRes.value.kind === 'xlsx') {
        expect(xlsxRes.value.truncated).toBe(true);
      }
      if (docxRes.ok && docxRes.value.kind === 'docx') {
        expect(docxRes.value.truncated).toBe(true);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・0バイト・上限超過・破損ZIP・スクリプト文字列無害保持', () => {
    it('[Falsification #1/#10] B13-F01: 0 バイトバッファおよび 50MB 超バイト列は INVALID_INPUT を返す', async () => {
      // Arrange
      const adapter = createB13OfficePreviewAdapter();
      const empty = new Uint8Array(0);
      const fakeOversized = { byteLength: 50 * 1024 * 1024 + 1 } as unknown as Uint8Array;

      // Act
      const emptyRes = await adapter.extractReadOnlyPreview(empty, 'xlsx');
      const hugeRes = await adapter.extractReadOnlyPreview(fakeOversized, 'docx');

      // Assert
      expect(emptyRes.ok).toBe(false);
      expect(hugeRes.ok).toBe(false);
      if (!emptyRes.ok) expect(emptyRes.error.code).toBe('INVALID_INPUT');
      if (!hugeRes.ok) expect(hugeRes.error.code).toBe('INVALID_INPUT');
    });

    it('[Falsification #3/#11] B13-F02: 破損バイナリは UNSUPPORTED_FORMAT を返し、scriptタグ文字列はプレーン文字列として安全に保持する', async () => {
      // Arrange
      const adapter = createB13OfficePreviewAdapter();
      const corrupted = new TextEncoder().encode('not-a-zip-or-ooxml-file');
      const xssCellXlsx = buildTestXlsxBytes({
        Sheet1: [['<script>alert(1)</script>', '通常テキスト']],
      });

      // Act
      const brokenDocx = await adapter.extractReadOnlyPreview(corrupted, 'docx');
      const brokenXlsx = await adapter.extractReadOnlyPreview(corrupted, 'xlsx');
      const xssPreview = await adapter.extractReadOnlyPreview(xssCellXlsx, 'xlsx');

      // Assert
      expect(brokenDocx.ok).toBe(false);
      if (!brokenDocx.ok) expect(brokenDocx.error.code).toBe('UNSUPPORTED_FORMAT');
      expect(brokenXlsx.ok).toBe(false);
      if (!brokenXlsx.ok) expect(brokenXlsx.error.code).toBe('UNSUPPORTED_FORMAT');

      expect(xssPreview.ok).toBe(true);
      if (xssPreview.ok && xssPreview.value.kind === 'xlsx') {
        expect(xssPreview.value.sheets[0]?.rows[0]?.[0]).toBe('<script>alert(1)</script>');
      }
    });
  });
});
