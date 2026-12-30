/**
 * IF契約 D-09: DocumentRevisionEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D09-document-revision-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 */
import type { DualHashDigest, Result } from '../common/contracts';

export type DocumentFormatKind =
  | 'markdown-canvas'
  | 'office-docx'
  | 'office-xlsx'
  | 'google-docs-link'
  | 'google-sheets-link';

export type DocumentRevisionPayload =
  | { readonly kind: 'markdown'; readonly markdownBody: string }
  | { readonly kind: 'office-blob'; readonly blobRef: string }
  | { readonly kind: 'external-link'; readonly externalUrl: string };

export interface DocumentRevision {
  readonly version: number;
  readonly savedAtIso: string;
  readonly contentDigest: DualHashDigest;
  readonly summary: string;
  readonly payload: DocumentRevisionPayload;
}

export interface DocumentRecord {
  readonly documentId: string;
  readonly title: string;
  readonly format: DocumentFormatKind;
  readonly currentVersion: number;
  readonly checkedOutAtIso: string | null;
  readonly revisions: readonly DocumentRevision[];
}

export interface EvidencePromotionPackage {
  readonly sourceDocumentId: string;
  readonly sourceVersion: number;
  readonly allocatedEvidenceId: string;
  readonly promotedAtIso: string;
  readonly immutableDigest: DualHashDigest;
  readonly traceabilityNote: string;
}

export type ReusableTemplateKind = 'document-template' | 'ai-prompt';

export interface ReusableTemplateSpec {
  readonly templateId: string;
  readonly kind: ReusableTemplateKind;
  readonly title: string;
  readonly category: string;
  readonly body: string;
  readonly sourceDocumentId?: string;
  readonly sourceVersion?: number;
  readonly updatedAtIso: string;
}

export interface DocumentFromTemplateInput {
  readonly template: ReusableTemplateSpec;
  readonly allocatedDocumentId: string;
  readonly createdAtIso: string;
  readonly titleOverride?: string;
  readonly placeholderValues?: Readonly<Record<string, string>>;
}

export interface TemplateFromDocumentInput {
  readonly doc: DocumentRecord;
  readonly allocatedTemplateId: string;
  readonly category: string;
  readonly createdAtIso: string;
  readonly titleOverride?: string;
  readonly sanitizedMarkdownBody?: string;
}

export interface TemplateFromAiPromptInput {
  readonly allocatedTemplateId: string;
  readonly title: string;
  readonly category: string;
  readonly promptBody: string;
  readonly createdAtIso: string;
}

export interface ApplyAiPromptTemplateInput {
  readonly template: ReusableTemplateSpec;
  readonly placeholderValues?: Readonly<Record<string, string>>;
}

export interface DocumentRevisionEngine {
  appendRevision(
    doc: DocumentRecord,
    next: {
      readonly contentDigest: DualHashDigest;
      readonly summary: string;
      readonly savedAtIso: string;
      readonly payload: DocumentRevisionPayload;
    },
  ): Result<DocumentRecord>;
  rollbackToVersion(
    doc: DocumentRecord,
    targetVersion: number,
    rolledBackAtIso: string,
  ): Result<DocumentRecord>;
  markOfficeCheckedOut(doc: DocumentRecord, checkedOutAtIso: string): Result<DocumentRecord>;
  validateAndApplyOfficeCheckin(
    doc: DocumentRecord,
    checkin: {
      readonly newDigest: DualHashDigest;
      readonly newBlobRef: string;
      readonly summary: string;
      readonly checkedInAtIso: string;
    },
  ): Result<{ readonly nextDoc: DocumentRecord; readonly changedFromPrevious: boolean }>;
  buildPromotionToEvidencePlan(
    doc: DocumentRecord,
    allocatedEvidenceId: string,
    promotedAtIso: string,
  ): Result<EvidencePromotionPackage>;
  buildDocumentFromTemplate(input: DocumentFromTemplateInput): Result<DocumentRecord>;
  buildTemplateFromDocument(input: TemplateFromDocumentInput): Result<ReusableTemplateSpec>;
  buildTemplateFromAiPrompt(input: TemplateFromAiPromptInput): Result<ReusableTemplateSpec>;
  applyAiPromptTemplate(input: ApplyAiPromptTemplateInput): Result<{
    readonly title: string;
    readonly category: string;
    readonly body: string;
  }>;
}
