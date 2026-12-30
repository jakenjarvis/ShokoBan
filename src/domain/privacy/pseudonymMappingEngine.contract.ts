/**
 * IF契約 D-19: PseudonymMappingEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D19-pseudonym-mapping-engine.md
 * 所属抽象層: pure-logic-boundary (domain-privacy)
 */
import type { Result, VaultScope } from '../common/contracts';

export type PseudonymRuleCategory =
  | 'unset'
  | 'person'
  | 'org'
  | 'address'
  | 'phone'
  | 'email'
  | 'bank'
  | 'bank-account'
  | 'account-id'
  | 'property-vehicle'
  | 'case-ref'
  | 'other';

export interface PseudonymRule {
  readonly id: string;
  readonly sourceText: string;
  readonly replacementText: string;
  readonly category: PseudonymRuleCategory;
  readonly scope: VaultScope;
}

export interface ResidualPiiWarning {
  readonly kind: 'phone' | 'email' | 'bank-account' | 'postal-code' | 'my-number-like';
  readonly maskedPreview: string;
  readonly index: number;
}

export interface AiRoundTripTokenSession {
  readonly maskedPrompt: string;
  readonly tokenToOriginalMap: Readonly<Record<string, string>>;
  readonly residualWarnings: readonly ResidualPiiWarning[];
}

export interface ActorOverrideInput {
  readonly actorId: string;
  readonly realName: string;
  readonly globalAliasName: string;
  readonly globalRoleLabel: string;
  readonly caseAliasNameOverride?: string;
  readonly caseRoleLabelOverride?: string;
}

export interface ResolvedActorPresentation {
  readonly actorId: string;
  readonly effectiveAliasName: string;
  readonly effectiveRoleLabel: string;
  readonly hasAliasOverride: boolean;
  readonly hasRoleOverride: boolean;
}

export type PseudonymRuleMigrationInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: 'move';
      readonly ruleId: string;
      readonly globalRules: readonly PseudonymRule[];
      readonly caseRules: readonly PseudonymRule[];
    }
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: 'independent-copy';
      readonly ruleId: string;
      readonly globalRules: readonly PseudonymRule[];
      readonly caseRules: readonly PseudonymRule[];
      readonly allocatedCopyRuleId: string;
    };

export interface PseudonymRuleMigrationOutcome {
  readonly nextGlobalRules: readonly PseudonymRule[];
  readonly nextCaseRules: readonly PseudonymRule[];
  readonly migratedRule: PseudonymRule;
  readonly mode: 'move' | 'independent-copy';
}

export type CaseToCasePseudonymRuleMigrationInput =
  | {
      readonly mode: 'move';
      readonly ruleId: string;
      readonly sourceCaseRules: readonly PseudonymRule[];
      readonly targetCaseRules: readonly PseudonymRule[];
    }
  | {
      readonly mode: 'independent-copy';
      readonly ruleId: string;
      readonly sourceCaseRules: readonly PseudonymRule[];
      readonly targetCaseRules: readonly PseudonymRule[];
      readonly allocatedCopyRuleId: string;
    };

export interface CaseToCasePseudonymRuleMigrationOutcome {
  readonly nextSourceCaseRules: readonly PseudonymRule[];
  readonly nextTargetCaseRules: readonly PseudonymRule[];
  readonly migratedRule: PseudonymRule;
  readonly mode: 'move' | 'independent-copy';
}

export interface PseudonymRulePatch {
  readonly sourceText?: string;
  readonly replacementText?: string;
  readonly category?: PseudonymRuleCategory;
}

export interface PseudonymMappingEngine {
  mergeRules(
    globalRules: readonly PseudonymRule[],
    caseRules: readonly PseudonymRule[],
  ): Result<readonly PseudonymRule[]>;
  applyPseudonyms(
    inputText: string,
    mergedRules: readonly PseudonymRule[],
  ): Result<{
    readonly outputText: string;
    readonly replacementCount: number;
    readonly residualWarnings: readonly ResidualPiiWarning[];
  }>;
  tokenizeForAiRoundTrip(
    inputText: string,
    mergedRules: readonly PseudonymRule[],
  ): Result<AiRoundTripTokenSession>;
  restoreAiTokens(
    aiResponseText: string,
    tokenToOriginalMap: Readonly<Record<string, string>>,
  ): Result<string>;
  detectResidualPii(text: string): readonly ResidualPiiWarning[];
  resolveActorCaseOverride(input: ActorOverrideInput): Result<ResolvedActorPresentation>;
  applyRuleScopeMigration(
    input: PseudonymRuleMigrationInput,
  ): Result<PseudonymRuleMigrationOutcome>;
  applyCaseToCaseRuleMigration(
    input: CaseToCasePseudonymRuleMigrationInput,
  ): Result<CaseToCasePseudonymRuleMigrationOutcome>;
  updateRuleInList(
    rules: readonly PseudonymRule[],
    ruleId: string,
    patch: PseudonymRulePatch,
  ): Result<readonly PseudonymRule[]>;
}
