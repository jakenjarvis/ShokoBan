/**
 * IF契約 D-23: ExhibitNumberingAndBriefEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D23-exhibit-numbering-and-brief-engine.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type {
  EvidenceDescriptionRow,
  EvidenceRedactionSummaryItem,
  NameDisplayMode,
  OutputPosition,
  Result,
} from '../common/contracts';

export interface ExhibitSourceItem {
  readonly evidenceId: string;
  readonly title: string;
  readonly groupKey?: string;
  readonly branchIndex?: number;
  readonly sha256: string;
  readonly lastVerifiedAtIso: string | null;
  readonly processingSummary: string;
  readonly basisLawIds: readonly string[];
  readonly hasUnredactedImage: boolean;
  readonly redactionDetails?: readonly EvidenceRedactionSummaryItem[];
}

export interface AssignedExhibitItem {
  readonly evidenceId: string;
  readonly mainNumber: number;
  readonly branchNumber: number | null;
  readonly displayLabel: string;
  readonly pseudonymImageWarning: string | null;
}

export type AdmissionDenialStance = 'admit' | 'deny' | 'unknown' | 'pending' | 'dispute-partially';

export interface AdmissionDenialRow {
  readonly claimId: string;
  readonly summary: string;
  readonly stance: AdmissionDenialStance;
  readonly counterBasisIds: readonly string[];
  readonly rebuttalNote?: string;
}

export interface ContextSummaryInput {
  readonly contextId: string;
  readonly title: string;
  readonly description: string;
  readonly periodNote?: string;
}

export interface DefendantAnswerDraftInput {
  readonly caseTitle: string;
  readonly displayMode: NameDisplayMode;
  readonly claims: readonly AdmissionDenialRow[];
  readonly contexts?: readonly ContextSummaryInput[];
  readonly exhibitLabelByEvidenceId?: Readonly<Record<string, string>>;
}

export interface DefendantAnswerDraftResult {
  readonly markdown: string;
  readonly totalClaimCount: number;
  readonly pendingCount: number;
  readonly disclaimer: string;
}

export interface ExhibitNumberingAndBriefEngine {
  assignExhibits(
    position: OutputPosition,
    displayMode: NameDisplayMode,
    items: readonly ExhibitSourceItem[],
  ): Result<readonly AssignedExhibitItem[]>;
  buildEvidenceDescriptionRows(
    assigned: readonly AssignedExhibitItem[],
    sources: readonly ExhibitSourceItem[],
    auditHistorySummaryByEvidenceId?: Readonly<Record<string, string>>,
  ): Result<readonly EvidenceDescriptionRow[]>;
  buildAdmissionDenialTable(
    position: OutputPosition,
    claims: readonly AdmissionDenialRow[],
  ): Result<readonly AdmissionDenialRow[]>;
  buildDefendantAnswerDraft(input: DefendantAnswerDraftInput): Result<DefendantAnswerDraftResult>;
  buildPresentationDeckModel(input: {
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly caseTitle: string;
    readonly exhibits: readonly AssignedExhibitItem[];
    readonly timelineSummaryLines: readonly string[];
    readonly contexts?: readonly ContextSummaryInput[];
  }): Result<{
    readonly headerLabel: string;
    readonly warnings: readonly string[];
    readonly slides: readonly { readonly title: string; readonly bullets: readonly string[] }[];
  }>;
}
