/**
 * IF契約 D-17: FactEvidenceGraphEngine (Rev.4)
 * 参照IF定義書: docs/interfaces/D17-fact-evidence-graph-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 * Rev.3 (REQ-146, REQ-148): 複数平行線・双方向線・矢印方向/アンカー方式の契約拡張、
 * 完全重複判定（from/to/kind/normalizedLabel一致時のみ拒否）、エッジ編集/方向反転、
 * および案A（人物ノード非表示時の非破壊タグ射影＋involvedActorIds正規化）を追加。
 * Rev.4 (REQ-167): 案A環境下での有効な ACT-↔ACT- 人物関係線を danglingEdgeIds と誤検知しない
 * `FactGraphAuditOptions`（`knownActorIds`）、および `FactGraphEdge` / `FactGraphEdgePatch` への
 * 端点（`fromId`/`toId`）・期間（`periodLabel`）・根拠参照（`basisRefs`）編集契約を追加。
 */
import type {
  EntityKind,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  Result,
  TemporalExpression,
} from '../common/contracts';

export type FactGraphEdgeKind =
  | 'unset'
  | 'supports'
  | 'contradicts'
  | 'money-flow'
  | 'legal-basis'
  | 'hierarchy'
  | 'causes'
  | 'timeline-next'
  | 'communication'
  | 'affiliated'
  | 'involves'
  | 'relation';

export type ClaimSide = 'self-claim' | 'opponent-allegation' | 'neutral';

export type ClaimAdmissionStatus = 'admitted' | 'denied' | 'unknown' | 'pending';

export interface ClaimRecord {
  readonly claimId: string;
  readonly side: ClaimSide;
  readonly title: string;
  readonly statement: string;
  readonly admissionStatus: ClaimAdmissionStatus;
  readonly referenceDateYmd: string | null;
  /** REQ-170: 統一日時表現（任意・未設定時は referenceDateYmd を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly linkedRefs: readonly string[];
  readonly involvedActorIds?: readonly string[];
  readonly rebuttalNote?: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
}

export interface ClaimPleadingSummary {
  readonly totalActiveCount: number;
  readonly selfClaimCount: number;
  readonly opponentAllegationCount: number;
  readonly neutralClaimCount: number;
  readonly admittedCount: number;
  readonly deniedCount: number;
  readonly unknownCount: number;
  readonly pendingCount: number;
  readonly unbackedClaimIds: readonly string[];
  readonly disputedClaimIds: readonly string[];
}

export interface FactGraphVerificationFlag {
  readonly flagId: string;
  readonly severity: 'info' | 'warning' | 'risk';
  readonly note: string;
}

export interface FactGraphNode {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly label: string;
  readonly verificationFlags: readonly FactGraphVerificationFlag[];
}

export interface FactGraphEdge {
  readonly edgeId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: FactGraphEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
  readonly periodLabel?: string;
  readonly basisRefs?: readonly string[];
}

export interface FactGraphEdgePatch {
  readonly fromId?: string;
  readonly toId?: string;
  readonly kind?: FactGraphEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
  readonly periodLabel?: string | null;
  readonly basisRefs?: readonly string[];
  readonly flipDirection?: boolean;
}

export interface FactGraphAuditOptions {
  /**
   * 案A（REQ-146）によりマップノード未配置の有効な人物/組織ID（ACT-*）一覧。
   * 両端が既知ノードまたは本一覧に含まれる ACT-↔ACT- 関係線は danglingEdgeIds として誤検知しない。
   */
  readonly knownActorIds?: readonly string[];
}

export interface FactGraphAudit {
  readonly orphanClaimIds: readonly string[];
  readonly contradictionEdgeIds: readonly string[];
  readonly danglingEdgeIds: readonly string[];
}

export interface LegacyActorEdgeProjectionResult {
  /** 各エンティティノードIDごとに、既存エッジから自動射影された関係人物（ACT-）ID一覧 */
  readonly projectedActorIdsByNodeId: Readonly<Record<string, readonly string[]>>;
  /** 案A正規化対象となる人物接続エッジ（ACT-* との involves / affiliated / relation 等）のID一覧 */
  readonly legacyActorEdgeIds: readonly string[];
  /** 正規化適用後に残す非人物エッジ一覧（人物間 hierarchy/affiliated/relation 等は保持） */
  readonly remainingEdgesAfterNormalization: readonly FactGraphEdge[];
}

export interface FactEvidenceGraphEngine {
  /**
   * 同一ノードペア間の複数平行線・逆方向線を許可する。
   * - 自己ループ（`fromId === toId`）は `INVALID_INPUT` で明示禁止する（REQ-148）。
   * - `(fromId, toId, kind, normalizedLabel)` が完全一致する場合のみ `DUPLICATE_ENTITY` で拒否する。
   */
  validateAndAddEdge(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    candidate: FactGraphEdge,
    options?: FactGraphAuditOptions,
  ): Result<readonly FactGraphEdge[]>;
  updateEdge(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    edgeId: string,
    patch: FactGraphEdgePatch,
    options?: FactGraphAuditOptions,
  ): Result<readonly FactGraphEdge[]>;
  auditFactGraph(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    options?: FactGraphAuditOptions,
  ): Result<FactGraphAudit>;
  attachVerificationFlag(
    nodes: readonly FactGraphNode[],
    targetNodeId: string,
    flag: FactGraphVerificationFlag,
  ): Result<readonly FactGraphNode[]>;
  validateClaimRecord(claim: ClaimRecord): Result<ClaimRecord>;
  summarizeClaimsAndAdmissions(
    claims: readonly ClaimRecord[],
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
  ): Result<ClaimPleadingSummary>;
  /**
   * 案A（REQ-146）: 既存の人物ノード接続エッジを非破壊でエンティティノードの関係人物タグへ射影し、
   * ユーザーの明示指示時に `involvedActorIds` へ正規化するための差分を算出する。
   */
  projectAndNormalizeLegacyActorEdges(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
  ): Result<LegacyActorEdgeProjectionResult>;
}
