/**
 * IF契約 S-01: ActorMigrationPlanner (Rev.2)
 * 参照SSOT: docs/INTERFACE_SPEC.md / docs/interfaces/D04-cross-case-migration-planner.md（Store Domain Service）
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type { Result } from '../../domain/contracts';
import type { ActorRecord, BidirectionalActorMigrationOutcome, CaseRecord } from '../contracts';

export interface ActorMigrationRequest {
  readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
  readonly actorId: string;
  readonly sourceCaseId: string;
  readonly targetCaseId: string;
  readonly globalActors: readonly ActorRecord[];
  readonly cases: readonly CaseRecord[];
  readonly nowIso: string;
  readonly mode?: 'move' | 'independent-copy';
  readonly forceCopyIfShared?: boolean;
}

export interface ActorMigrationPlannerContract {
  findCasesReferencingGlobalActor(actorId: string, cases: readonly CaseRecord[]): readonly string[];
  planAndApplyMigration(req: ActorMigrationRequest): Result<BidirectionalActorMigrationOutcome>;
}
