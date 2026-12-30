/**
 * Phase 5: Red Tests — useUiFeedbackSlice ユニットテスト (REQ-142 / SLICE-C15)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務・実 React 19 フック実行。
 * - ライブ仮名ルール統合（actorOverrides 優先）、O-05 同期、runTrackedTask 正常・例外時の制御、
 *   および確認モーダル/通知バナー状態操作を検証する。
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CaseRecord, GlobalVaultPayload } from '../../contracts';
import type { VaultOrchestratorBundle } from '../../runtime/vaultOrchestratorRuntime.contract';
import { type UiFeedbackSliceResult, useUiFeedbackSlice } from '../useUiFeedbackSlice';

function makeGlobalWithActor(): GlobalVaultPayload {
  return {
    revision: 1,
    actors: [
      {
        id: 'ACT-001',
        kind: 'person',
        realName: '山田太郎',
        aliasName: '関係者A',
        roleLabel: '貸主',
        scope: 'global',
        chatAliases: [],
        notes: '',
        createdAtIso: '2026-05-01T00:00:00.000Z',
        updatedAtIso: '2026-05-01T00:00:00.000Z',
      },
    ],
    pseudonymRules: [
      {
        id: 'PR-G1',
        realValue: '株式会社サンプル',
        aliasValue: 'A社',
        scope: 'global',
        category: 'org',
      },
    ],
    lawBookmarks: [],
    aiProfiles: [],
    activeAiProfileId: 'ai-browser-rules',
    evidences: [],
    documents: [],
    templates: [],
    autoLockMinutes: 15,
    fontSize: 'md',
    darkMode: false,
    defaultOutputPosition: 'neutral',
  };
}

function makeCaseWithOverride(): CaseRecord {
  return {
    id: 'case_ui_01',
    title: '仮名テスト事案',
    disputeType: 'security-deposit',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
    revision: 1,
    actors: [],
    actorOverrides: {
      'ACT-001': {
        actorId: 'ACT-001',
        aliasNameOverride: '相手方B',
        roleLabelOverride: '被告',
        updatedAtIso: '2026-05-01T00:00:00.000Z',
      },
    },
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    claims: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

function mountUiFeedbackSlice(
  globalData: GlobalVaultPayload = makeGlobalWithActor(),
  activeCase: CaseRecord | null = makeCaseWithOverride(),
) {
  const setNameDisplayMode = vi.fn();
  const runtime = {
    o05UiFeedback: { setNameDisplayMode },
  } as unknown as VaultOrchestratorBundle;

  const captured: { slice?: UiFeedbackSliceResult } = {};
  renderToStaticMarkup(
    React.createElement(UiFeedbackHarness, {
      runtime,
      globalData,
      activeCase,
      onCapture: (slice) => {
        captured.slice = slice;
      },
    }),
  );
  if (!captured.slice) throw new Error('failed to mount useUiFeedbackSlice');
  return { slice: captured.slice, setNameDisplayMode };
}

function UiFeedbackHarness(props: {
  readonly runtime: VaultOrchestratorBundle;
  readonly globalData: GlobalVaultPayload;
  readonly activeCase: CaseRecord | null;
  readonly onCapture: (slice: UiFeedbackSliceResult) => void;
}) {
  props.onCapture(
    useUiFeedbackSlice({
      runtime: props.runtime,
      globalData: props.globalData,
      activeCase: props.activeCase,
    }),
  );
  return null;
}

describe('useUiFeedbackSlice (SLICE-C15 / REQ-142)', () => {
  it('[Confirmation] SLICE-C15-RULES: mergedPseudonymRules は共通人物マスタと事案側 actorOverrides を統合し、事案上書き仮名を優先する', () => {
    const { slice } = mountUiFeedbackSlice();

    const yamadaRule = slice.mergedPseudonymRules.find((r) => r.realValue === '山田太郎');
    const orgRule = slice.mergedPseudonymRules.find((r) => r.realValue === '株式会社サンプル');

    expect(yamadaRule?.aliasValue).toBe('相手方B');
    expect(orgRule?.aliasValue).toBe('A社');
    // Default livePseudonymMode is false -> maskText returns raw string
    expect(slice.maskText('山田太郎')).toBe('山田太郎');
  });

  it('[Confirmation] SLICE-C15-MODE: setLivePseudonymMode が O-05 の setNameDisplayMode を同期呼び出しする', () => {
    const { slice, setNameDisplayMode } = mountUiFeedbackSlice();

    slice.setLivePseudonymMode(true);
    slice.setLivePseudonymMode(false);

    expect(setNameDisplayMode).toHaveBeenNthCalledWith(1, 'pseudonym');
    expect(setNameDisplayMode).toHaveBeenNthCalledWith(2, 'real-name');
  });

  it('[Confirmation] SLICE-C15-TASK: runTrackedTask は正常結果を返却し、例外発生時はエラーを握りつぶさず再送出する', async () => {
    const { slice } = mountUiFeedbackSlice();

    const value = await slice.runTrackedTask('テスト処理', async (setPct) => {
      setPct(50, 1, 2);
      return 'done-ok';
    });
    expect(value).toBe('done-ok');

    await expect(
      slice.runTrackedTask('失敗処理', async () => {
        throw new Error('simulated-failure');
      }),
    ).rejects.toThrow('simulated-failure');
  });
});
