/**
 * Phase 5: Red Tests — useSyncSlice commitActiveCase / commitGlobalData 連続非同期コミット整合性 (NG-1 / REQ-099・100)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務・Fixture 最小化。
 * - runAiConsultantTurn / retryFailedAiConsultantMessage が同一クロージャから commitActiveCase を
 *   2回連続呼び出しても、古い activeCase クロージャで上書きせず、送信中ユーザー発言・AI応答（または失敗状態）
 *   が消失しないことを Confirmation / Falsification 両面で検証する。
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CIPHER_SUITE_VERSION } from '../../../domain/contracts';
import type { CaseRecord, GlobalVaultPayload, VaultKeyHeader } from '../../contracts';
import {
  appendPendingUserMessageToSession,
  resolveAiConsultantTurnInSession,
} from '../useAiLegalSlice';
import { type SyncSliceResult, useSyncSlice } from '../useSyncSlice';
import type { UiFeedbackSliceResult } from '../useUiFeedbackSlice';
import type { VaultCoreBridge } from '../vaultStoreTypes';

const BASE_NOW = '2026-05-01T10:00:00.000Z';
const DONE_NOW = '2026-05-01T10:01:00.000Z';

function makeCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id: 'case_sync_001',
    title: '非同期コミット検証事案',
    disputeType: 'loan',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    revision: 1,
    actors: [],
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
    ...overrides,
  };
}

function makeGlobalData(overrides: Partial<GlobalVaultPayload> = {}): GlobalVaultPayload {
  return {
    revision: 1,
    actors: [],
    pseudonymRules: [],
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
    ...overrides,
  };
}

function makeHeader(): VaultKeyHeader {
  const dummyWrapped = {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: 'AA==',
    aesIvBase64: 'AA==',
    xchachaNonceBase64: 'AA==',
    ciphertextBase64: 'AA==',
    aadCanonical: 'aad',
    blockSize: 32,
  };
  return {
    version: 1,
    operationMode: 'local',
    tenantUid: 'tenant_test',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    argon2Params: {
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
      saltBase64: 'AA==',
    },
    wrappedMvkByKek: {
      keyId: 'mvk_kek',
      envelope: dummyWrapped,
    },
    wrappedMvkByRecovery: {
      keyId: 'mvk_rec',
      envelope: dummyWrapped,
    },
    wrappedGlkByMvk: {
      keyId: 'glk_mvk',
      envelope: dummyWrapped,
    },
    wrappedCaseKeysByMvk: {},
  };
}

function SyncSliceHarness(props: {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly onCapture: (slice: SyncSliceResult) => void;
}) {
  props.onCapture(useSyncSlice({ bridge: props.bridge, ui: props.ui }));
  return null;
}

function mountSyncSliceHarness(initialCase: CaseRecord, initialGlobal = makeGlobalData()) {
  let stateCases: readonly CaseRecord[] = [initialCase];
  let stateGlobal: GlobalVaultPayload = initialGlobal;
  const header = makeHeader();

  const casesRef = { current: stateCases };
  const globalDataRef = { current: stateGlobal };
  const headerRef = { current: header as VaultKeyHeader | null };

  const setCases = vi.fn(
    (updater: readonly CaseRecord[] | ((prev: readonly CaseRecord[]) => readonly CaseRecord[])) => {
      stateCases = typeof updater === 'function' ? updater(stateCases) : updater;
    },
  );
  const setGlobalData = vi.fn(
    (updater: GlobalVaultPayload | ((prev: GlobalVaultPayload) => GlobalVaultPayload)) => {
      stateGlobal = typeof updater === 'function' ? updater(stateGlobal) : updater;
    },
  );

  const bridge = {
    header,
    headerRef,
    isUnlocked: true,
    isOnline: false,
    firebaseUser: null,
    runtime: { b06Firebase: {} },
    keyRingRef: { current: { mvk: null, glk: null, caseKeys: new Map() } },
    localCipherTagRef: { current: new Map() },
    baseSyncedMetaRef: { current: new Map() },
    globalData: stateGlobal,
    globalDataRef,
    cases: stateCases,
    casesRef,
    activeCase: initialCase,
    activeCaseId: initialCase.id,
    offlineSyncQueue: [],
    offlineSyncQueueRef: { current: [] },
    syncConflicts: [],
    liveProviderQuotas: [],
    driveAccessToken: null,
    dropboxAccessToken: null,
    driveQuota: null,
    setHeader: vi.fn(),
    setGlobalData,
    setCases,
    setActiveCaseId: vi.fn(),
    setOfflineSyncQueue: vi.fn(),
    setSyncConflicts: vi.fn(),
    setCloudSyncStatus: vi.fn(),
    setLiveProviderQuotas: vi.fn(),
    setDriveAccessToken: vi.fn(),
    setDropboxAccessToken: vi.fn(),
    setDriveQuota: vi.fn(),
    setNoticeBanner: vi.fn(),
  } as unknown as VaultCoreBridge;

  const ui = {
    runTrackedTask: vi.fn(
      async (_label: string, fn: (setPct: (p: number) => void) => Promise<unknown>) => fn(vi.fn()),
    ),
    setNoticeBanner: vi.fn(),
  } as unknown as UiFeedbackSliceResult;

  const captured: { slice?: SyncSliceResult } = {};
  renderToStaticMarkup(
    React.createElement(SyncSliceHarness, {
      bridge,
      ui,
      onCapture: (slice) => {
        captured.slice = slice;
      },
    }),
  );
  if (!captured.slice) {
    throw new Error('SyncSliceHarness failed to capture slice');
  }

  return {
    slice: captured.slice,
    casesRef,
    globalDataRef,
    getStateCases: () => stateCases,
    getStateGlobal: () => stateGlobal,
  };
}

describe('useSyncSlice commitActiveCase / commitGlobalData (NG-1 regression)', () => {
  it('[Confirmation] SLICE-C02-ASYNC: 同一クロージャから commitActiveCase を2段階連続実行しても、送信中ユーザー発言とAI応答が消失せず最新リビジョンで保持される', async () => {
    const harness = mountSyncSliceHarness(makeCase());

    await harness.slice.commitActiveCase((c) =>
      appendPendingUserMessageToSession(c, 'msg_u1', '敷金の争点を整理して', BASE_NOW),
    );

    const afterPending = harness.casesRef.current[0];
    const pendingSessionId = afterPending?.activeAiConsultantSessionId ?? '';
    const pendingMessages =
      afterPending?.aiConsultantSessions?.find((s) => s.sessionId === pendingSessionId)?.messages ??
      [];
    expect(afterPending?.revision).toBe(2);
    expect(pendingMessages).toHaveLength(1);
    expect(pendingMessages[0]).toMatchObject({
      id: 'msg_u1',
      content: '敷金の争点を整理して',
      deliveryStatus: 'sending',
    });

    await harness.slice.commitActiveCase((c) =>
      resolveAiConsultantTurnInSession(
        c,
        'msg_u1',
        {
          ok: true,
          assistantMessage: {
            id: 'msg_a1',
            role: 'assistant',
            content: '退去立会日の記録を確認しましょう。',
            createdAtIso: DONE_NOW,
            deliveryStatus: 'sent',
          },
        },
        DONE_NOW,
      ),
    );

    const finalRefCase = harness.casesRef.current[0];
    const finalStateCase = harness.getStateCases()[0];
    const finalMessages =
      finalStateCase?.aiConsultantSessions?.find((s) => s.sessionId === pendingSessionId)
        ?.messages ?? [];

    expect(finalRefCase?.revision).toBe(3);
    expect(finalStateCase?.revision).toBe(3);
    expect(finalMessages).toHaveLength(2);
    expect(finalMessages[0]).toMatchObject({
      id: 'msg_u1',
      deliveryStatus: 'sent',
    });
    expect(finalMessages[1]).toMatchObject({
      id: 'msg_a1',
      role: 'assistant',
      content: '退去立会日の記録を確認しましょう。',
    });
  });

  it('[Falsification] SLICE-F01-ASYNC: 2段階目のAI応答が失敗しても、1段階目のユーザー発言が消失せず deliveryStatus=failed + deliveryError で残存する', async () => {
    const harness = mountSyncSliceHarness(makeCase());

    await harness.slice.commitActiveCase((c) =>
      appendPendingUserMessageToSession(c, 'msg_u_err', '失敗テスト質問', BASE_NOW),
    );
    await harness.slice.commitActiveCase((c) =>
      resolveAiConsultantTurnInSession(
        c,
        'msg_u_err',
        { ok: false, errorMessage: '接続タイムアウト' },
        DONE_NOW,
      ),
    );

    const finalStateCase = harness.getStateCases()[0];
    const activeId = finalStateCase?.activeAiConsultantSessionId ?? '';
    const msgs =
      finalStateCase?.aiConsultantSessions?.find((s) => s.sessionId === activeId)?.messages ?? [];
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({
      id: 'msg_u_err',
      content: '失敗テスト質問',
      deliveryStatus: 'failed',
      deliveryError: '接続タイムアウト',
    });
  });

  it('[Confirmation] SLICE-GLOBAL-ASYNC: 同一クロージャから commitGlobalData を2回連続実行しても1回目の変更が上書き消失しない', async () => {
    const harness = mountSyncSliceHarness(makeCase());

    await harness.slice.commitGlobalData((g) => ({
      ...g,
      activeAiProfileId: 'profile-1',
    }));
    await harness.slice.commitGlobalData((g) => ({
      ...g,
      largeBinaryOffloadThresholdBytes: 512_000,
    }));

    expect(harness.globalDataRef.current.revision).toBe(3);
    expect(harness.getStateGlobal().activeAiProfileId).toBe('profile-1');
    expect(harness.getStateGlobal().largeBinaryOffloadThresholdBytes).toBe(512_000);
  });
});
