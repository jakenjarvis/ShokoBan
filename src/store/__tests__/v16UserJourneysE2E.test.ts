/**
 * Phase 5 (Red) テスト: E2E-C01 v1.6 主要6利用者シナリオ貫通検証 (REQ-121)
 * SSOT: docs/SPECIFICATION.md REQ-121 / docs/TEST_DESIGN.md §30.3 (E2E-C01)
 */
import { describe, expect, it, vi } from 'vitest';
import { aiConsultantToolEngine } from '../../domain/ai/aiConsultantToolEngine';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import { createWorkspaceFlowAndWindowPolicy } from '../../domain/config/workspaceFlowAndWindowPolicy';
import { documentRevisionEngine } from '../../domain/document/documentRevisionEngine';
import { redactionRecipeEngine } from '../../domain/evidence/redactionRecipeEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { exhibitNumberingAndBriefEngine } from '../../domain/output/exhibitNumberingAndBriefEngine';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import { applyReauthTimeoutPolicyChange } from '../slices/useSessionSlice';

const workspaceFlowAndWindowPolicy = createWorkspaceFlowAndWindowPolicy();

describe('E2E-C01 (REQ-121): v1.6 全6利用者シナリオ貫通テスト', () => {
  it('[Confirmation] シナリオ①: 初回訪問の独立TOP表示 → 金庫作成ゲート → 解錠後22ビュー統合シェルへ遷移できる', () => {
    const landing = workspaceFlowAndWindowPolicy.resolveShellPresentationMode({
      requestedPage: 'landing',
      hasExistingVault: false,
      isUnlocked: false,
    });
    expect(landing).toMatchObject({
      ok: true,
      value: {
        presentation: 'standalone-landing',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
      },
    });

    const createGate = workspaceFlowAndWindowPolicy.resolveShellPresentationMode({
      requestedPage: 'app',
      hasExistingVault: false,
      isUnlocked: false,
    });
    expect(createGate).toMatchObject({
      ok: true,
      value: {
        presentation: 'standalone-vault-gate',
        gateMode: 'create-only',
        showWorkspaceSidebar: false,
      },
    });

    const unlockedShell = workspaceFlowAndWindowPolicy.resolveShellPresentationMode({
      requestedPage: 'app',
      hasExistingVault: true,
      isUnlocked: true,
    });
    expect(unlockedShell).toMatchObject({
      ok: true,
      value: {
        presentation: 'unified-workspace-shell',
        showWorkspaceSidebar: true,
        showWorkspaceHeader: true,
      },
    });
  });

  it('[Confirmation] シナリオ②: 再認証時間切替（パス不要）→ 仮名→実名表示（パス要求）→ 画面目隠し vs 金庫完全ロックが矛盾なく連動する', async () => {
    const verifyMock = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const relaxed = await applyReauthTimeoutPolicyChange({
      currentPreset: 'always',
      nextPreset: '5m',
      currentLastVerifiedAtMs: null,
      nowEpochMs: 1_700_000_000_000,
      verifyPassphrase: verifyMock,
    });
    expect(relaxed.ok).toBe(true);
    expect(verifyMock).toHaveBeenCalledTimes(0);

    // Reveal real names without active reauth -> requires passphrase
    const needPass = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'reveal-real-names',
      preset: '5m',
      lastVerifiedAtMs: null,
      nowEpochMs: 1_700_000_000_000,
    });
    expect(needPass).toMatchObject({ ok: true, value: { requiresPassphraseNow: true } });

    // After passphrase verification -> dismiss-privacy-cover within 5m skips passphrase
    const within5m = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'dismiss-privacy-cover',
      preset: '5m',
      lastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_180_000,
    });
    expect(within5m).toMatchObject({ ok: true, value: { requiresPassphraseNow: false } });

    // Lock modes describe both privacy-cover and full-lock distinctly
    const lockModes = vaultConfigPolicy.listLockModeDescriptors();
    expect(lockModes.map((m) => m.kind)).toEqual(['privacy-cover', 'full-lock']);
  });

  it('[Confirmation] シナリオ③: 未設定分類登録 → AI補完ツール検証 → 被参照(バックリンク)全10種追跡が一貫成立する', () => {
    const toolRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
      callId: 'e2e-cls',
      toolName: 'propose_update_node',
      rawArguments: {
        targetNodeId: 'node-1',
        actorKind: 'professional',
        deadlineCategory: 'appeal',
        scheduleType: 'milestone',
        transactionKind: 'claim-billing',
        reason: '未設定分類の自動補完',
      },
      existingNodeIds: new Set(['node-1']),
    });
    expect(toolRes.ok).toBe(true);

    const idxRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph([
      {
        sourceId: 'DOC-001',
        sourceKind: 'document',
        relationLabel: '参照',
        targetRefs: ['AGR-001', 'E-001', 'ACT-001'],
      },
    ]);
    expect(idxRes.ok).toBe(true);
    if (!idxRes.ok) return;
    const links = unifiedIdAndBacklinkEngine.queryBacklinksForEntity('ACT-001', idxRes.value);
    expect(links.ok).toBe(true);
    if (links.ok) expect(links.value).toHaveLength(1);
  });

  it('[Confirmation] シナリオ④: 5大横断管理（仮名ルール事案間移設＋AIプロンプト雛形保存・適用）が往復成立する', () => {
    const c2c = pseudonymMappingEngine.applyCaseToCaseRuleMigration({
      mode: 'independent-copy',
      ruleId: 'r-1',
      allocatedCopyRuleId: 'r-1-copy',
      sourceCaseRules: [
        {
          id: 'r-1',
          scope: 'case',
          sourceText: '佐藤太郎',
          replacementText: '関係者X',
          category: 'person',
        },
      ],
      targetCaseRules: [],
    });
    expect(c2c.ok).toBe(true);

    const tpl = documentRevisionEngine.buildTemplateFromAiPrompt({
      allocatedTemplateId: 'TPL-010',
      title: '主張整理テンプレート',
      category: 'AI整理',
      promptBody: '{{caseSummary}} について事実と推測を分離してください。',
      createdAtIso: '2026-05-01T00:00:00.000Z',
    });
    expect(tpl.ok).toBe(true);
    if (!tpl.ok) return;
    const applied = documentRevisionEngine.applyAiPromptTemplate({
      template: tpl.value,
      placeholderValues: { caseSummary: '敷金返還' },
    });
    expect(applied.ok).toBe(true);
    if (applied.ok) expect(applied.value.body).toContain('敷金返還');
  });

  it('[Confirmation] シナリオ⑤: 証跡PDF矢印・注釈・根拠条文レシピ検証と被告答弁書ドラフト生成が一貫成立する', () => {
    const recipeRes = redactionRecipeEngine.validateRecipe(
      {
        stripExifOnExport: true,
        layoutMode: 'a4-sequential-recommended',
        redactions: [
          {
            id: 'r1',
            pageNumber: 1,
            x: 0.05,
            y: 0.05,
            width: 0.2,
            height: 0.08,
            reason: '第三者個人情報の保護',
            basisLawIds: ['LAW-001'],
          },
        ],
        highlights: [],
        arrows: [
          {
            id: 'a1',
            pageNumber: 1,
            x1: 0.1,
            y1: 0.1,
            x2: 0.4,
            y2: 0.4,
            colorHex: '#DC2626',
          },
        ],
        annotations: [
          {
            id: 't1',
            pageNumber: 1,
            x: 0.42,
            y: 0.4,
            text: '重要箇所',
            colorHex: '#1D4ED8',
          },
        ],
      },
      1,
    );
    expect(recipeRes.ok).toBe(true);

    const answer = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
      caseTitle: '敷金返還請求事件',
      displayMode: 'real-name',
      claims: [
        {
          claimId: 'CLM-001',
          summary: '原状回復費用：クロス全面張替えを請求',
          stance: 'deny',
          rebuttalNote: '経年劣化であり賃借人負担ではない',
          counterBasisIds: ['E-001'],
        },
      ],
      exhibitLabelByEvidenceId: { 'E-001': '乙第1号証' },
    });
    expect(answer.ok).toBe(true);
    if (answer.ok) {
      expect(answer.value.markdown).toContain('否認');
      expect(answer.value.markdown).toContain('乙第1号証');
    }
  });

  it('[Confirmation] シナリオ⑥: テーマ切替4800ms / reduced-motion短縮タイミングとモバイル下部バー>=44pxが契約どおり解決される', () => {
    expect(vaultConfigPolicy.resolveThemeTransitionTiming(false)).toEqual({
      durationMs: 4800,
      cleanupMs: 5100,
      reducedMotion: false,
    });
    expect(vaultConfigPolicy.resolveThemeTransitionTiming(true)).toEqual({
      durationMs: 300,
      cleanupMs: 400,
      reducedMotion: true,
    });
    const mobileTabs = workspaceFlowAndWindowPolicy.listMobileBottomTabs();
    expect(mobileTabs.every((t) => t.minTouchTargetPx >= 44)).toBe(true);
  });
});
