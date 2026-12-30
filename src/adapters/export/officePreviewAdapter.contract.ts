/**
 * IF契約 B-08: OfficePreviewAdapter
 * 参照IF定義書: docs/interfaces/B08-office-preview-adapter.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { Result as CommonResult } from '../../domain/common/contracts';
import type { Result } from '../../domain/contracts';

export interface OfficePreviewResult {
  readonly kind: 'docx' | 'xlsx';
  readonly textPreview: string;
}

export interface OfficePreviewAdapterContract {
  extractReadOnlyPreview(
    fileName: string,
    buffer: ArrayBuffer,
  ): Promise<Result<OfficePreviewResult>>;
}

/**
 * IF契約 B-13（Phase 2 確定）: OfficePreviewAdapter
 * 参照IF定義書: docs/interfaces/B13-office-preview-adapter.md
 */
export interface OfficeSheetPreview {
  readonly sheetName: string;
  readonly rows: readonly (readonly string[])[];
}

export type B13OfficePreviewResult =
  | { readonly kind: 'docx'; readonly paragraphs: readonly string[]; readonly truncated: boolean }
  | {
      readonly kind: 'xlsx';
      readonly sheets: readonly OfficeSheetPreview[];
      readonly truncated: boolean;
    };

export interface OfficePreviewAdapter {
  extractReadOnlyPreview(
    fileBytes: Uint8Array,
    kind: 'docx' | 'xlsx',
    options?: { readonly maxCells?: number; readonly maxChars?: number },
  ): Promise<CommonResult<B13OfficePreviewResult>>;
}
