/**
 * Phase 4 Green: B-08 OfficePreviewAdapter
 * 参照IF定義書: docs/interfaces/B08-office-preview-adapter.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import type { Result } from '../../domain/contracts';
import type {
  OfficePreviewAdapterContract,
  OfficePreviewResult,
} from './officePreviewAdapter.contract';

export const officePreviewAdapter: OfficePreviewAdapterContract = {
  async extractReadOnlyPreview(
    fileName: string,
    buffer: ArrayBuffer,
  ): Promise<Result<OfficePreviewResult>> {
    if (!fileName.trim() || buffer.byteLength === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'ファイル名またはファイル本体が空です。' },
      };
    }
    const lower = fileName.toLowerCase();
    try {
      if (lower.endsWith('.docx')) {
        const res = await mammoth.extractRawText({ arrayBuffer: buffer });
        return {
          ok: true,
          value: { kind: 'docx', textPreview: res.value || '（本文テキストなし）' },
        };
      }
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const wb = XLSX.read(buffer, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        const csv = firstSheet ? XLSX.utils.sheet_to_csv(wb.Sheets[firstSheet]) : '';
        return { ok: true, value: { kind: 'xlsx', textPreview: csv || '（シートデータなし）' } };
      }
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Word (.docx) または Excel (.xlsx / .xls) を選択してください。',
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: 'PARSE_FAILED',
          message: 'Officeファイルの読取専用プレビュー解析に失敗しました。',
        },
      };
    }
  },
};
