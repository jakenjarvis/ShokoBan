/**
 * IF契約 B-15: ECertifiedMailDocxAdapter
 * 参照IF定義書: docs/interfaces/B15-e-certified-mail-docx-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import type { Result } from '../../domain/common/contracts';
import type { ECertifiedMailDocumentPlan } from '../../domain/output/certifiedMailFormatter.contract';

export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const;

export interface ECertifiedMailDocxOutput {
  readonly fileName: string;
  readonly docxBytes: Uint8Array;
  readonly mimeType: typeof DOCX_MIME_TYPE;
  readonly estimatedPages: number;
}

export interface ECertifiedMailDocxAdapter {
  generateDocx(input: {
    readonly plan: ECertifiedMailDocumentPlan;
    readonly fileNameBase?: string;
  }): Promise<Result<ECertifiedMailDocxOutput>>;
}
