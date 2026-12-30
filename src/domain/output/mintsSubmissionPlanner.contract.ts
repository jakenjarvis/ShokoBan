/**
 * IF契約 D-25: MintsSubmissionPlanner
 * 参照IF定義書: docs/interfaces/D25-mints-submission-planner.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type { Result } from '../common/contracts';

export interface MintsCandidateFile {
  readonly evidenceId: string;
  readonly exhibitLabel: string;
  readonly originalTitle: string;
  readonly extension: string;
  readonly sizeBytes: number;
  readonly isPasswordProtectedPdf: boolean;
  readonly pageSizeSpec?: 'A4' | 'A3' | 'other';
}

export interface MintsPlannedFile {
  readonly evidenceId: string;
  readonly safeFileName: string;
  readonly batchIndex: number;
  readonly sizeBytes: number;
  readonly warnings: readonly string[];
}

export interface MultiPartyCsvRow {
  readonly role: 'plaintiff' | 'defendant' | 'third-party';
  readonly name: string;
  readonly postalCode: string;
  readonly address: string;
}

export interface MintsSubmissionPlanner {
  sanitizeFileName(
    baseName: string,
    extension: string,
    usedNames: ReadonlySet<string>,
  ): Result<string>;
  planBatchSubmission(
    files: readonly MintsCandidateFile[],
    maxBatchBytes?: number,
  ): Result<{
    readonly plannedFiles: readonly MintsPlannedFile[];
    readonly totalBatches: number;
    readonly blockingErrors: readonly string[];
  }>;
  validatePasteText(
    text: string,
    limitKind: 'short-400' | 'long-10000',
  ): Result<{
    readonly charCount: number;
    readonly withinLimit: boolean;
    readonly remainingChars: number;
  }>;
  buildMultiPartyCsv(rows: readonly MultiPartyCsvRow[]): Result<string>;
}
