/**
 * IF契約 D-29: ScopedSharePolicyEngine
 * 参照IF定義書: docs/interfaces/D29-scoped-share-policy-engine.md
 * 所属抽象層: pure-logic-boundary (domain-share)
 */
import type { Result } from '../common/contracts';

export type ShareDeliveryMode = 'offline-html' | 'firestore-link';
export type SharePermissionMode = 'view-only' | 'download-allowed';

export interface ScopedShareSpec {
  readonly shareId: string;
  readonly caseId: string;
  readonly title: string;
  readonly mode: ShareDeliveryMode;
  readonly permission: SharePermissionMode;
  readonly maxViews: number;
  readonly expiresAtIso: string;
  readonly passcodeRequired: boolean;
  readonly watermarkText?: string;
}

export interface ShareAccessMetadata {
  readonly revoked: boolean;
  readonly viewCount: number;
  readonly maxViews: number;
  readonly expiresAtIso: string;
}

export const SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES = 358_400 as const;
export const SHARE_OFFLINE_MAX_ATTACHMENT_BYTES = 15_728_640 as const;

export type AllowedShareAttachmentMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'application/pdf'
  | 'text/plain';

export interface SharedEvidenceAttachment {
  readonly evidenceId: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: AllowedShareAttachmentMimeType;
  readonly sha256: string;
  readonly byteSize: number;
  readonly redactedForShare: boolean;
  readonly contentBase64: string;
}

export interface SharePermissionCapabilities {
  readonly permission: SharePermissionMode;
  readonly canPreviewAttachments: boolean;
  readonly canDownloadAttachments: boolean;
  readonly canPrintOrSaveRaw: boolean;
  readonly requireWatermarkOverlay: boolean;
}

export interface ScopedSharePolicyEngine {
  validateShareSpec(spec: ScopedShareSpec, nowIso: string): Result<ScopedShareSpec>;
  buildShareUrlWithFragment(
    baseOriginUrl: string,
    shareId: string,
    encodedShareKey: string,
  ): Result<string>;
  parseShareFragmentKey(hashFragment: string): Result<string>;
  buildPasscodeBindingSalt(shareId: string): Result<Uint8Array>;
  derivePasscodeBoundKey(
    baseShareKey: Uint8Array,
    passcode: string,
    salt: Uint8Array,
  ): Result<Uint8Array>;
  evaluateAccessState(
    meta: ShareAccessMetadata,
    nowIso: string,
  ): Result<{
    readonly accessible: boolean;
    readonly terminalReason: 'revoked' | 'max-views-reached' | 'expired' | null;
  }>;
  validateShareAttachments(
    attachments: readonly SharedEvidenceAttachment[],
    maxTotalBytes?: number,
  ): Result<readonly SharedEvidenceAttachment[]>;
  resolvePermissionCapabilities(
    permission: SharePermissionMode,
  ): Result<SharePermissionCapabilities>;
}
