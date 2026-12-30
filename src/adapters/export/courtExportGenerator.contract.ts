/**
 * IF契約 B-07: CourtExportGenerator
 * 参照IF定義書: docs/interfaces/B07-court-export-generator.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type {
  ClockPort,
  OutputPosition,
  ReconciledScheduleStatus,
  Result,
} from '../../domain/contracts';

export interface CourtExportGeneratorDeps {
  readonly clock?: ClockPort;
}

export interface CourtExportGeneratorContract {
  detectPdfPasswordProtected(bytes: Uint8Array): Promise<boolean>;
  generateSubmissionSummaryPdf(params: {
    readonly caseTitle: string;
    readonly position: OutputPosition;
    readonly courtName: string;
    readonly exhibits: readonly {
      readonly displayLabel: string;
      readonly evidenceId: string;
      readonly title: string;
      readonly sha256: string;
      readonly processingSummary: string;
    }[];
    readonly includeRasterizedRedactionDemoPage?: boolean;
  }): Promise<Result<Uint8Array>>;
  generatePaymentLedgerExcel(params: {
    readonly caseTitle: string;
    readonly reconciled: readonly ReconciledScheduleStatus[];
    readonly delayDamagesYen: number;
    readonly stampDutyYen: number;
  }): Result<Uint8Array>;
  generateMintsZipBundle(params: {
    readonly files: readonly {
      readonly name: string;
      readonly content: string | Uint8Array;
      readonly batchIndex: number;
    }[];
  }): Promise<Result<Uint8Array>>;
}
