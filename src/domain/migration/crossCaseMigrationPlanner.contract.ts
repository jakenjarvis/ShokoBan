/**
 * IF契約 D-04: CrossCaseMigrationPlanner (Rev.4)
 * 参照IF定義書: docs/interfaces/D04-cross-case-migration-planner.md
 * 所属抽象層: pure-logic-boundary (domain-migration)
 */
import type { DualHashDigest, Result, VaultScope } from '../common/contracts';

export type MigratableAssetKind =
  | 'actor'
  | 'law'
  | 'pii-rule'
  | 'evidence'
  | 'document'
  | 'template';

export type MigrationDirection = 'global-to-case' | 'case-to-global' | 'case-to-case';

export type MigrationMode = 'move' | 'independent-copy';

export type MigrationPhaseStep =
  | 'prepare-reencrypt'
  | 'verify-digest'
  | 'write-target'
  | 'delete-source-if-move';

export interface CaseReferenceSnapshot {
  readonly caseId: string;
  readonly caseTitle: string;
  readonly referencedAssetIds: readonly string[];
}

export interface MigrationPlan {
  readonly direction: MigrationDirection;
  readonly mode: MigrationMode;
  readonly assetKind: MigratableAssetKind;
  readonly sourceAssetId: string;
  readonly sourceCaseId?: string;
  readonly targetCaseId: string;
  readonly sourceScope: VaultScope;
  readonly targetScope: VaultScope;
  readonly expectedSourceDigest: DualHashDigest;
  readonly phases: readonly [
    'prepare-reencrypt',
    'verify-digest',
    'write-target',
    'delete-source-if-move',
  ];
  readonly rollbackPolicy: 'keep-source-untouched-and-discard-target-staging';
}

export type PlanMigrationInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly targetCaseId: string;
      readonly expectedSourceDigest: DualHashDigest;
      readonly allCases: readonly CaseReferenceSnapshot[];
    }
  | {
      readonly direction: 'case-to-case';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly sourceCaseId: string;
      readonly targetCaseId: string;
      readonly expectedSourceDigest: DualHashDigest;
      readonly allCases: readonly CaseReferenceSnapshot[];
    };

export type WorkspaceDeepCopyPhaseStep =
  | 'allocate-case-key'
  | 'reencrypt-blobs-with-dual-hash-verify'
  | 'commit-cloned-case'
  | 'zeroize-temp-keys';

export interface WorkspaceDeepCopyBlobInput {
  readonly blobKey: string;
  readonly assetKind: 'evidence' | 'document';
  readonly assetId: string;
  readonly expectedDigest: DualHashDigest;
  readonly byteLength: number;
  readonly isTrashed?: boolean;
}

export interface WorkspaceDeepCopyPlanInput {
  readonly sourceCaseId: string;
  readonly sourceCaseTitle: string;
  readonly newCaseId: string;
  readonly newTitle: string;
  readonly existingCaseIds: readonly string[];
  readonly includeTrash?: boolean;
  readonly includeAiChatHistory?: boolean;
  readonly blobs: readonly WorkspaceDeepCopyBlobInput[];
}

export interface WorkspaceBlobAadSpec {
  readonly recordType: 'evidence-blob' | 'office-doc';
  readonly recordId: string;
  readonly keyVersion: 1;
}

export interface WorkspaceDeepCopyBlobStep {
  readonly assetKind: 'evidence' | 'document';
  readonly assetId: string;
  readonly sourceBlobKey: string;
  readonly targetBlobKey: string;
  readonly sourceAad: WorkspaceBlobAadSpec;
  readonly targetAad: WorkspaceBlobAadSpec;
  readonly expectedDigest: DualHashDigest;
  readonly byteLength: number;
}

export interface DeepCopyGraphNodeRef {
  readonly id: string;
  readonly refId?: string;
  readonly softDeleted?: boolean;
}

export interface DeepCopyGraphEdgeRef {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
}

export interface DeepCopyGraphFilterResult {
  readonly keptNodeIds: readonly string[];
  readonly excludedNodeIds: readonly string[];
  readonly keptEdgeIds: readonly string[];
  readonly excludedEdgeIds: readonly string[];
}

export interface WorkspaceDeepCopyPlan {
  readonly sourceCaseId: string;
  readonly newCaseId: string;
  readonly newTitle: string;
  readonly includeTrash: boolean;
  readonly includeAiChatHistory: boolean;
  readonly resetSharePackages: true;
  readonly blobSteps: readonly WorkspaceDeepCopyBlobStep[];
  readonly evidenceFileCount: number;
  readonly documentBlobCount: number;
  readonly totalBlobCount: number;
  readonly estimatedAddedBytes: number;
  readonly storageGrowthWarning: string;
  readonly phases: readonly [
    'allocate-case-key',
    'reencrypt-blobs-with-dual-hash-verify',
    'commit-cloned-case',
    'zeroize-temp-keys',
  ];
  readonly rollbackPolicy: 'keep-source-untouched-and-discard-cloned-case-and-blobs';
}

export interface CrossCaseMigrationPlanner {
  scanCrossCaseReferences(
    assetId: string,
    targetCaseId: string,
    allCases: readonly CaseReferenceSnapshot[],
  ): Result<{ readonly blockingCaseIds: readonly string[]; readonly canMoveSafely: boolean }>;
  planMigration(input: PlanMigrationInput): Result<MigrationPlan>;
  verifyReencryptedCommit(
    plan: MigrationPlan,
    reencryptedPlaintextDigest: DualHashDigest,
  ): Result<{ readonly commitAllowed: boolean; readonly shouldDeleteSource: boolean }>;
  resolveBlobAadSpec(
    assetKind: 'evidence' | 'document',
    assetId: string,
    blobKey: string,
  ): Result<WorkspaceBlobAadSpec>;
  planWorkspaceDeepCopy(input: WorkspaceDeepCopyPlanInput): Result<WorkspaceDeepCopyPlan>;
  filterGraphForWorkspaceDeepCopy(input: {
    readonly includeTrash: boolean;
    readonly trashedEntityIds: readonly string[];
    readonly nodes: readonly DeepCopyGraphNodeRef[];
    readonly edges: readonly DeepCopyGraphEdgeRef[];
  }): Result<DeepCopyGraphFilterResult>;
}
