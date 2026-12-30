/**
 * IF契約 D-18: OrgAndRelationChartEngine
 * 参照IF定義書: docs/interfaces/D18-org-and-relation-chart-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 */
import type { EntityKind, Result } from '../common/contracts';

export interface ActorNodeRecord {
  readonly actorId: string;
  readonly kind: 'person' | 'organization' | 'account';
  readonly displayName: string;
  readonly roleTitle?: string;
  readonly parentOrgActorId?: string | null;
}

export interface ActorRelationRecord {
  readonly relationId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly relationType: string;
  readonly validFromYmd?: string;
  readonly validToYmd?: string;
  readonly basisEntityIds: readonly string[];
}

export interface OrgAndRelationAudit {
  readonly cyclicOrgActorIds: readonly string[];
  readonly unsubstantiatedRelationIds: readonly string[];
  readonly invalidPeriodRelationIds: readonly string[];
  readonly warnings: readonly string[];
}

export interface OrgChartSvgResult {
  readonly svgMarkup: string;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface OrgChartLayoutNode {
  readonly actorId: string;
  readonly kind: 'person' | 'organization' | 'account';
  readonly displayName: string;
  readonly roleTitle?: string;
  readonly parentOrgActorId?: string | null;
  readonly depth: number;
  readonly column: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface OrgChartLayoutEdge {
  readonly edgeId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly label: string;
  readonly periodLabel?: string;
  readonly basisEntityIds: readonly string[];
  readonly isSubstantiated: boolean;
  readonly isDashed: boolean;
}

export interface OrgChartLayoutResult {
  readonly mode: 'org-hierarchy' | 'actor-network';
  readonly widthPx: number;
  readonly heightPx: number;
  readonly nodes: readonly OrgChartLayoutNode[];
  readonly edges: readonly OrgChartLayoutEdge[];
}

export interface OrgAndRelationChartEngine {
  auditOrgAndRelations(
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgAndRelationAudit>;
  computeChartLayout(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgChartLayoutResult>;
  generateChartExports(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<{ readonly mermaidCode: string; readonly markdownRelationTable: string }>;
  generateChartSvgMarkup(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgChartSvgResult>;
  aggregateActorDossier(
    actorId: string,
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
    linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>>,
  ): Result<{
    readonly actor: ActorNodeRecord;
    readonly relatedRelations: readonly ActorRelationRecord[];
    readonly linkedCounts: Readonly<Record<EntityKind, number>>;
  }>;
}
