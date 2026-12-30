/**
 * IF契約 B-12: MintsZipExportAdapter
 * 参照IF定義書: docs/interfaces/B12-mints-zip-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import type { Result } from '../../domain/common/contracts';

export interface MintsZipEntryInput {
  readonly batchIndex: number;
  readonly safeFileName: string;
  readonly bytes: Uint8Array;
}

export interface MintsZipBatchOutput {
  readonly batchIndex: number;
  readonly archiveFileName: string;
  readonly zipBytes: Uint8Array;
  readonly entryCount: number;
}

export interface MintsZipExportAdapter {
  generateBatchZips(input: {
    readonly entries: readonly MintsZipEntryInput[];
    readonly manifestText: string;
    readonly multiPartyCsvText?: string;
    readonly maxBatchBytes?: number;
  }): Promise<Result<readonly MintsZipBatchOutput[]>>;
}
