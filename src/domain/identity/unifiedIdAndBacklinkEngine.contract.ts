/**
 * IF契約 D-05: UnifiedIdAndBacklinkEngine (Rev.3)
 * 参照IF定義書: docs/interfaces/D05-unified-id-and-backlink-engine.md
 * 所属抽象層: pure-logic-boundary (domain-identity)
 * Rev.3 (REQ-151): 11種目 `'context'` (`CTX-NNN`) に対応し、発生日未定の出来事 (`kind === 'event'` かつ
 * `dateYmd` 省略/空) は本日日付を混入せず `EVT-UNDATED-NNNN` を採番・検証する。
 */
import type { EntityKind, Result } from '../common/contracts';

export const UNDATED_EVENT_ID_SEGMENT = 'UNDATED' as const;

export interface ParsedSubAnchor {
  readonly raw: string;
  readonly kind:
    | 'audio-range'
    | 'pdf-page'
    | 'passbook-row'
    | 'clause'
    | 'heading'
    | 'law-article'
    | 'doc-version';
  readonly normalizedValue: string;
}

export type SubAnchorSpec =
  | { readonly kind: 'pdf-page'; readonly pageNumber: number }
  | { readonly kind: 'audio-range'; readonly startSeconds: number; readonly endSeconds: number }
  | { readonly kind: 'passbook-row'; readonly rowNumber: number }
  | { readonly kind: 'clause'; readonly clauseNumber: string }
  | { readonly kind: 'doc-version'; readonly version: number }
  | { readonly kind: 'law-article'; readonly articleNum: string; readonly paragraphNum?: number }
  | { readonly kind: 'heading'; readonly headingSlug?: string };

export interface FormatEntityReferenceInput {
  readonly baseId: string;
  readonly branchNumber?: number;
  readonly subAnchor?: SubAnchorSpec;
}

export interface FormattedEntityReference {
  readonly rawRef: string;
  readonly bracketedRef: string;
  readonly anchorOnly: string;
}

export interface ParsedEntityReference {
  readonly baseId: string;
  readonly entityKind: EntityKind;
  readonly branchNumber?: number;
  readonly subAnchor?: ParsedSubAnchor;
}

export interface BacklinkEntry {
  readonly sourceId: string;
  readonly sourceKind: EntityKind;
  readonly relationLabel: string;
  readonly targetRef: string;
}

export interface UnifiedIdAndBacklinkEngine {
  validateEntityId(id: string): Result<{
    readonly entityKind: EntityKind;
    readonly baseId: string;
    readonly branchNumber?: number;
  }>;
  parseReference(rawRef: string): Result<ParsedEntityReference>;
  formatReference(input: FormatEntityReferenceInput): Result<FormattedEntityReference>;
  /**
   * 統一 ID を決定論的に採番する。
   * - `kind === 'context'` -> `CTX-001` 形式。
   * - `kind === 'event'` かつ `dateYmd` 省略/空 -> `EVT-UNDATED-0001` 形式（作成日・本日日付を混入しない）。
   */
  allocateNextId(
    kind: EntityKind,
    existingIds: readonly string[],
    dateYmd?: string,
  ): Result<string>;
  buildBacklinkGraph(
    links: readonly {
      readonly sourceId: string;
      readonly sourceKind: EntityKind;
      readonly relationLabel: string;
      readonly targetRefs: readonly string[];
    }[],
  ): Result<Readonly<Record<string, readonly BacklinkEntry[]>>>;
  queryBacklinksForEntity(
    targetId: string,
    backlinks: Readonly<Record<string, readonly BacklinkEntry[]>>,
  ): Result<readonly BacklinkEntry[]>;
  evaluateSoftDeleteImpact(
    targetId: string,
    backlinks: Readonly<Record<string, readonly BacklinkEntry[]>>,
  ): Result<{
    readonly impactedCount: number;
    readonly references: readonly BacklinkEntry[];
    readonly requiresWarning: boolean;
  }>;
}
