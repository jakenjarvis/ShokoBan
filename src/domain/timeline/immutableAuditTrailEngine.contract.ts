/**
 * IF契約 D-15: ImmutableAuditTrailEngine
 * 参照IF定義書: docs/interfaces/D15-immutable-audit-trail-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 */
import type { Result } from '../common/contracts';

export interface AuditFieldDiff {
  readonly field: string;
  readonly beforeValue: string | null;
  readonly afterValue: string | null;
}

export interface ImmutableAuditEntry {
  readonly revision: number;
  readonly action: 'create' | 'append-note' | 'edit-fact';
  readonly editedAtIso: string;
  readonly reason: string;
  readonly diffs: readonly AuditFieldDiff[];
  readonly entryHashSha256: string;
  readonly prevEntryHashSha256: string | null;
}

export interface ImmutableAuditTrailEngine {
  createInitialEntry(input: {
    readonly initialFields: Readonly<Record<string, string | null>>;
    readonly createdAtIso: string;
    readonly reason?: string;
  }): Result<ImmutableAuditEntry>;
  appendAuditEntry(input: {
    readonly existingTrail: readonly ImmutableAuditEntry[];
    readonly action: 'append-note' | 'edit-fact';
    readonly beforeFields: Readonly<Record<string, string | null>>;
    readonly afterFields: Readonly<Record<string, string | null>>;
    readonly editedAtIso: string;
    readonly reason: string;
  }): Result<readonly ImmutableAuditEntry[]>;
  verifyTrailIntegrity(
    trail: readonly ImmutableAuditEntry[],
  ): Result<{ readonly valid: boolean; readonly brokenAtRevision: number | null }>;
  formatSummaryForBrief(trail: readonly ImmutableAuditEntry[]): Result<string>;
}
