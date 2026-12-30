/**
 * Phase 4 (Red) テスト: D-19 PseudonymMappingEngine
 * SSOT: docs/interfaces/D19-pseudonym-mapping-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D19-C01..C03, D19-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { pseudonymMappingEngine } from '../pseudonymMappingEngine';
import type { PseudonymRule, ResidualPiiWarning } from '../pseudonymMappingEngine.contract';

describe('D-19: PseudonymMappingEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D19-C01: mergeRules と applyPseudonyms は事案優先かつ最長一致単一パスで置換する', () => {
      // Arrange
      const globalRules: readonly PseudonymRule[] = [
        {
          id: 'g1',
          sourceText: '山田',
          replacementText: '人物X',
          category: 'person',
          scope: 'global',
        },
      ];
      const caseRules: readonly PseudonymRule[] = [
        {
          id: 'c1',
          sourceText: '山田',
          replacementText: '相手方A',
          category: 'person',
          scope: 'case',
        },
        {
          id: 'c2',
          sourceText: '山田太郎',
          replacementText: '相手方代表',
          category: 'person',
          scope: 'case',
        },
      ];

      // Act
      const mergedRes = pseudonymMappingEngine.mergeRules(globalRules, caseRules);
      expect(mergedRes.ok).toBe(true);
      if (!mergedRes.ok) return;

      const appliedRes = pseudonymMappingEngine.applyPseudonyms(
        '山田太郎と山田が同席した。',
        mergedRes.value,
      );

      // Assert
      expect(appliedRes.ok).toBe(true);
      if (appliedRes.ok) {
        expect(appliedRes.value.outputText).toBe('相手方代表と相手方Aが同席した。');
        expect(appliedRes.value.replacementCount).toBe(2);
      }
    });

    it('[Confirmation] D19-C02: tokenizeForAiRoundTrip と restoreAiTokens は生実名ゼロで往復復元する', () => {
      // Arrange
      const rules: readonly PseudonymRule[] = [
        {
          id: 'r1',
          sourceText: '山田太郎',
          replacementText: '相手方A',
          category: 'person',
          scope: 'case',
        },
        {
          id: 'r2',
          sourceText: '株式会社サンプル',
          replacementText: '相手方法人',
          category: 'org',
          scope: 'case',
        },
      ];

      // Act
      const tokenized = pseudonymMappingEngine.tokenizeForAiRoundTrip(
        '山田太郎（株式会社サンプル）へ請求書を送付した。',
        rules,
      );
      expect(tokenized.ok).toBe(true);
      if (!tokenized.ok) return;

      const aiResponse = `要約: ${tokenized.value.maskedPrompt}`;
      const restored = pseudonymMappingEngine.restoreAiTokens(
        aiResponse,
        tokenized.value.tokenToOriginalMap,
      );

      // Assert
      expect(tokenized.value.maskedPrompt).not.toContain('山田太郎');
      expect(tokenized.value.maskedPrompt).not.toContain('株式会社サンプル');
      expect(restored.ok).toBe(true);
      if (restored.ok) {
        expect(restored.value).toBe('要約: 山田太郎（株式会社サンプル）へ請求書を送付した。');
      }
    });

    it('[Confirmation] D19-C03: detectResidualPii は未登録の電話・メール・郵便番号・口座/マイナンバー様桁列を検知する', () => {
      // Arrange
      const text =
        '連絡先 090-1234-5678 / test@example.co.jp / 〒100-0001 / 普通 1234567 / 個人番号 123456789012';

      // Act
      const warnings = pseudonymMappingEngine.detectResidualPii(text);

      // Assert
      const kinds = new Set(warnings.map((w: ResidualPiiWarning) => w.kind));
      expect(kinds.has('phone')).toBe(true);
      expect(kinds.has('email')).toBe(true);
      expect(kinds.has('postal-code')).toBe(true);
      expect(kinds.has('my-number-like')).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・空ルール・正規表現メタ文字・連鎖置換防止・残存漏洩', () => {
    it('[Falsification #1/#3] D19-F01: 空の sourceText/replacementText は INVALID_INPUT、メタ文字含有名はリテラル安全置換する', () => {
      // Act
      const emptySource = pseudonymMappingEngine.mergeRules(
        [{ id: 'bad1', sourceText: '', replacementText: 'A', category: 'person', scope: 'global' }],
        [],
      );
      const emptyRepl = pseudonymMappingEngine.mergeRules(
        [
          {
            id: 'bad2',
            sourceText: '山田',
            replacementText: '',
            category: 'person',
            scope: 'global',
          },
        ],
        [],
      );
      const regexMetaRes = pseudonymMappingEngine.applyPseudonyms('株式会社(仮)[1]*$への通知', [
        {
          id: 'meta',
          sourceText: '株式会社(仮)[1]*$',
          replacementText: '対象法人',
          category: 'org',
          scope: 'case',
        },
      ]);

      // Assert
      expect(emptySource.ok).toBe(false);
      if (!emptySource.ok) expect(emptySource.error.code).toBe('INVALID_INPUT');

      expect(emptyRepl.ok).toBe(false);
      if (!emptyRepl.ok) expect(emptyRepl.error.code).toBe('INVALID_INPUT');

      expect(regexMetaRes.ok).toBe(true);
      if (regexMetaRes.ok) {
        expect(regexMetaRes.value.outputText).toBe('対象法人への通知');
      }
    });

    it('[Falsification #7] D19-F02: A->B かつ B->C の連鎖ルールでも単一パスのため A は B で止まり C へ多重置換されない', () => {
      // Arrange
      const chainedRules: readonly PseudonymRule[] = [
        {
          id: 'r1',
          sourceText: '実名A',
          replacementText: '仮名B',
          category: 'person',
          scope: 'case',
        },
        {
          id: 'r2',
          sourceText: '仮名B',
          replacementText: '誤連鎖C',
          category: 'person',
          scope: 'case',
        },
      ];

      // Act
      const result = pseudonymMappingEngine.applyPseudonyms('実名Aと仮名Bの会話', chainedRules);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.outputText).toBe('仮名Bと誤連鎖Cの会話');
      }
    });

    it('[Falsification #11] D19-F03: 置換後の出力に未登録電話番号が残っている場合は residualWarnings が非空で返る', () => {
      // Act
      const result = pseudonymMappingEngine.applyPseudonyms(
        '山田太郎の連絡先は 080-9876-5432 です。',
        [
          {
            id: 'r1',
            sourceText: '山田太郎',
            replacementText: '相手方A',
            category: 'person',
            scope: 'case',
          },
        ],
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.outputText).toContain('相手方A');
        expect(result.value.residualWarnings.length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D19-C04: resolveActorCaseOverride は共通人物への事案別仮名・役割上書きを正確に解決し未指定項目は共通値へフォールバックする', () => {
      // Act
      const bothOverridden = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: 'ACT-001',
        realName: '山田太郎',
        globalAliasName: '関係者A',
        globalRoleLabel: '取引先担当',
        caseAliasNameOverride: '  相手方代表  ',
        caseRoleLabelOverride: '  賃借人  ',
      });
      const aliasOnly = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: 'ACT-001',
        realName: '山田太郎',
        globalAliasName: '関係者A',
        globalRoleLabel: '取引先担当',
        caseAliasNameOverride: '通知先X',
      });
      const noOverride = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: 'ACT-001',
        realName: '山田太郎',
        globalAliasName: '関係者A',
        globalRoleLabel: '取引先担当',
      });

      // Assert
      expect(bothOverridden.ok).toBe(true);
      if (bothOverridden.ok) {
        expect(bothOverridden.value).toEqual({
          actorId: 'ACT-001',
          effectiveAliasName: '相手方代表',
          effectiveRoleLabel: '賃借人',
          hasAliasOverride: true,
          hasRoleOverride: true,
        });
      }
      expect(aliasOnly.ok).toBe(true);
      if (aliasOnly.ok) {
        expect(aliasOnly.value.effectiveAliasName).toBe('通知先X');
        expect(aliasOnly.value.effectiveRoleLabel).toBe('取引先担当');
        expect(aliasOnly.value.hasAliasOverride).toBe(true);
        expect(aliasOnly.value.hasRoleOverride).toBe(false);
      }
      expect(noOverride.ok).toBe(true);
      if (noOverride.ok) {
        expect(noOverride.value.effectiveAliasName).toBe('関係者A');
        expect(noOverride.value.effectiveRoleLabel).toBe('取引先担当');
        expect(noOverride.value.hasAliasOverride).toBe(false);
        expect(noOverride.value.hasRoleOverride).toBe(false);
      }
    });

    it('[Falsification #1/#3] D19-F04: 空actorId・空白realNameは INVALID_INPUT、空白のみ・同一値の上書きは上書き無効として扱う', () => {
      // Act
      const emptyActorId = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: '   ',
        realName: '山田太郎',
        globalAliasName: 'A',
        globalRoleLabel: '担当',
      });
      const emptyRealName = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: 'ACT-001',
        realName: '',
        globalAliasName: 'A',
        globalRoleLabel: '担当',
      });
      const blankOverride = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: 'ACT-001',
        realName: '山田太郎',
        globalAliasName: '関係者A',
        globalRoleLabel: '取引先',
        caseAliasNameOverride: '   ',
        caseRoleLabelOverride: '取引先',
      });

      // Assert
      expect(emptyActorId.ok).toBe(false);
      if (!emptyActorId.ok) expect(emptyActorId.error.code).toBe('INVALID_INPUT');
      expect(emptyRealName.ok).toBe(false);
      if (!emptyRealName.ok) expect(emptyRealName.error.code).toBe('INVALID_INPUT');
      expect(blankOverride.ok).toBe(true);
      if (blankOverride.ok) {
        expect(blankOverride.value.effectiveAliasName).toBe('関係者A');
        expect(blankOverride.value.effectiveRoleLabel).toBe('取引先');
        expect(blankOverride.value.hasAliasOverride).toBe(false);
        expect(blankOverride.value.hasRoleOverride).toBe(false);
      }
    });

    it('[Confirmation] D19-C05: applyRuleScopeMigration の move は非人物PIIルールを GLK⇄CK 双方向で移動し scope を正規化して入力配列を不変保持する', () => {
      // Arrange
      const globalRules: readonly PseudonymRule[] = [
        {
          id: 'pii-bank-1',
          sourceText: 'みずほ銀行 新宿支店 1234567',
          replacementText: '【口座A】',
          category: 'bank-account',
          scope: 'global',
        },
      ];
      const caseRules: readonly PseudonymRule[] = [
        {
          id: 'pii-addr-1',
          sourceText: '東京都新宿区西新宿1-1-1',
          replacementText: '【住所A】',
          category: 'address',
          scope: 'case',
        },
        {
          id: 'pii-phone-1',
          sourceText: '090-1111-2222',
          replacementText: '【電話A】',
          category: 'phone',
          scope: 'case',
        },
      ];
      const globalBefore = structuredClone(globalRules);
      const caseBefore = structuredClone(caseRules);

      // Act
      const g2c = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: 'pii-bank-1',
        globalRules,
        caseRules,
      });
      const c2g = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'case-to-global',
        mode: 'move',
        ruleId: 'pii-addr-1',
        globalRules,
        caseRules,
      });

      // Assert
      expect(globalRules).toEqual(globalBefore);
      expect(caseRules).toEqual(caseBefore);
      expect(g2c.ok).toBe(true);
      if (g2c.ok) {
        expect(g2c.value.mode).toBe('move');
        expect(g2c.value.nextGlobalRules).toHaveLength(0);
        expect(g2c.value.nextCaseRules).toHaveLength(3);
        expect(g2c.value.migratedRule.scope).toBe('case');
        expect(g2c.value.nextCaseRules[2]).toEqual(g2c.value.migratedRule);
      }
      expect(c2g.ok).toBe(true);
      if (c2g.ok) {
        expect(c2g.value.mode).toBe('move');
        expect(c2g.value.nextCaseRules.map((r) => r.id)).toEqual(['pii-phone-1']);
        expect(c2g.value.nextGlobalRules).toHaveLength(2);
        expect(c2g.value.migratedRule.scope).toBe('global');
        expect(c2g.value.nextGlobalRules[1]).toEqual(c2g.value.migratedRule);
      }
    });

    it('[Confirmation] D19-C06: applyRuleScopeMigration の independent-copy は移設元を無傷保持し allocatedCopyRuleId と正規化 scope で移設先へ複製追加する', () => {
      // Arrange
      const globalRules: readonly PseudonymRule[] = [
        {
          id: 'pii-bank-1',
          sourceText: '1234567',
          replacementText: '【口座A】',
          category: 'bank-account',
          scope: 'global',
        },
      ];
      const caseRules: readonly PseudonymRule[] = [
        {
          id: 'pii-phone-1',
          sourceText: '090-1111-2222',
          replacementText: '【電話A】',
          category: 'phone',
          scope: 'case',
        },
      ];

      // Act
      const g2cCopy = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'independent-copy',
        ruleId: 'pii-bank-1',
        globalRules,
        caseRules,
        allocatedCopyRuleId: 'pii-bank-1__copy_1',
      });
      const c2gCopy = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'case-to-global',
        mode: 'independent-copy',
        ruleId: 'pii-phone-1',
        globalRules,
        caseRules,
        allocatedCopyRuleId: 'pii-phone-1__copy_1',
      });

      // Assert
      expect(g2cCopy.ok).toBe(true);
      if (g2cCopy.ok) {
        expect(g2cCopy.value.mode).toBe('independent-copy');
        expect(g2cCopy.value.nextGlobalRules).toEqual(globalRules);
        expect(g2cCopy.value.nextCaseRules).toHaveLength(2);
        expect(g2cCopy.value.migratedRule).toEqual({
          id: 'pii-bank-1__copy_1',
          sourceText: '1234567',
          replacementText: '【口座A】',
          category: 'bank-account',
          scope: 'case',
        });
      }
      expect(c2gCopy.ok).toBe(true);
      if (c2gCopy.ok) {
        expect(c2gCopy.value.mode).toBe('independent-copy');
        expect(c2gCopy.value.nextCaseRules).toEqual(caseRules);
        expect(c2gCopy.value.nextGlobalRules).toHaveLength(2);
        expect(c2gCopy.value.migratedRule).toEqual({
          id: 'pii-phone-1__copy_1',
          sourceText: '090-1111-2222',
          replacementText: '【電話A】',
          category: 'phone',
          scope: 'global',
        });
      }
    });

    it('[Falsification #1/#3] D19-F05: applyRuleScopeMigration は空ruleId・空白allocatedCopyRuleId・未知direction/mode・移設元ルール空文字を INVALID_INPUT、未存在IDを NOT_FOUND で拒否する', () => {
      // Arrange
      const validGlobal: readonly PseudonymRule[] = [
        {
          id: 'g-1',
          sourceText: '090-1111-2222',
          replacementText: '【電話】',
          category: 'phone',
          scope: 'global',
        },
      ];
      const brokenGlobal: readonly PseudonymRule[] = [
        {
          id: 'g-bad',
          sourceText: '   ',
          replacementText: '【電話】',
          category: 'phone',
          scope: 'global',
        },
      ];

      // Act
      const emptyRuleId = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: '   ',
        globalRules: validGlobal,
        caseRules: [],
      });
      const blankCopyId = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'independent-copy',
        ruleId: 'g-1',
        globalRules: validGlobal,
        caseRules: [],
        allocatedCopyRuleId: '   ',
      });
      const unknownDirection = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'sideways' as 'global-to-case',
        mode: 'move',
        ruleId: 'g-1',
        globalRules: validGlobal,
        caseRules: [],
      });
      const unknownMode = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'clone' as 'move',
        ruleId: 'g-1',
        globalRules: validGlobal,
        caseRules: [],
      });
      const missingRule = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: 'g-missing',
        globalRules: validGlobal,
        caseRules: [],
      });
      const brokenSource = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: 'g-bad',
        globalRules: brokenGlobal,
        caseRules: [],
      });

      // Assert
      for (const failure of [
        emptyRuleId,
        blankCopyId,
        unknownDirection,
        unknownMode,
        brokenSource,
      ]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(missingRule.ok).toBe(false);
      if (!missingRule.ok) expect(missingRule.error.code).toBe('NOT_FOUND');
    });

    it('[Falsification #4] D19-F06: applyRuleScopeMigration は移設先 sourceText.trim() 重複および ID 衝突（移設元・移設先双方）を DUPLICATE_ENTITY で拒否する', () => {
      // Arrange
      const globalRules: readonly PseudonymRule[] = [
        {
          id: 'g-1',
          sourceText: '090-1111-2222',
          replacementText: '【電話G】',
          category: 'phone',
          scope: 'global',
        },
        {
          id: 'shared-id',
          sourceText: '東京都千代田区1-1',
          replacementText: '【住所G】',
          category: 'address',
          scope: 'global',
        },
      ];
      const caseRules: readonly PseudonymRule[] = [
        {
          id: 'c-dup',
          sourceText: '  090-1111-2222  ',
          replacementText: '【電話C】',
          category: 'phone',
          scope: 'case',
        },
        {
          id: 'shared-id',
          sourceText: '大阪府大阪市2-2',
          replacementText: '【住所C】',
          category: 'address',
          scope: 'case',
        },
      ];

      // Act
      const dupSourceText = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: 'g-1',
        globalRules,
        caseRules,
      });
      const dupIdOnMove = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'move',
        ruleId: 'shared-id',
        globalRules,
        caseRules,
      });
      const dupCopyIdInSource = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'independent-copy',
        ruleId: 'shared-id',
        globalRules,
        caseRules: [],
        allocatedCopyRuleId: 'g-1',
      });
      const dupCopyIdInTarget = pseudonymMappingEngine.applyRuleScopeMigration({
        direction: 'global-to-case',
        mode: 'independent-copy',
        ruleId: 'shared-id',
        globalRules,
        caseRules,
        allocatedCopyRuleId: 'c-dup',
      });

      // Assert
      for (const failure of [dupSourceText, dupIdOnMove, dupCopyIdInSource, dupCopyIdInTarget]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('DUPLICATE_ENTITY');
      }
    });
  });

  describe('[v1.6] 事案間仮名ルール移設/独立コピー ＆ インライン編集（applyCaseToCaseRuleMigration / updateRuleInList）', () => {
    it('[Confirmation] D19-C07: applyCaseToCaseRuleMigration の move と independent-copy が入力不変で事案A→事案Bへ正確に反映される', () => {
      // Arrange
      const sourceCaseRules: readonly PseudonymRule[] = [
        {
          id: 'c-rule-1',
          sourceText: '佐藤一郎',
          replacementText: '相手方B',
          category: 'person',
          scope: 'case',
        },
        {
          id: 'c-rule-2',
          sourceText: '品川区大崎1-2-3',
          replacementText: '【物件所在地】',
          category: 'property-vehicle',
          scope: 'case',
        },
      ];
      const targetCaseRules: readonly PseudonymRule[] = [];
      const sourceBefore = structuredClone(sourceCaseRules);

      // Act
      const moved = pseudonymMappingEngine.applyCaseToCaseRuleMigration({
        mode: 'move',
        ruleId: 'c-rule-1',
        sourceCaseRules,
        targetCaseRules,
      });
      const copied = pseudonymMappingEngine.applyCaseToCaseRuleMigration({
        mode: 'independent-copy',
        ruleId: 'c-rule-2',
        sourceCaseRules,
        targetCaseRules,
        allocatedCopyRuleId: 'c-rule-2__copy_b',
      });

      // Assert
      expect(sourceCaseRules).toEqual(sourceBefore);
      expect(moved.ok).toBe(true);
      if (moved.ok) {
        expect(moved.value.mode).toBe('move');
        expect(moved.value.nextSourceCaseRules.map((r) => r.id)).toEqual(['c-rule-2']);
        expect(moved.value.nextTargetCaseRules).toHaveLength(1);
        expect(moved.value.migratedRule.scope).toBe('case');
      }
      expect(copied.ok).toBe(true);
      if (copied.ok) {
        expect(copied.value.mode).toBe('independent-copy');
        expect(copied.value.nextSourceCaseRules).toEqual(sourceCaseRules);
        expect(copied.value.nextTargetCaseRules).toHaveLength(1);
        expect(copied.value.migratedRule.id).toBe('c-rule-2__copy_b');
        expect(copied.value.migratedRule.scope).toBe('case');
      }
    });

    it('[Confirmation] D19-C08: updateRuleInList は対象ルールのみを不変更新しトリム正規化・全12種カテゴリを受理する', () => {
      // Arrange
      const rules: readonly PseudonymRule[] = [
        {
          id: 'r-1',
          sourceText: '旧実名',
          replacementText: '旧仮名',
          category: 'unset',
          scope: 'global',
        },
        {
          id: 'r-2',
          sourceText: '別ルール',
          replacementText: '別仮名',
          category: 'case-ref',
          scope: 'global',
        },
      ];
      const before = structuredClone(rules);

      // Act
      const updated = pseudonymMappingEngine.updateRuleInList(rules, 'r-1', {
        sourceText: '  新実名  ',
        replacementText: '  新仮名  ',
        category: 'account-id',
      });

      // Assert
      expect(rules).toEqual(before);
      expect(updated.ok).toBe(true);
      if (updated.ok) {
        expect(updated.value[0]).toEqual({
          id: 'r-1',
          sourceText: '新実名',
          replacementText: '新仮名',
          category: 'account-id',
          scope: 'global',
        });
        expect(updated.value[1]).toEqual(rules[1]);
      }
    });

    it('[Falsification #1/#3/#4] D19-F07: applyCaseToCaseRuleMigration・updateRuleInList の不在ID・空文字・重複sourceTextを厳格拒否する', () => {
      // Arrange
      const rules: readonly PseudonymRule[] = [
        {
          id: 'r-1',
          sourceText: '山田太郎',
          replacementText: '甲氏',
          category: 'person',
          scope: 'case',
        },
        {
          id: 'r-2',
          sourceText: '鈴木花子',
          replacementText: '乙氏',
          category: 'person',
          scope: 'case',
        },
      ];

      // Act
      const missingMove = pseudonymMappingEngine.applyCaseToCaseRuleMigration({
        mode: 'move',
        ruleId: 'missing',
        sourceCaseRules: rules,
        targetCaseRules: [],
      });
      const missingUpdate = pseudonymMappingEngine.updateRuleInList(rules, 'missing', {
        replacementText: '丙氏',
      });
      const blankSourceUpdate = pseudonymMappingEngine.updateRuleInList(rules, 'r-1', {
        sourceText: '   ',
      });
      const blankReplacementUpdate = pseudonymMappingEngine.updateRuleInList(rules, 'r-1', {
        replacementText: '   ',
      });
      const dupSourceUpdate = pseudonymMappingEngine.updateRuleInList(rules, 'r-1', {
        sourceText: '鈴木花子',
      });

      // Assert
      expect(missingMove.ok).toBe(false);
      if (!missingMove.ok) expect(missingMove.error.code).toBe('NOT_FOUND');
      expect(missingUpdate.ok).toBe(false);
      if (!missingUpdate.ok) expect(missingUpdate.error.code).toBe('NOT_FOUND');
      expect(blankSourceUpdate.ok).toBe(false);
      if (!blankSourceUpdate.ok) expect(blankSourceUpdate.error.code).toBe('INVALID_INPUT');
      expect(blankReplacementUpdate.ok).toBe(false);
      if (!blankReplacementUpdate.ok)
        expect(blankReplacementUpdate.error.code).toBe('INVALID_INPUT');
      expect(dupSourceUpdate.ok).toBe(false);
      if (!dupSourceUpdate.ok) expect(dupSourceUpdate.error.code).toBe('DUPLICATE_ENTITY');
    });
  });
});
