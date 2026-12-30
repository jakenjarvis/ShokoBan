/**
 * Thin Facade for backward-compatible store helper imports.
 * Delegates all domain service logic to per-responsibility modules S-01, S-02, S-03.
 */
import type { VaultStateHelpersContract } from './contracts';
import { actorMigrationPlanner } from './services/actorMigrationPlanner';
import { progressMaskingPolicy } from './services/progressMaskingPolicy';
import { vaultBackupSerializer } from './services/vaultBackupSerializer';

export const vaultStateHelpers: VaultStateHelpersContract = {
  findCasesReferencingGlobalActor: (actorId, cases) =>
    actorMigrationPlanner.findCasesReferencingGlobalActor(actorId, cases),
  executeBidirectionalActorMigration: (params) =>
    actorMigrationPlanner.planAndApplyMigration(params),
  sanitizeBackgroundTaskLabel: (task, pseudonymMode, mergedRules) =>
    progressMaskingPolicy.sanitizeTaskLabel(task, pseudonymMode, mergedRules),
  validateCanonicalBackupBundle: (raw) => vaultBackupSerializer.validateCanonicalBundle(raw),
};
