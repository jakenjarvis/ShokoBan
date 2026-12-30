/**
 * IF契約 D-14: MultiScaleTimelineEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D14-multi-scale-timeline-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 * Rev.2 (REQ-170, REQ-171, REQ-173, REQ-174):
 * - 統一日時表現（TemporalExpression: 全10種・日時/全9種レコード混在端点）の厳密検証・
 *   後方互換自動解釈（resolveEffectiveTemporalExpression）・タイトル最優先フォーマット（formatTemporalExpressionLabel）を追加。
 * - 時系列関連エッジ 2 種（timeline-next / causes）との決定論的双方向同期計画（planTemporalToEdgeSync / planEdgeToTemporalSync）を追加
 *   （非時系列 10 種エッジ完全保護・causes 因果意味保護・マップ未配置ノード無断配置禁止）。
 */
import type {
  DatePrecision,
  EntityKind,
  Result,
  TemporalExpression,
  TemporalSyncEdgeKind,
} from '../common/contracts';

export type TimelineProjectionEntityKind = EntityKind | 'relation';

/** 関係マップとの双方向同期対象となる時系列関連エッジ 2 種（単一正本） */
export const TEMPORAL_SYNC_EDGE_KINDS: readonly TemporalSyncEdgeKind[] = [
  'timeline-next',
  'causes',
] as const;

export interface TimelineProjectionItem {
  readonly id: string;
  readonly entityKind: TimelineProjectionEntityKind;
  readonly occurredAt: string | null;
  readonly precision: DatePrecision;
  readonly recordedAtIso: string;
  readonly lexoRank: string;
  readonly title: string;
  readonly anchorPrevId?: string | null;
  readonly anchorNextId?: string | null;
  /** REQ-170: 統一日時表現（任意・未指定時は occurredAt / precision / anchorPrevId / anchorNextId から自動解釈） */
  readonly temporalExpression?: TemporalExpression | null;
}

export interface EstimatedDateRange {
  readonly earliestBound: string | null;
  readonly latestBound: string | null;
  readonly displayLabel: string;
}

export interface ProjectedTimelineEntry {
  readonly item: TimelineProjectionItem;
  readonly estimatedRange: EstimatedDateRange | null;
}

export interface AdaptiveDurationLabel {
  readonly isRange: boolean;
  readonly minSeconds: number;
  readonly maxSeconds: number;
  readonly text: string;
}

export interface EffectiveTemporalResolutionInput {
  readonly temporalExpression?: TemporalExpression | null;
  readonly legacyDateText?: string | null;
  readonly legacyPrecision?: DatePrecision | 'date' | null;
  readonly legacyDisplayLabel?: string | null;
  readonly legacyAnchorPrevId?: string | null;
  readonly legacyAnchorNextId?: string | null;
}

export interface TemporalSyncEdgeSnapshot {
  readonly edgeId: string;
  readonly fromRefId: string;
  readonly toRefId: string;
  readonly kind: string;
}

export interface TemporalToEdgeSyncInput {
  readonly targetRefId: string;
  readonly previousExpression: TemporalExpression;
  readonly nextExpression: TemporalExpression;
  /** 関係マップ上へ現在配置済（softDeleted 除外）の refId 集合（案 A: 未配置ノードは無断配置・エッジ生成しない） */
  readonly placedRefIds: ReadonlySet<string>;
  readonly existingEdges: readonly TemporalSyncEdgeSnapshot[];
}

export interface TemporalSyncEdgeCreateSpec {
  readonly fromRefId: string;
  readonly toRefId: string;
  readonly kind: 'timeline-next';
}

export interface TemporalToEdgeSyncPlan {
  readonly edgesToCreate: readonly TemporalSyncEdgeCreateSpec[];
  /** 旧アンカーに一致していた timeline-next エッジのみ削除対象（causes および非時系列 10 種は絶対に含めない） */
  readonly edgeIdsToRemove: readonly string[];
  /** 後方互換: 両端が EVT- 参照の場合の同期 anchorPrevEventId / anchorNextEventId */
  readonly legacyEventAnchors: {
    readonly anchorPrevEventId: string | null;
    readonly anchorNextEventId: string | null;
  };
}

export interface TemporalEntityStateSnapshot {
  readonly refId: string;
  readonly effectiveExpression: TemporalExpression;
}

export interface EdgeToTemporalSyncInput {
  readonly changeKind: 'add' | 'update' | 'remove';
  /** 'update' 時の変更前エッジ（'add'/'remove' 時は省略可） */
  readonly previousEdge?: TemporalSyncEdgeSnapshot | null;
  /** 対象エッジ（'add'/'update' 時は変更後、'remove' 時は削除対象） */
  readonly edge: TemporalSyncEdgeSnapshot;
  /** 関連エンティティの現在の日時表現状態（refId 索引） */
  readonly entityStatesByRefId: Readonly<Record<string, TemporalEntityStateSnapshot>>;
}

export interface EdgeToTemporalSyncPatch {
  readonly targetRefId: string;
  readonly nextExpression: TemporalExpression;
  readonly legacyEventAnchors: {
    readonly anchorPrevEventId: string | null;
    readonly anchorNextEventId: string | null;
  };
}

export interface MultiScaleTimelineEngine {
  projectUnifiedTimeline(
    items: readonly TimelineProjectionItem[],
  ): Result<readonly TimelineProjectionItem[]>;
  projectUnifiedTimelineWithRanges(
    items: readonly TimelineProjectionItem[],
  ): Result<readonly ProjectedTimelineEntry[]>;
  generateMidpointLexoRank(prevRank: string | null, nextRank: string | null): Result<string>;
  computeEstimatedRangeForUnknown(
    prevKnown: TimelineProjectionItem | null,
    nextKnown: TimelineProjectionItem | null,
  ): Result<EstimatedDateRange>;
  formatAdaptiveElapsedDuration(
    earlier: { readonly occurredAt: string | null; readonly precision: DatePrecision },
    later: { readonly occurredAt: string | null; readonly precision: DatePrecision },
  ): Result<AdaptiveDurationLabel>;
  /** REQ-170: 統一日時表現（全 10 種・日時/レコード混在端点）の厳密検証（自己参照・暦日逆転を INVALID_INPUT 拒否） */
  validateTemporalExpression?(
    expression: TemporalExpression,
    selfRefId?: string | null,
  ): Result<TemporalExpression>;
  /** REQ-170: 既存日付・旧アンカー（anchorPrev/Next）から統一日時表現への決定論的後方互換解決 */
  resolveEffectiveTemporalExpression?(input: EffectiveTemporalResolutionInput): TemporalExpression;
  /** REQ-173 / REQ-174: 人間向けタイトル最優先の誠実な日時/範囲ラベル整形（ID 先頭連結・架空日付捏造禁止） */
  formatTemporalExpressionLabel?(
    expression: TemporalExpression,
    titleByRefId?: Readonly<Record<string, string>>,
  ): string;
  /** REQ-171: 日時表現変更 → 関係マップ時系列エッジ（timeline-next のみ生成/解除・causes と非時系列 10 種保護・未配置無断生成禁止）の純粋差分計画 */
  planTemporalToEdgeSync?(input: TemporalToEdgeSyncInput): Result<TemporalToEdgeSyncPlan>;
  /** REQ-171: 関係マップエッジ変更（timeline-next / causes のみ対象・他 10 種は空配列返却）→ レコード日時表現への純粋パッチ計画（確定暦日は上書き破壊しない） */
  planEdgeToTemporalSync?(
    input: EdgeToTemporalSyncInput,
  ): Result<readonly EdgeToTemporalSyncPatch[]>;
}
