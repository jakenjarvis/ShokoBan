/**
 * 実装 D-19: PseudonymMappingEngine
 * 参照IF定義書: docs/interfaces/D19-pseudonym-mapping-engine.md
 * 所属抽象層: pure-logic-boundary (domain-privacy)
 */
import type { DomainErrorCode, Result, VaultScope } from '../common/contracts';
import type {
  ActorOverrideInput,
  AiRoundTripTokenSession,
  CaseToCasePseudonymRuleMigrationInput,
  CaseToCasePseudonymRuleMigrationOutcome,
  PseudonymMappingEngine,
  PseudonymRule,
  PseudonymRuleCategory,
  PseudonymRuleMigrationInput,
  PseudonymRuleMigrationOutcome,
  PseudonymRulePatch,
  ResidualPiiWarning,
  ResolvedActorPresentation,
} from './pseudonymMappingEngine.contract';

const VALID_RULE_CATEGORIES: ReadonlySet<PseudonymRuleCategory> = new Set([
  'unset',
  'person',
  'org',
  'address',
  'phone',
  'email',
  'bank',
  'bank-account',
  'account-id',
  'property-vehicle',
  'case-ref',
  'other',
]);

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateRuleList(rules: readonly PseudonymRule[]): Result<void> {
  for (const rule of rules) {
    if (rule.sourceText.trim().length === 0) {
      return err('INVALID_INPUT', `ルール ${rule.id} の置換元 (sourceText) は空にできません。`);
    }
    if (rule.replacementText.trim().length === 0) {
      return err(
        'INVALID_INPUT',
        `ルール ${rule.id} の置換後 (replacementText) は空にできません。`,
      );
    }
    if (!VALID_RULE_CATEGORIES.has(rule.category)) {
      return err(
        'INVALID_INPUT',
        `ルール ${rule.id} の分類 (${String(rule.category)}) が不正です。`,
      );
    }
  }
  return ok(undefined);
}

function maskPreview(raw: string): string {
  if (raw.length <= 4) {
    return '***';
  }
  return `${raw.slice(0, 2)}***${raw.slice(-2)}`;
}

const RESIDUAL_PII_DETECTORS: ReadonlyArray<{
  readonly kind: ResidualPiiWarning['kind'];
  readonly pattern: RegExp;
}> = [
  { kind: 'phone', pattern: /(?<!\d)(?:0\d{1,4}-\d{1,4}-\d{3,4}|0[789]0\d{8})(?!\d)/g },
  { kind: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { kind: 'postal-code', pattern: /(?:〒\s*)?\d{3}-\d{4}(?!\d)/g },
  { kind: 'bank-account', pattern: /(?:普通|当座|貯蓄)\s*[0-9]{6,8}(?!\d)/g },
  { kind: 'my-number-like', pattern: /(?<!\d)(?:\d{4}-\d{4}-\d{4}|\d{12})(?!\d)/g },
];

function detectResidualPiiInternal(text: string): readonly ResidualPiiWarning[] {
  const warnings: ResidualPiiWarning[] = [];

  for (const detector of RESIDUAL_PII_DETECTORS) {
    const matcher = new RegExp(detector.pattern.source, 'g');
    let match = matcher.exec(text);
    while (match !== null) {
      warnings.push({
        kind: detector.kind,
        maskedPreview: maskPreview(match[0]),
        index: match.index,
      });
      match = matcher.exec(text);
    }
  }

  warnings.sort((left, right) => left.index - right.index);
  return warnings;
}

function sortRulesLongestFirst(rules: readonly PseudonymRule[]): readonly PseudonymRule[] {
  const uniqueBySource = new Map<string, PseudonymRule>();
  for (const rule of rules) {
    if (!uniqueBySource.has(rule.sourceText)) {
      uniqueBySource.set(rule.sourceText, rule);
    }
  }
  return [...uniqueBySource.values()].sort((left, right) => {
    if (right.sourceText.length !== left.sourceText.length) {
      return right.sourceText.length - left.sourceText.length;
    }
    return left.sourceText.localeCompare(right.sourceText);
  });
}

export const pseudonymMappingEngine: PseudonymMappingEngine = {
  mergeRules(globalRules, caseRules): Result<readonly PseudonymRule[]> {
    const globalCheck = validateRuleList(globalRules);
    if (!globalCheck.ok) {
      return globalCheck;
    }
    const caseCheck = validateRuleList(caseRules);
    if (!caseCheck.ok) {
      return caseCheck;
    }

    const mergedBySource = new Map<string, PseudonymRule>();
    for (const rule of globalRules) {
      mergedBySource.set(rule.sourceText, rule);
    }
    for (const rule of caseRules) {
      mergedBySource.set(rule.sourceText, rule);
    }

    const sorted = [...mergedBySource.values()].sort((left, right) => {
      if (right.sourceText.length !== left.sourceText.length) {
        return right.sourceText.length - left.sourceText.length;
      }
      return left.sourceText.localeCompare(right.sourceText);
    });

    return ok(sorted);
  },

  applyPseudonyms(inputText, mergedRules) {
    const check = validateRuleList(mergedRules);
    if (!check.ok) {
      return check;
    }

    const ordered = sortRulesLongestFirst(mergedRules);
    if (ordered.length === 0) {
      return ok({
        outputText: inputText,
        replacementCount: 0,
        residualWarnings: detectResidualPiiInternal(inputText),
      });
    }

    const lookup = new Map<string, string>(
      ordered.map((rule) => [rule.sourceText, rule.replacementText]),
    );
    const pattern = new RegExp(ordered.map((rule) => escapeRegExp(rule.sourceText)).join('|'), 'g');

    let replacementCount = 0;
    const outputText = inputText.replace(pattern, (matched) => {
      const replacement = lookup.get(matched);
      if (replacement === undefined) {
        return matched;
      }
      replacementCount += 1;
      return replacement;
    });

    return ok({
      outputText,
      replacementCount,
      residualWarnings: detectResidualPiiInternal(outputText),
    });
  },

  tokenizeForAiRoundTrip(inputText, mergedRules): Result<AiRoundTripTokenSession> {
    const check = validateRuleList(mergedRules);
    if (!check.ok) {
      return check;
    }

    const ordered = sortRulesLongestFirst(mergedRules);
    if (ordered.length === 0) {
      return ok({
        maskedPrompt: inputText,
        tokenToOriginalMap: {},
        residualWarnings: detectResidualPiiInternal(inputText),
      });
    }

    const pattern = new RegExp(ordered.map((rule) => escapeRegExp(rule.sourceText)).join('|'), 'g');
    const sourceToToken = new Map<string, string>();
    const tokenToOriginalMap: Record<string, string> = {};
    let tokenSeq = 1;

    const allocateToken = (): string => {
      while (true) {
        const candidate = `[[PII_TOKEN_${String(tokenSeq).padStart(3, '0')}]]`;
        tokenSeq += 1;
        if (!inputText.includes(candidate) && !(candidate in tokenToOriginalMap)) {
          return candidate;
        }
      }
    };

    const maskedPrompt = inputText.replace(pattern, (matched) => {
      const existingToken = sourceToToken.get(matched);
      if (existingToken) {
        return existingToken;
      }
      const nextToken = allocateToken();
      sourceToToken.set(matched, nextToken);
      tokenToOriginalMap[nextToken] = matched;
      return nextToken;
    });

    return ok({
      maskedPrompt,
      tokenToOriginalMap,
      residualWarnings: detectResidualPiiInternal(maskedPrompt),
    });
  },

  restoreAiTokens(aiResponseText, tokenToOriginalMap): Result<string> {
    const keys = Object.keys(tokenToOriginalMap)
      .filter((key) => key.length > 0)
      .sort((a, b) => b.length - a.length);

    if (keys.length === 0) {
      return ok(aiResponseText);
    }

    const pattern = new RegExp(keys.map(escapeRegExp).join('|'), 'g');
    const restored = aiResponseText.replace(
      pattern,
      (matched) => tokenToOriginalMap[matched] ?? matched,
    );
    return ok(restored);
  },

  detectResidualPii(text): readonly ResidualPiiWarning[] {
    return detectResidualPiiInternal(text);
  },

  resolveActorCaseOverride(input: ActorOverrideInput): Result<ResolvedActorPresentation> {
    const actorId = input.actorId.trim();
    const realName = input.realName.trim();
    if (actorId.length === 0) {
      return err('INVALID_INPUT', '人物ID (actorId) は空にできません。');
    }
    if (realName.length === 0) {
      return err('INVALID_INPUT', '実名 (realName) は空にできません。');
    }

    const baseAlias = input.globalAliasName.trim();
    const baseRole = input.globalRoleLabel.trim();
    const overrideAlias = input.caseAliasNameOverride?.trim() ?? '';
    const overrideRole = input.caseRoleLabelOverride?.trim() ?? '';

    const hasAliasOverride = overrideAlias.length > 0 && overrideAlias !== baseAlias;
    const hasRoleOverride = overrideRole.length > 0 && overrideRole !== baseRole;

    return ok({
      actorId,
      effectiveAliasName: hasAliasOverride ? overrideAlias : baseAlias,
      effectiveRoleLabel: hasRoleOverride ? overrideRole : baseRole,
      hasAliasOverride,
      hasRoleOverride,
    });
  },

  applyRuleScopeMigration(
    input: PseudonymRuleMigrationInput,
  ): Result<PseudonymRuleMigrationOutcome> {
    if (input.direction !== 'global-to-case' && input.direction !== 'case-to-global') {
      return err('INVALID_INPUT', '移設方向 (direction) が不正です。');
    }
    if (input.mode !== 'move' && input.mode !== 'independent-copy') {
      return err('INVALID_INPUT', '移設モード (mode) が不正です。');
    }
    const ruleId = input.ruleId.trim();
    if (ruleId.length === 0) {
      return err('INVALID_INPUT', '移設対象ルール ID (ruleId) は空にできません。');
    }
    const allocatedCopyId =
      input.mode === 'independent-copy' ? input.allocatedCopyRuleId.trim() : '';
    if (input.mode === 'independent-copy' && allocatedCopyId.length === 0) {
      return err(
        'INVALID_INPUT',
        '独立複製時の新ルール ID (allocatedCopyRuleId) は空にできません。',
      );
    }

    const isGlobalToCase = input.direction === 'global-to-case';
    const sourceList = isGlobalToCase ? input.globalRules : input.caseRules;
    const targetList = isGlobalToCase ? input.caseRules : input.globalRules;
    const targetScope: VaultScope = isGlobalToCase ? 'case' : 'global';

    const sourceRule = sourceList.find((rule) => rule.id === ruleId);
    if (!sourceRule) {
      return err('NOT_FOUND', `移設元スコープにルール ID「${ruleId}」が存在しません。`);
    }

    if (
      sourceRule.sourceText.trim().length === 0 ||
      sourceRule.replacementText.trim().length === 0
    ) {
      return err('INVALID_INPUT', `移設元ルール「${ruleId}」の置換元または置換後が空です。`);
    }

    if (input.mode === 'move') {
      if (targetList.some((rule) => rule.id === sourceRule.id)) {
        return err(
          'DUPLICATE_ENTITY',
          `移設先に同一ルール ID「${sourceRule.id}」が既に存在します。`,
        );
      }
    } else {
      if (
        sourceList.some((rule) => rule.id === allocatedCopyId) ||
        targetList.some((rule) => rule.id === allocatedCopyId)
      ) {
        return err(
          'DUPLICATE_ENTITY',
          `複製先ルール ID「${allocatedCopyId}」が既存ルールと衝突しています。`,
        );
      }
    }

    const normalizedSourceText = sourceRule.sourceText.trim();
    if (targetList.some((rule) => rule.sourceText.trim() === normalizedSourceText)) {
      return err(
        'DUPLICATE_ENTITY',
        '移設先スコープに同一の置換元テキストを持つ仮名化ルールが既に存在します。',
      );
    }

    const migratedRule: PseudonymRule = {
      ...sourceRule,
      id: input.mode === 'independent-copy' ? allocatedCopyId : sourceRule.id,
      scope: targetScope,
    };

    const nextSourceList =
      input.mode === 'move'
        ? sourceList.filter((rule) => rule.id !== sourceRule.id)
        : [...sourceList];
    const nextTargetList = [...targetList, migratedRule];

    return ok({
      nextGlobalRules: isGlobalToCase ? nextSourceList : nextTargetList,
      nextCaseRules: isGlobalToCase ? nextTargetList : nextSourceList,
      migratedRule,
      mode: input.mode,
    });
  },

  applyCaseToCaseRuleMigration(
    input: CaseToCasePseudonymRuleMigrationInput,
  ): Result<CaseToCasePseudonymRuleMigrationOutcome> {
    if (input.mode !== 'move' && input.mode !== 'independent-copy') {
      return err('INVALID_INPUT', '移設モード (mode) が不正です。');
    }
    const ruleId = input.ruleId.trim();
    if (ruleId.length === 0) {
      return err('INVALID_INPUT', '移設対象ルール ID (ruleId) は空にできません。');
    }
    const allocatedCopyId =
      input.mode === 'independent-copy' ? input.allocatedCopyRuleId.trim() : '';
    if (input.mode === 'independent-copy' && allocatedCopyId.length === 0) {
      return err(
        'INVALID_INPUT',
        '独立複製時の新ルール ID (allocatedCopyRuleId) は空にできません。',
      );
    }

    const sourceRule = input.sourceCaseRules.find((rule) => rule.id === ruleId);
    if (!sourceRule) {
      return err('NOT_FOUND', `移設元事案にルール ID「${ruleId}」が存在しません。`);
    }
    if (
      sourceRule.sourceText.trim().length === 0 ||
      sourceRule.replacementText.trim().length === 0 ||
      !VALID_RULE_CATEGORIES.has(sourceRule.category)
    ) {
      return err('INVALID_INPUT', `移設元ルール「${ruleId}」の内容または分類が不正です。`);
    }

    if (input.mode === 'move') {
      if (input.targetCaseRules.some((rule) => rule.id === sourceRule.id)) {
        return err(
          'DUPLICATE_ENTITY',
          `移設先事案に同一ルール ID「${sourceRule.id}」が既に存在します。`,
        );
      }
    } else if (
      input.sourceCaseRules.some((rule) => rule.id === allocatedCopyId) ||
      input.targetCaseRules.some((rule) => rule.id === allocatedCopyId)
    ) {
      return err(
        'DUPLICATE_ENTITY',
        `複製先ルール ID「${allocatedCopyId}」が既存ルールと衝突しています。`,
      );
    }

    const normalizedSourceText = sourceRule.sourceText.trim();
    if (input.targetCaseRules.some((rule) => rule.sourceText.trim() === normalizedSourceText)) {
      return err(
        'DUPLICATE_ENTITY',
        '移設先事案に同一の置換元テキストを持つ仮名化ルールが既に存在します。',
      );
    }

    const migratedRule: PseudonymRule = {
      ...sourceRule,
      id: input.mode === 'independent-copy' ? allocatedCopyId : sourceRule.id,
      scope: 'case',
    };

    const nextSourceCaseRules =
      input.mode === 'move'
        ? input.sourceCaseRules.filter((rule) => rule.id !== sourceRule.id)
        : [...input.sourceCaseRules];
    const nextTargetCaseRules = [...input.targetCaseRules, migratedRule];

    return ok({
      nextSourceCaseRules,
      nextTargetCaseRules,
      migratedRule,
      mode: input.mode,
    });
  },

  updateRuleInList(
    rules: readonly PseudonymRule[],
    ruleId: string,
    patch: PseudonymRulePatch,
  ): Result<readonly PseudonymRule[]> {
    const trimmedRuleId = ruleId.trim();
    if (trimmedRuleId.length === 0) {
      return err('INVALID_INPUT', '更新対象ルール ID (ruleId) は空にできません。');
    }

    const targetIndex = rules.findIndex((rule) => rule.id === trimmedRuleId);
    if (targetIndex === -1) {
      return err('NOT_FOUND', `ルール ID「${trimmedRuleId}」が見つかりません。`);
    }

    const current = rules[targetIndex];
    if (!current) {
      return err('NOT_FOUND', `ルール ID「${trimmedRuleId}」が見つかりません。`);
    }

    const nextSourceText =
      patch.sourceText !== undefined ? patch.sourceText.trim() : current.sourceText;
    if (nextSourceText.length === 0) {
      return err('INVALID_INPUT', '置換元テキスト (sourceText) は空にできません。');
    }

    const nextReplacementText =
      patch.replacementText !== undefined ? patch.replacementText.trim() : current.replacementText;
    if (nextReplacementText.length === 0) {
      return err('INVALID_INPUT', '置換後テキスト (replacementText) は空にできません。');
    }

    const nextCategory = patch.category !== undefined ? patch.category : current.category;
    if (!VALID_RULE_CATEGORIES.has(nextCategory)) {
      return err('INVALID_INPUT', `仮名化ルール分類 (${String(nextCategory)}) が不正です。`);
    }

    const hasDuplicateSource = rules.some(
      (other) => other.id !== current.id && other.sourceText.trim() === nextSourceText,
    );
    if (hasDuplicateSource) {
      return err(
        'DUPLICATE_ENTITY',
        `同一の置換元テキスト「${nextSourceText}」を持つルールが既に存在します。`,
      );
    }

    const updatedRule: PseudonymRule = {
      ...current,
      sourceText: nextSourceText,
      replacementText: nextReplacementText,
      category: nextCategory,
    };

    const nextRules = rules.map((rule, index) => (index === targetIndex ? updatedRule : rule));
    return ok(nextRules);
  },
};
