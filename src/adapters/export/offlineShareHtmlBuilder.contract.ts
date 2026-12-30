/**
 * IF契約 B-09: OfflineShareHtmlBuilder
 * 参照IF定義書: docs/interfaces/B09-offline-share-html-builder.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { CascadeEnvelope, Result as CommonResult } from '../../domain/common/contracts';
import type { Result } from '../../domain/contracts';
import type { SharePermissionMode } from '../../domain/share/scopedSharePolicyEngine.contract';

export interface OfflineShareHtmlInput {
  readonly title: string;
  readonly envelopeJson: string;
  readonly shareKeyHint: string;
}

export interface OfflineShareHtmlBuilderContract {
  build(params: OfflineShareHtmlInput): Result<string>;
}

/**
 * IF契約 B-14（Phase 2 確定）: OfflineShareHtmlBuilder
 * 参照IF定義書: docs/interfaces/B14-offline-share-html-builder.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
export interface B14OfflineShareHtmlInput {
  readonly shareTitle: string;
  readonly exportedAtIso: string;
  readonly permission: SharePermissionMode;
  readonly passcodeRequired: boolean;
  readonly envelope: CascadeEnvelope;
}

export interface OfflineShareZipOutput {
  readonly archiveFileName: string;
  readonly zipBytes: Uint8Array;
}

export interface OfflineShareHtmlBuilder {
  buildSelfContainedHtml(input: B14OfflineShareHtmlInput): CommonResult<string>;
  buildOfflineShareZip(
    input: B14OfflineShareHtmlInput,
  ): Promise<CommonResult<OfflineShareZipOutput>>;
}
