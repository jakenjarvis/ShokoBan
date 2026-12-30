/**
 * IF契約 D-07: EvidenceIntegrityEngine
 * 参照IF定義書: docs/interfaces/D07-evidence-integrity-engine.md
 * 所属抽象層: pure-logic-boundary (domain-evidence)
 */
import type { DualHashDigest, Result } from '../common/contracts';

export interface EvidenceIntegrityRecord {
  readonly evidenceId: string;
  readonly originalHashes: DualHashDigest;
  readonly isPasswordProtectedPdf: boolean;
  readonly softDeleted: boolean;
  readonly lastVerifiedAtIso: string | null;
}

export interface BatchReverificationItem {
  readonly evidenceId: string;
  readonly expected: DualHashDigest;
  readonly actual: DualHashDigest | null;
}

export interface BatchReverificationReport {
  readonly verifiedAtIso: string;
  readonly totalCount: number;
  readonly passedIds: readonly string[];
  readonly corruptedIds: readonly string[];
  readonly missingIds: readonly string[];
  readonly allIntact: boolean;
}

export interface EvidenceIntegrityEngine {
  detectDuplicateBySha256(
    candidateSha256: string,
    existing: readonly EvidenceIntegrityRecord[],
  ): Result<{ readonly isDuplicate: boolean; readonly matchedEvidenceIds: readonly string[] }>;
  evaluateBatchReverification(
    items: readonly BatchReverificationItem[],
    verifiedAtIso: string,
  ): Result<BatchReverificationReport>;
  assessPasswordProtectedPdf(
    isEncryptedPdf: boolean,
    fileName: string,
  ): Result<{ readonly blockedForMints: boolean; readonly warningMessage: string | null }>;
  transitionTrashState(
    record: EvidenceIntegrityRecord,
    targetSoftDeleted: boolean,
    changedAtIso: string,
  ): Result<{ readonly nextRecord: EvidenceIntegrityRecord; readonly changed: boolean }>;
}
