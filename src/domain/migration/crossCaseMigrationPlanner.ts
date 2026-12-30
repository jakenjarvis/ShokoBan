/**
 * 実装 D-04: CrossCaseMigrationPlanner
 * 参照IF定義書: docs/interfaces/D04-cross-case-migration-planner.md
 * 所属抽象層: pure-logic-boundary (domain-migration)
 */
import type { DualHashDigest, Result, VaultScope } from '../common/contracts';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import type {
  CaseReferenceSnapshot,
  CrossCaseMigrationPlanner,
  DeepCopyGraphEdgeRef,
  DeepCopyGraphFilterResult,
  DeepCopyGraphNodeRef,
  MigratableAssetKind,
  MigrationDirection,
  MigrationMode,
  MigrationPlan,
  PlanMigrationInput,
  WorkspaceBlobAadSpec,
  WorkspaceDeepCopyBlobStep,
  WorkspaceDeepCopyPlan,
  WorkspaceDeepCopyPlanInput,
} from './crossCaseMigrationPlanner.contract';

const ALLOWED_ASSET_KINDS = new Set<MigratableAssetKind>([
  'actor',
  'law',
  'pii-rule',
  'evidence',
  'document',
  'template',
]);

const ALLOWED_DIRECTIONS = new Set<MigrationDirection>([
  'global-to-case',
  'case-to-global',
  'case-to-case',
]);
const ALLOWED_MODES = new Set<MigrationMode>(['move', 'independent-copy']);

const MIGRATION_PHASES = [
  'prepare-reencrypt',
  'verify-digest',
  'write-target',
  'delete-source-if-move',
] as const;

const ROLLBACK_POLICY = 'keep-source-untouched-and-discard-target-staging' as const;

const DEEP_COPY_PHASES = [
  'allocate-case-key',
  'reencrypt-blobs-with-dual-hash-verify',
  'commit-cloned-case',
  'zeroize-temp-keys',
] as const;

const DEEP_COPY_ROLLBACK_POLICY =
  'keep-source-untouched-and-discard-cloned-case-and-blobs' as const;

function isNonEmptyId(value: string): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function formatByteSizeLabel(bytes: number): string {
  if (bytes === 0) {
    return '0 MB';
  }
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `約 ${kb} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `約 ${mb} MB`;
}

export const crossCaseMigrationPlanner: CrossCaseMigrationPlanner = {
  scanCrossCaseReferences(
    assetId: string,
    targetCaseId: string,
    allCases: readonly CaseReferenceSnapshot[],
  ): Result<{ readonly blockingCaseIds: readonly string[]; readonly canMoveSafely: boolean }> {
    if (!isNonEmptyId(assetId) || !isNonEmptyId(targetCaseId)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '資産IDおよび対象事案IDは空にできません。',
        },
      };
    }

    const blockingSet = new Set<string>();
    for (const snapshot of allCases) {
      if (snapshot.caseId === targetCaseId) {
        continue;
      }
      if (snapshot.referencedAssetIds.includes(assetId)) {
        blockingSet.add(snapshot.caseId);
      }
    }

    const blockingCaseIds = [...blockingSet];
    return {
      ok: true,
      value: {
        blockingCaseIds,
        canMoveSafely: blockingCaseIds.length === 0,
      },
    };
  },

  planMigration(input: PlanMigrationInput): Result<MigrationPlan> {
    if (!ALLOWED_ASSET_KINDS.has(input.assetKind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'この資産種別は移設対象外です。',
          field: 'assetKind',
        },
      };
    }
    if (!ALLOWED_DIRECTIONS.has(input.direction) || !ALLOWED_MODES.has(input.mode)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '移設方向または移設モードが不正です。',
        },
      };
    }
    if (!isNonEmptyId(input.assetId) || !isNonEmptyId(input.targetCaseId)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '資産IDおよび対象事案IDは必須です。',
        },
      };
    }

    if (input.direction === 'case-to-case') {
      if (!isNonEmptyId(input.sourceCaseId)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '事案間移設では移設元事案ID (sourceCaseId) が必須です。',
            field: 'sourceCaseId',
          },
        };
      }
      if (input.sourceCaseId.trim() === input.targetCaseId.trim()) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '移設元と移設先に同一の事案IDは指定できません。',
            field: 'targetCaseId',
          },
        };
      }
    }

    const digestCheck = dualHashDigestEngine.validateDigestFormat(input.expectedSourceDigest);
    if (!digestCheck.ok) {
      return digestCheck;
    }

    const scanResult = this.scanCrossCaseReferences(
      input.assetId,
      input.targetCaseId,
      input.allCases,
    );
    if (!scanResult.ok) {
      return scanResult;
    }

    if (
      input.direction === 'global-to-case' &&
      input.mode === 'move' &&
      !scanResult.value.canMoveSafely
    ) {
      return {
        ok: false,
        error: {
          code: 'REFERENCED_BY_OTHER_CASE',
          message: '他の事案から参照が残っているため移動できません。独立コピーを選択してください。',
          details: {
            blockingCaseIds: scanResult.value.blockingCaseIds,
            recommendedMode: 'independent-copy',
          },
        },
      };
    }

    const sourceScope: VaultScope = input.direction === 'global-to-case' ? 'global' : 'case';
    const targetScope: VaultScope = input.direction === 'case-to-global' ? 'global' : 'case';

    return {
      ok: true,
      value: {
        direction: input.direction,
        mode: input.mode,
        assetKind: input.assetKind,
        sourceAssetId: input.assetId,
        ...(input.direction === 'case-to-case' ? { sourceCaseId: input.sourceCaseId.trim() } : {}),
        targetCaseId: input.targetCaseId.trim(),
        sourceScope,
        targetScope,
        expectedSourceDigest: digestCheck.value,
        phases: MIGRATION_PHASES,
        rollbackPolicy: ROLLBACK_POLICY,
      },
    };
  },

  verifyReencryptedCommit(
    plan: MigrationPlan,
    reencryptedPlaintextDigest: DualHashDigest,
  ): Result<{ readonly commitAllowed: boolean; readonly shouldDeleteSource: boolean }> {
    const expectedCheck = dualHashDigestEngine.validateDigestFormat(plan.expectedSourceDigest);
    if (!expectedCheck.ok) {
      return expectedCheck;
    }
    const actualCheck = dualHashDigestEngine.validateDigestFormat(reencryptedPlaintextDigest);
    if (!actualCheck.ok) {
      return actualCheck;
    }

    const sha256Equal = dualHashDigestEngine.constantTimeEqualHex(
      expectedCheck.value.sha256,
      actualCheck.value.sha256,
    );
    const sha512Equal = dualHashDigestEngine.constantTimeEqualHex(
      expectedCheck.value.sha512,
      actualCheck.value.sha512,
    );

    if (!sha256Equal || !sha512Equal) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message:
            '再暗号化前後の原本二重ハッシュが一致しないため、コミットと元スコープ削除を中止しました。',
        },
      };
    }

    return {
      ok: true,
      value: {
        commitAllowed: true,
        shouldDeleteSource: plan.mode === 'move',
      },
    };
  },

  resolveBlobAadSpec(
    assetKind: 'evidence' | 'document',
    assetId: string,
    blobKey: string,
  ): Result<WorkspaceBlobAadSpec> {
    if (assetKind !== 'evidence' && assetKind !== 'document') {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'assetKind は evidence または document を指定してください。',
          field: 'assetKind',
        },
      };
    }
    if (!isNonEmptyId(assetId) || assetId.includes('|')) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'assetId は空文字および区切り文字「|」を含めることはできません。',
          field: 'assetId',
        },
      };
    }
    if (!isNonEmptyId(blobKey) || blobKey.includes('|')) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'blobKey は空文字および区切り文字「|」を含めることはできません。',
          field: 'blobKey',
        },
      };
    }

    if (assetKind === 'evidence') {
      return {
        ok: true,
        value: {
          recordType: 'evidence-blob',
          recordId: assetId.trim(),
          keyVersion: 1,
        },
      };
    }

    return {
      ok: true,
      value: {
        recordType: 'office-doc',
        recordId: blobKey.trim(),
        keyVersion: 1,
      },
    };
  },

  planWorkspaceDeepCopy(input: WorkspaceDeepCopyPlanInput): Result<WorkspaceDeepCopyPlan> {
    if (!input || typeof input !== 'object') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'ワークスペースコピー入力が不正です。' },
      };
    }
    if (!isNonEmptyId(input.sourceCaseId)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'コピー元の事案IDは必須です。',
          field: 'sourceCaseId',
        },
      };
    }
    if (!isNonEmptyId(input.sourceCaseTitle)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'コピー元の事案名は必須です。',
          field: 'sourceCaseTitle',
        },
      };
    }
    if (!isNonEmptyId(input.newCaseId)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '新しい事案IDは必須です。',
          field: 'newCaseId',
        },
      };
    }
    if (!isNonEmptyId(input.newTitle)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '新しいワークスペース名は必須です。',
          field: 'newTitle',
        },
      };
    }

    const sourceCaseId = input.sourceCaseId.trim();
    const sourceCaseTitle = input.sourceCaseTitle.trim();
    const newCaseId = input.newCaseId.trim();
    const newTitle = input.newTitle.trim();

    if (newCaseId === sourceCaseId) {
      return {
        ok: false,
        error: {
          code: 'CONFLICT',
          message: 'コピー先にはコピー元と異なる新しい事案IDを指定してください。',
          field: 'newCaseId',
        },
      };
    }

    if (!Array.isArray(input.existingCaseIds)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'existingCaseIds は配列で指定してください。',
          field: 'existingCaseIds',
        },
      };
    }
    const existingSet = new Set(input.existingCaseIds.map((id) => String(id).trim()));
    if (existingSet.has(newCaseId)) {
      return {
        ok: false,
        error: {
          code: 'CONFLICT',
          message: '指定された事案IDは既に存在します。',
          field: 'newCaseId',
        },
      };
    }

    if (!Array.isArray(input.blobs)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'blobs は配列で指定してください。',
          field: 'blobs',
        },
      };
    }

    const includeTrash = input.includeTrash ?? false;
    const includeAiChatHistory = input.includeAiChatHistory ?? true;

    const seenSourceKeys = new Set<string>();
    const seenTargetKeys = new Set<string>();
    const blobSteps: WorkspaceDeepCopyBlobStep[] = [];
    let evidenceFileCount = 0;
    let documentBlobCount = 0;
    let estimatedAddedBytes = 0;

    for (const blob of input.blobs) {
      if (!blob || typeof blob !== 'object') {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'blob エントリが不正です。', field: 'blobs' },
        };
      }
      if (!isNonEmptyId(blob.blobKey) || !isNonEmptyId(blob.assetId)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'blobKey と assetId は必須です。',
            field: 'blobs',
          },
        };
      }
      if (blob.assetKind !== 'evidence' && blob.assetKind !== 'document') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'assetKind は evidence または document を指定してください。',
            field: 'blobs',
          },
        };
      }
      if (
        typeof blob.byteLength !== 'number' ||
        !Number.isInteger(blob.byteLength) ||
        blob.byteLength < 0
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'byteLength は 0 以上の整数で指定してください。',
            field: 'blobs',
          },
        };
      }
      const sourceBlobKey = blob.blobKey.trim();
      if (seenSourceKeys.has(sourceBlobKey)) {
        return {
          ok: false,
          error: {
            code: 'CONFLICT',
            message: `重複した blobKey (${sourceBlobKey}) が含まれています。`,
            field: 'blobs',
          },
        };
      }
      seenSourceKeys.add(sourceBlobKey);

      const digestCheck = dualHashDigestEngine.validateDigestFormat(blob.expectedDigest);
      if (!digestCheck.ok) {
        return digestCheck;
      }

      if (!includeTrash && blob.isTrashed === true) {
        continue;
      }

      const assetId = blob.assetId.trim();
      let targetBlobKey = `blob:${newCaseId}:${blob.assetKind}:${assetId}`;
      let suffix = 1;
      while (targetBlobKey === sourceBlobKey || seenTargetKeys.has(targetBlobKey)) {
        targetBlobKey = `blob:${newCaseId}:${blob.assetKind}:${assetId}:${suffix}`;
        suffix += 1;
      }
      seenTargetKeys.add(targetBlobKey);

      const sourceAadRes = this.resolveBlobAadSpec(blob.assetKind, assetId, sourceBlobKey);
      if (!sourceAadRes.ok) {
        return sourceAadRes;
      }
      const targetAadRes = this.resolveBlobAadSpec(blob.assetKind, assetId, targetBlobKey);
      if (!targetAadRes.ok) {
        return targetAadRes;
      }

      blobSteps.push({
        assetKind: blob.assetKind,
        assetId,
        sourceBlobKey,
        targetBlobKey,
        sourceAad: sourceAadRes.value,
        targetAad: targetAadRes.value,
        expectedDigest: digestCheck.value,
        byteLength: blob.byteLength,
      });

      if (blob.assetKind === 'evidence') {
        evidenceFileCount += 1;
      } else {
        documentBlobCount += 1;
      }
      estimatedAddedBytes += blob.byteLength;
    }

    const totalBlobCount = blobSteps.length;
    const sizeLabel = formatByteSizeLabel(estimatedAddedBytes);
    const storageGrowthWarning =
      totalBlobCount > 0
        ? `「${sourceCaseTitle}」の全データとアップロード済みファイル（計 ${totalBlobCount} 件・${sizeLabel}）を新しい暗号鍵で完全に複製します。すべてのファイルが独立コピーされるため、端末およびクラウドの保存容量が約2倍（＋${sizeLabel}）に増加します。限定共有リンクは安全のため引き継がれずリセットされます。`
        : `「${sourceCaseTitle}」の全データを新しい暗号鍵で完全に複製します（添付ファイル 0 件・${sizeLabel}）。すべてのデータとファイルが独立コピーされる方式のため、今後のファイル追加分だけ保存容量が増加します。限定共有リンクは安全のためリセットされます。`;

    return {
      ok: true,
      value: {
        sourceCaseId,
        newCaseId,
        newTitle,
        includeTrash,
        includeAiChatHistory,
        resetSharePackages: true,
        blobSteps,
        evidenceFileCount,
        documentBlobCount,
        totalBlobCount,
        estimatedAddedBytes,
        storageGrowthWarning,
        phases: DEEP_COPY_PHASES,
        rollbackPolicy: DEEP_COPY_ROLLBACK_POLICY,
      },
    };
  },

  filterGraphForWorkspaceDeepCopy(input: {
    readonly includeTrash: boolean;
    readonly trashedEntityIds: readonly string[];
    readonly nodes: readonly DeepCopyGraphNodeRef[];
    readonly edges: readonly DeepCopyGraphEdgeRef[];
  }): Result<DeepCopyGraphFilterResult> {
    if (!input || typeof input !== 'object' || typeof input.includeTrash !== 'boolean') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'グラフフィルタ入力が不正です。' },
      };
    }
    if (
      !Array.isArray(input.trashedEntityIds) ||
      !Array.isArray(input.nodes) ||
      !Array.isArray(input.edges)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'trashedEntityIds / nodes / edges はすべて配列で指定してください。',
        },
      };
    }

    const trashedSet = new Set<string>();
    for (const entityId of input.trashedEntityIds) {
      if (typeof entityId !== 'string' || entityId.trim().length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'trashedEntityIds に空または不正なIDが含まれています。',
            field: 'trashedEntityIds',
          },
        };
      }
      trashedSet.add(entityId.trim());
    }

    const seenNodeIds = new Set<string>();
    const keptNodeIds: string[] = [];
    const excludedNodeIds: string[] = [];
    const keptNodeSet = new Set<string>();

    for (const node of input.nodes) {
      if (!node || typeof node !== 'object' || !isNonEmptyId(node.id)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'nodes に不正なノードIDが含まれています。',
            field: 'nodes',
          },
        };
      }
      const nodeId = node.id.trim();
      if (seenNodeIds.has(nodeId)) {
        continue;
      }
      seenNodeIds.add(nodeId);

      const refId = typeof node.refId === 'string' ? node.refId.trim() : '';
      const isNodeTrashed =
        node.softDeleted === true ||
        trashedSet.has(nodeId) ||
        (refId.length > 0 && trashedSet.has(refId));

      if (!input.includeTrash && isNodeTrashed) {
        excludedNodeIds.push(nodeId);
      } else {
        keptNodeIds.push(nodeId);
        keptNodeSet.add(nodeId);
      }
    }

    const seenEdgeIds = new Set<string>();
    const keptEdgeIds: string[] = [];
    const excludedEdgeIds: string[] = [];

    for (const edge of input.edges) {
      if (
        !edge ||
        typeof edge !== 'object' ||
        !isNonEmptyId(edge.id) ||
        !isNonEmptyId(edge.fromNodeId) ||
        !isNonEmptyId(edge.toNodeId)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'edges に不正なエッジ情報が含まれています。',
            field: 'edges',
          },
        };
      }
      const edgeId = edge.id.trim();
      if (seenEdgeIds.has(edgeId)) {
        continue;
      }
      seenEdgeIds.add(edgeId);

      const fromId = edge.fromNodeId.trim();
      const toId = edge.toNodeId.trim();
      if (!keptNodeSet.has(fromId) || !keptNodeSet.has(toId)) {
        excludedEdgeIds.push(edgeId);
      } else {
        keptEdgeIds.push(edgeId);
      }
    }

    return {
      ok: true,
      value: {
        keptNodeIds,
        excludedNodeIds,
        keptEdgeIds,
        excludedEdgeIds,
      },
    };
  },
};
