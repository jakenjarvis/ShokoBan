/**
 * IF契約 D-24: CertifiedMailFormatter (Rev.2)
 * 参照IF定義書: docs/interfaces/D24-certified-mail-formatter.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type { Result } from '../common/contracts';

export interface CertifiedMailFormatOptions {
  readonly maxCharsPerLine?: number;
  readonly maxLinesPerPage?: number;
}

export interface CertifiedMailFormattedResult {
  readonly pages: readonly (readonly string[])[];
  readonly totalPages: number;
  readonly totalCharacters: number;
  readonly disallowedCharacters: readonly string[];
  readonly warnings: readonly string[];
}

export type ECertifiedMailOrientation = 'a4-portrait-horizontal' | 'a4-landscape-vertical';

export type ECertifiedMailStampMarginEdge = 'top' | 'bottom' | 'left' | 'right';

export interface ECertifiedMailMarginsMm {
  readonly topMm: number;
  readonly bottomMm: number;
  readonly leftMm: number;
  readonly rightMm: number;
}

export interface ECertifiedMailPartyInfo {
  readonly name: string;
  readonly address: string;
}

export interface ECertifiedMailDraftInput {
  readonly orientation: ECertifiedMailOrientation;
  readonly fontSizePt: number;
  readonly marginsMm: ECertifiedMailMarginsMm;
  readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  readonly title: string;
  readonly documentDateText?: string;
  readonly sender: ECertifiedMailPartyInfo;
  readonly recipient: ECertifiedMailPartyInfo;
  readonly bodyText: string;
}

export type ECertifiedMailComplianceIssueCode =
  | 'PAGE_LIMIT_EXCEEDED'
  | 'FONT_SIZE_OUT_OF_RANGE'
  | 'MARGIN_TOO_NARROW'
  | 'STAMP_MARGIN_TOO_NARROW'
  | 'MISSING_REQUIRED_PARTY_FIELD'
  | 'DISALLOWED_CHARACTER'
  | 'FORBIDDEN_EMBEDDED_STRUCTURE';

export interface ECertifiedMailComplianceIssue {
  readonly code: ECertifiedMailComplianceIssueCode;
  readonly severity: 'error' | 'warning';
  readonly field: string;
  readonly message: string;
}

export const E_CERTIFIED_MAIL_MAX_PAGES = 5 as const;
export const E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT = 10.5 as const;
export const E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT = 145 as const;
export const E_CERTIFIED_MAIL_DEFAULT_FONT_SIZE_PT = 10.5 as const;
export const E_CERTIFIED_MAIL_MIN_MARGIN_MM = 15 as const;
export const E_CERTIFIED_MAIL_MIN_STAMP_MARGIN_MM = 70 as const;
export const E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL =
  'https://www.post.japanpost.jp/service/enaiyo/index.html' as const;

export interface ECertifiedMailDocumentPlan {
  readonly orientation: ECertifiedMailOrientation;
  readonly pageWidthMm: number;
  readonly pageHeightMm: number;
  readonly fontSizePt: number;
  readonly marginsMm: ECertifiedMailMarginsMm;
  readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  readonly title: string;
  readonly documentDateText: string;
  readonly sender: ECertifiedMailPartyInfo;
  readonly recipient: ECertifiedMailPartyInfo;
  readonly paragraphs: readonly string[];
  readonly totalCharacters: number;
  readonly estimatedCharsPerLine: number;
  readonly estimatedLinesPerPage: number;
  readonly estimatedPages: number;
  readonly maxAllowedPages: typeof E_CERTIFIED_MAIL_MAX_PAGES;
  readonly compliant: boolean;
  readonly disallowedCharacters: readonly string[];
  readonly issues: readonly ECertifiedMailComplianceIssue[];
  readonly submissionChecklist: readonly string[];
  readonly officialPortalUrl: typeof E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL;
}

export interface CertifiedMailFormatter {
  formatCertifiedMail(
    draftText: string,
    options?: CertifiedMailFormatOptions,
  ): Result<CertifiedMailFormattedResult>;
  getDefaultECertifiedMailSettings(orientation?: ECertifiedMailOrientation): {
    readonly orientation: ECertifiedMailOrientation;
    readonly fontSizePt: number;
    readonly marginsMm: ECertifiedMailMarginsMm;
    readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  };
  evaluateECertifiedMail(input: ECertifiedMailDraftInput): Result<ECertifiedMailDocumentPlan>;
}
