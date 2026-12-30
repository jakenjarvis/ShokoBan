/**
 * S-01: ActorMigrationPlanner（正規 D-04 CrossCaseMigrationPlanner / D-05 UnifiedIdAndBacklinkEngine 直結版）
 * 参照IF定義書: docs/interfaces/S01-actor-migration-planner.md
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type { Result } from '../../domain/contracts';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';
import type { CaseReferenceSnapshot } from '../../domain/migration/crossCaseMigrationPlanner.contract';
import type { ActorRecord, BidirectionalActorMigrationOutcome, CaseRecord } from '../contracts';
import type {
  ActorMigrationPlannerContract,
  ActorMigrationRequest,
} from './actorMigrationPlanner.contract';

function collectCaseReferencedActorIds(c: CaseRecord): readonly string[] {
  const refs = new Set<string>();
  for (const e of c.timelineEvents) {
    if (!e.softDeleted) {
      for (const actorId of e.involvedActorIds) {
        refs.add(actorId);
      }
    }
  }
  for (const t of c.transactions) {
    if (t.payerActorId) refs.add(t.payerActorId);
    if (t.payeeActorId) refs.add(t.payeeActorId);
  }
  for (const a of c.agreements) {
    if (a.payerActorId) refs.add(a.payerActorId);
    if (a.payeeActorId) refs.add(a.payeeActorId);
  }
  for (const m of c.messages) {
    if (m.actorId) refs.add(m.actorId);
  }
  for (const n of c.graphNodes) {
    if (n.refId) refs.add(n.refId);
  }
  return [...refs];
}

function toCaseReferenceSnapshots(cases: readonly CaseRecord[]): readonly CaseReferenceSnapshot[] {
  return cases.map((c) => ({
    caseId: c.id,
    caseTitle: c.title,
    referencedAssetIds: collectCaseReferencedActorIds(c),
  }));
}

export const actorMigrationPlanner: ActorMigrationPlannerContract = {
  findCasesReferencingGlobalActor(
    actorId: string,
    cases: readonly CaseRecord[],
  ): readonly string[] {
    const snapshots = toCaseReferenceSnapshots(cases);
    const matched: string[] = [];
    for (const snap of snapshots) {
      if (snap.referencedAssetIds.includes(actorId)) {
        matched.push(snap.caseId);
      }
    }
    return matched;
  },

  planAndApplyMigration(req: ActorMigrationRequest): Result<BidirectionalActorMigrationOutcome> {
    const mode = req.mode ?? 'move';
    const allocateCopiedActorId = (fallbackBase: string): string => {
      const existingIds = [
        ...req.globalActors.map((a) => a.id),
        ...req.cases.flatMap((c) => c.actors.map((a) => a.id)),
      ];
      const nextIdRes = unifiedIdAndBacklinkEngine.allocateNextId('actor', existingIds);
      return nextIdRes.ok ? nextIdRes.value : `${fallbackBase}-COPY`;
    };

    if (req.direction === 'case-to-case') {
      if (
        !req.sourceCaseId ||
        !req.targetCaseId ||
        req.sourceCaseId.trim() === req.targetCaseId.trim()
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '事案間移設では異なる移設元事案IDと移設先事案IDを指定してください。',
          },
        };
      }
      const srcCase = req.cases.find((c) => c.id === req.sourceCaseId);
      if (!srcCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移動元の事案が見つかりません。' },
        };
      }
      const targetCase = req.cases.find((c) => c.id === req.targetCaseId);
      if (!targetCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移動先の事案が見つかりません。' },
        };
      }
      const actor = srcCase.actors.find((a) => a.id === req.actorId);
      if (!actor) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の事案別人物マスタが見つかりません。' },
        };
      }

      if (mode === 'independent-copy') {
        const copiedId = allocateCopiedActorId(actor.id);
        const copied: ActorRecord = {
          ...actor,
          id: copiedId,
          scope: 'case',
          caseId: req.targetCaseId,
          updatedAtIso: req.nowIso,
        };
        const nextCases = req.cases.map((c) =>
          c.id === req.targetCaseId
            ? {
                ...c,
                actors: [...c.actors, copied],
                updatedAtIso: req.nowIso,
                revision: c.revision + 1,
              }
            : c,
        );
        return {
          ok: true,
          value: {
            nextGlobalActors: req.globalActors,
            nextCases,
            mode: 'copied',
            blockingCaseIds: [],
            targetActorId: copiedId,
          },
        };
      }

      const moved: ActorRecord = {
        ...actor,
        scope: 'case',
        caseId: req.targetCaseId,
        updatedAtIso: req.nowIso,
      };
      const nextCases = req.cases.map((c) => {
        if (c.id === req.sourceCaseId) {
          return {
            ...c,
            actors: c.actors.filter((a) => a.id !== actor.id),
            updatedAtIso: req.nowIso,
            revision: c.revision + 1,
          };
        }
        if (c.id === req.targetCaseId) {
          return {
            ...c,
            actors: [...c.actors.filter((a) => a.id !== moved.id), moved],
            updatedAtIso: req.nowIso,
            revision: c.revision + 1,
          };
        }
        return c;
      });
      return {
        ok: true,
        value: {
          nextGlobalActors: req.globalActors,
          nextCases,
          mode: 'moved',
          blockingCaseIds: [],
          targetActorId: moved.id,
        },
      };
    }

    if (req.direction === 'case-to-global') {
      const srcCase = req.cases.find((c) => c.id === req.sourceCaseId);
      if (!srcCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移動元の事案が見つかりません。' },
        };
      }
      const actor = srcCase.actors.find((a) => a.id === req.actorId);
      if (!actor) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の事案別人物マスタが見つかりません。' },
        };
      }

      if (mode === 'independent-copy') {
        const copiedId = allocateCopiedActorId(actor.id);
        const copied: ActorRecord = {
          ...actor,
          id: copiedId,
          scope: 'global',
          caseId: undefined,
          updatedAtIso: req.nowIso,
        };
        const nextGlobalActors = [...req.globalActors, copied];
        return {
          ok: true,
          value: {
            nextGlobalActors,
            nextCases: req.cases,
            mode: 'copied',
            blockingCaseIds: [],
            targetActorId: copiedId,
          },
        };
      }

      const promoted: ActorRecord = {
        ...actor,
        scope: 'global',
        caseId: undefined,
        updatedAtIso: req.nowIso,
      };
      const nextGlobalActors = [...req.globalActors.filter((a) => a.id !== actor.id), promoted];
      const nextCases = req.cases.map((c) =>
        c.id === req.sourceCaseId
          ? {
              ...c,
              actors: c.actors.filter((a) => a.id !== actor.id),
              updatedAtIso: req.nowIso,
              revision: c.revision + 1,
            }
          : c,
      );
      return {
        ok: true,
        value: {
          nextGlobalActors,
          nextCases,
          mode: 'moved',
          blockingCaseIds: [],
          targetActorId: promoted.id,
        },
      };
    }

    // global-to-case
    const globalActor = req.globalActors.find((a) => a.id === req.actorId);
    if (!globalActor) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '対象の共通人物マスタが見つかりません。' },
      };
    }
    const targetCase = req.cases.find((c) => c.id === req.targetCaseId);
    if (!targetCase) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '移動先の事案が見つかりません。' },
      };
    }

    if (mode === 'independent-copy') {
      const copiedId = allocateCopiedActorId(globalActor.id);
      const copied: ActorRecord = {
        ...globalActor,
        id: copiedId,
        scope: 'case',
        caseId: req.targetCaseId,
        updatedAtIso: req.nowIso,
      };
      const nextCases = req.cases.map((c) =>
        c.id === req.targetCaseId
          ? {
              ...c,
              actors: [...c.actors, copied],
              updatedAtIso: req.nowIso,
              revision: c.revision + 1,
            }
          : c,
      );
      return {
        ok: true,
        value: {
          nextGlobalActors: req.globalActors,
          nextCases,
          mode: 'copied',
          blockingCaseIds: [],
          targetActorId: copiedId,
        },
      };
    }

    const scanRes = crossCaseMigrationPlanner.scanCrossCaseReferences(
      req.actorId,
      req.targetCaseId,
      toCaseReferenceSnapshots(req.cases),
    );
    if (!scanRes.ok) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: scanRes.error.message },
      };
    }

    const otherRefs = scanRes.value.blockingCaseIds;
    if (!scanRes.value.canMoveSafely) {
      if (!req.forceCopyIfShared) {
        return {
          ok: false,
          error: {
            code: 'MIGRATION_REFERENCED_BY_OTHER_CASES',
            message: `他事案（${otherRefs.join(', ')}）から参照されているため直接移動できません。共通を残したままコピー化してください。`,
            details: { blockingCaseIds: otherRefs },
          },
        };
      }
      const copiedId = allocateCopiedActorId(globalActor.id);
      const copied: ActorRecord = {
        ...globalActor,
        id: copiedId,
        scope: 'case',
        caseId: req.targetCaseId,
        updatedAtIso: req.nowIso,
      };
      const nextCases = req.cases.map((c) =>
        c.id === req.targetCaseId
          ? {
              ...c,
              actors: [...c.actors, copied],
              updatedAtIso: req.nowIso,
              revision: c.revision + 1,
            }
          : c,
      );
      return {
        ok: true,
        value: {
          nextGlobalActors: req.globalActors,
          nextCases,
          mode: 'copied-due-to-shared-refs',
          blockingCaseIds: otherRefs,
          targetActorId: copiedId,
        },
      };
    }

    const moved: ActorRecord = {
      ...globalActor,
      scope: 'case',
      caseId: req.targetCaseId,
      updatedAtIso: req.nowIso,
    };
    const nextGlobalActors = req.globalActors.filter((a) => a.id !== globalActor.id);
    const nextCases = req.cases.map((c) =>
      c.id === req.targetCaseId
        ? {
            ...c,
            actors: [...c.actors.filter((a) => a.id !== moved.id), moved],
            updatedAtIso: req.nowIso,
            revision: c.revision + 1,
          }
        : c,
    );
    return {
      ok: true,
      value: {
        nextGlobalActors,
        nextCases,
        mode: 'moved',
        blockingCaseIds: [],
        targetActorId: moved.id,
      },
    };
  },
};
