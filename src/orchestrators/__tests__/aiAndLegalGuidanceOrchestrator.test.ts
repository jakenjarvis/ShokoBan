import { describe, expect, it, vi } from 'vitest';
import type { ByoAiClient, ByoAiProfile } from '../../adapters/ai/byoAiClient.contract';
import type { EgovLawApiClient } from '../../adapters/egov/egovLawApiClient.contract';
import type {
  EgovCacheEntryRecord,
  IndexedDbVaultStore,
  PublicLawCacheRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import type { ClockPort } from '../../domain/common/contracts';
import { markdownCanvasDiffEngine } from '../../domain/document/markdownCanvasDiffEngine';
import { disputeProcedureGuideEngine } from '../../domain/legal/disputeProcedureGuideEngine';
import { egovLawParser } from '../../domain/legal/egovLawParser';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import { relayUrlSecurityPolicy } from '../../domain/security/relayUrlSecurityPolicy';
import { createAiAndLegalGuidanceOrchestrator } from '../aiAndLegalGuidanceOrchestrator';
import type { AiAndLegalContextPort } from '../aiAndLegalGuidanceOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function createFixture(options?: {
  profile?: ByoAiProfile | null;
  approved?: boolean;
  online?: boolean;
  vaultUnlocked?: boolean;
  omitFetchLawRevisions?: boolean;
  omitSearchLawKeyword?: boolean;
  revisionsApiFail?: boolean;
}) {
  let online = options?.online ?? true;
  const lawCache = new Map<string, PublicLawCacheRecord>();
  const egovCache = new Map<string, EgovCacheEntryRecord>();

  const indexedDbStore: IndexedDbVaultStore = {
    putChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getChunk: vi.fn(async () => ({ ok: true as const, value: null })),
    listKeysByPrefix: vi.fn(async () => ({ ok: true as const, value: [] })),
    deleteChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: null })),
    deleteEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putPublicLawCache: vi.fn(async (record: PublicLawCacheRecord) => {
      lawCache.set(record.lawId, record);
      return { ok: true as const, value: undefined };
    }),
    getPublicLawCache: vi.fn(async (lawId: string) => ({
      ok: true as const,
      value: lawCache.get(lawId) ?? null,
    })),
    listPublicLawCache: vi.fn(async () => ({
      ok: true as const,
      value: [...lawCache.values()],
    })),
    deletePublicLawCache: vi.fn(async (lawId: string) => {
      lawCache.delete(lawId);
      return { ok: true as const, value: undefined };
    }),
    clearPublicLawCache: vi.fn(async () => {
      lawCache.clear();
      return { ok: true as const, value: undefined };
    }),
    putEgovCacheEntry: vi.fn(async (entry: EgovCacheEntryRecord) => {
      egovCache.set(entry.cacheKey, entry);
      return { ok: true as const, value: undefined };
    }),
    getEgovCacheEntry: vi.fn(async (cacheKey: string) => ({
      ok: true as const,
      value: egovCache.get(cacheKey) ?? null,
    })),
    listEgovCacheEntries: vi.fn(async () => ({
      ok: true as const,
      value: [...egovCache.values()],
    })),
    deleteEgovCacheEntry: vi.fn(async (cacheKey: string) => {
      egovCache.delete(cacheKey);
      return { ok: true as const, value: undefined };
    }),
    clearEgovCache: vi.fn(async () => {
      egovCache.clear();
      return { ok: true as const, value: undefined };
    }),
    estimateStorageQuota: vi.fn(async () => ({
      ok: true as const,
      value: { usageBytes: 0, quotaBytes: 100_000_000 },
    })),
    clearAllLocalData: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };

  const egovApiClient: EgovLawApiClient = {
    searchLaws: vi.fn(async (keyword: string) => ({
      ok: true as const,
      value: [
        {
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: `民法（検索:${keyword}）`,
          promulgationDateYmd: '1896-04-27',
        },
      ],
    })),
    ...(options?.omitSearchLawKeyword
      ? {}
      : {
          searchLawKeyword: vi.fn(async (keyword: string) => ({
            ok: true as const,
            value: [
              {
                lawId: '129AC0000000089',
                lawNum: '明治二十九年法律第八十九号',
                lawTitle: `民法（条文:${keyword}）`,
                promulgationDateYmd: '1896-04-27',
                snippets: [{ position: 0, text: `${keyword} に関する条文抜粋` }],
              },
            ],
          })),
        }),
    fetchLawDocument: vi.fn(async (lawId: string, fetchedAtIso: string) => ({
      ok: true as const,
      value: {
        lawId,
        lawNum: '明治二十九年法律第八十九号',
        lawTitle: '民法',
        articles: [
          {
            articleNum: '415',
            caption: '債務不履行による損害賠償',
            title: '第四百十五条',
            paragraphs: [
              {
                paragraphNum: 1,
                anchor: '415-1',
                text: '債務者がその債務の本旨に従った履行をしないときは、債権者は、これによって生じた損害の賠償を請求することができる。',
              },
            ],
          },
        ],
        officialAttribution: `出典：e-Gov法令検索（民法・明治二十九年法律第八十九号／取得日時：${fetchedAtIso}）`,
        revisionHistory: [
          {
            revisionId: 'rev-cached-2024',
            amendmentLawTitle: 'キャッシュ済改正',
            enforcementDateYmd: '2024-04-01',
          },
        ],
      },
    })),
    ...(options?.omitFetchLawRevisions
      ? {}
      : {
          fetchLawRevisions: vi.fn(async () =>
            options?.revisionsApiFail
              ? {
                  ok: false as const,
                  error: { code: 'EXTERNAL_IO_ERROR' as const, message: 'api unavailable' },
                }
              : {
                  ok: true as const,
                  value: [
                    {
                      revisionId: 'rev-live-2025',
                      amendmentLawTitle: '令和五年法律第五十三号',
                      enforcementDateYmd: '2025-04-01',
                    },
                  ],
                },
          ),
        }),
  } as EgovLawApiClient;

  const byoAiClient: ByoAiClient = {
    complete: vi.fn(async (req) => ({
      ok: true as const,
      value: {
        text: `提案修正: ${req.maskedUserPrompt}`,
      },
    })),
  };

  const uiFeedback: WorkspaceUiFeedbackOrchestrator = {
    getState: vi.fn(() => ({
      displayMode: 'real-name' as const,
      fontSize: 'medium-16' as const,
      rootFontPx: 16 as const,
      theme: 'system' as const,
      activeTasks: [],
      pendingConfirmDialog: null,
      safeDocumentTitle: '証拠番',
      temporarilyRevealedEvidenceIds: [],
      quickActionSheetOpen: false,
      pendingQuickAction: null,
    })),
    setNameDisplayMode: vi.fn(),
    evaluateThumbnailShield: vi.fn(() => ({
      mustBlur: false,
      reason: null,
    })),
    revealThumbnailTemporarily: vi.fn(),
    setFontSize: vi.fn(() => ({ ok: true as const, value: undefined })),
    setTheme: vi.fn(),
    beginTask: vi.fn(),
    updateTaskProgress: vi.fn(),
    finishTask: vi.fn(),
    runTrackedTask: vi.fn(async (_rawLabel, executor) => executor(() => undefined)),
    dismissFinishedTasks: vi.fn(),
    requestConfirmation: vi.fn(),
    dismissConfirmation: vi.fn(),
    listQuickActions: vi.fn(() => []),
    openQuickActionSheet: vi.fn(),
    closeQuickActionSheet: vi.fn(),
    triggerQuickAction: vi.fn(),
    consumePendingQuickAction: vi.fn(() => null),
  };

  const defaultProfile: ByoAiProfile | null =
    options?.profile === undefined
      ? {
          profileId: 'prof-cloud-1',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: 'sk-test-secret',
        }
      : options.profile;

  const context: AiAndLegalContextPort = {
    isVaultUnlocked: () => options?.vaultUnlocked ?? true,
    getCaseSnapshot: (caseId: string) =>
      caseId === 'case-1'
        ? {
            caseId: 'case-1',
            disputeType: 'unpaid-invoice',
            existingEvidenceCategories: ['contract'],
            existingEntityIds: new Set(['E-001', 'DOC-001']),
            pseudonymRules: [
              {
                id: 'r-1',
                scope: 'case',
                sourceText: '山田太郎',
                replacementText: '甲氏',
                category: 'person',
              },
            ],
            documentsById: {
              'DOC-001': '山田太郎は [[E-001]] に基づき報酬を請求する。',
            },
          }
        : null,
    getAiProfile: (profileId?: string) =>
      defaultProfile && (!profileId || profileId === defaultProfile.profileId)
        ? defaultProfile
        : null,
    isExternalAiSendApproved: () => options?.approved ?? true,
    isOnline: () => online,
  };

  const clock: ClockPort = {
    nowEpochMs: () => 1_700_000_000_000,
    nowIso: () => '2026-04-01T12:00:00.000Z',
  };

  const orchestrator = createAiAndLegalGuidanceOrchestrator({
    canvasDiffEngine: markdownCanvasDiffEngine,
    pseudonymEngine: pseudonymMappingEngine,
    egovLawParser,
    disputeGuide: disputeProcedureGuideEngine,
    relaySecurity: relayUrlSecurityPolicy,
    indexedDbStore,
    egovApiClient,
    byoAiClient,
    uiFeedback,
    context,
    clock,
  });

  return {
    orchestrator,
    egovApiClient,
    byoAiClient,
    indexedDbStore,
    uiFeedback,
    setOnline: (v: boolean) => {
      online = v;
    },
  };
}

describe('O-04 AiAndLegalGuidanceOrchestrator (Phase 4 Red)', () => {
  it('O04-C01: evaluates offline dispute checklist with disclaimer and zero network calls', () => {
    const { orchestrator, egovApiClient, byoAiClient } = createFixture({ online: false });
    const res = orchestrator.evaluateOfflineDisputeChecklist('case-1');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.items.length).toBeGreaterThan(0);
    expect(res.value.disclaimer.length).toBeGreaterThan(0);
    expect(egovApiClient.searchLaws).toHaveBeenCalledTimes(0);
    expect(byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('O04-C02: caches e-Gov law document into B-02 online and serves from offline cache when offline', async () => {
    const { orchestrator, egovApiClient, indexedDbStore, setOnline } = createFixture({
      online: true,
    });

    const searchRes = await orchestrator.searchEgovLaws('債務不履行');
    expect(searchRes.ok).toBe(true);
    if (searchRes.ok) {
      expect(searchRes.value.fromOfflineCache).toBe(false);
      expect(searchRes.value.hits.length).toBe(1);
    }

    const firstFetch = await orchestrator.fetchEgovLawDocument('129AC0000000089');
    expect(firstFetch.ok).toBe(true);
    if (firstFetch.ok) {
      expect(firstFetch.value.fromOfflineCache).toBe(false);
      expect(firstFetch.value.document.lawTitle).toBe('民法');
    }
    expect(indexedDbStore.putPublicLawCache).toHaveBeenCalledTimes(1);

    setOnline(false);
    const cachedFetch = await orchestrator.fetchEgovLawDocument('129AC0000000089');
    expect(cachedFetch.ok).toBe(true);
    if (cachedFetch.ok) {
      expect(cachedFetch.value.fromOfflineCache).toBe(true);
      expect(cachedFetch.value.document.lawId).toBe('129AC0000000089');
    }
    expect(egovApiClient.fetchLawDocument).toHaveBeenCalledTimes(1);
  });

  it('O04-C03: tokenizes real names before B-08, restores response, supports fallback, and validates Canvas citations', async () => {
    const { orchestrator, byoAiClient } = createFixture();

    const completed = await orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'fact-vs-speculation',
      sourceText: '山田太郎は契約不履行を主張している。',
      profileId: 'prof-cloud-1',
    });
    expect(completed.ok).toBe(true);
    if (completed.ok) {
      expect(completed.value.kind).toBe('completed');
      if (completed.value.kind === 'completed') {
        expect(completed.value.restoredText).toContain('山田太郎');
      }
    }
    const sentRequest = vi.mocked(byoAiClient.complete).mock.calls[0]?.[0];
    expect(sentRequest?.maskedUserPrompt).not.toContain('山田太郎');

    const diffRes = await orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '客観的に整理してください',
      profileId: 'prof-cloud-1',
    });
    expect(diffRes.ok).toBe(true);
    if (diffRes.ok) {
      expect(diffRes.value.citationValidation.unresolvedRawRefs).toHaveLength(0);
    }

    const fallbackFixture = createFixture({ profile: null });
    const fallbackRes = await fallbackFixture.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'missing-evidence',
      sourceText: '山田太郎の未払報酬について',
    });
    expect(fallbackRes.ok).toBe(true);
    if (fallbackRes.ok) {
      expect(fallbackRes.value.kind).toBe('masked-prompt-fallback');
      if (fallbackRes.value.kind === 'masked-prompt-fallback') {
        expect(fallbackRes.value.maskedPromptForCopy).not.toContain('山田太郎');
      }
    }
    expect(fallbackFixture.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('O04-F01: blocks SSRF private cloud endpoints and unapproved external AI sends without calling B-08', async () => {
    const ssrfFixture = createFixture({
      profile: {
        profileId: 'prof-ssrf',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://169.254.169.254/latest/meta-data',
        model: 'gpt-4o',
        apiKey: 'sk-test',
      },
    });
    const ssrfRes = await ssrfFixture.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'objective-rewrite',
      sourceText: 'テスト',
      profileId: 'prof-ssrf',
    });
    expect(ssrfRes.ok).toBe(false);
    if (!ssrfRes.ok) {
      expect(ssrfRes.error.code).toBe('SSRF_BLOCKED');
    }
    expect(ssrfFixture.byoAiClient.complete).toHaveBeenCalledTimes(0);

    const unapprovedFixture = createFixture({ approved: false });
    const deniedRes = await unapprovedFixture.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'objective-rewrite',
      sourceText: 'テスト',
      profileId: 'prof-cloud-1',
    });
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) {
      expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    }
    expect(unapprovedFixture.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('O04-F02: aborts without calling B-08.complete if D-19 tokenizeForAiRoundTrip fails', async () => {
    const { orchestrator, byoAiClient } = createFixture();
    const tokenizeSpy = vi
      .spyOn(pseudonymMappingEngine, 'tokenizeForAiRoundTrip')
      .mockReturnValueOnce({
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: 'tokenization failed' },
      });

    const res = await orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'risk-and-contradiction',
      sourceText: '山田太郎の機密メモ',
      profileId: 'prof-cloud-1',
    });

    expect(res.ok).toBe(false);
    expect(byoAiClient.complete).toHaveBeenCalledTimes(0);
    tokenizeSpy.mockRestore();
  });

  it('[Confirmation] O04-C04: proposeCanvasDiffWithAi は承認済外部クラウドAIの仮名化往復・ローカルLLM直行の双方で引用検証し O-05 進捗バーへ開始/完了を報告する', async () => {
    // Arrange 1: approved external cloud AI
    const cloudFixture = createFixture({ approved: true });

    // Act 1
    const cloudRes = await cloudFixture.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '事実と意見を整理してください',
      profileId: 'prof-cloud-1',
    });

    // Assert 1
    expect(cloudRes.ok).toBe(true);
    const sentPrompt = vi.mocked(cloudFixture.byoAiClient.complete).mock.calls[0]?.[0]
      ?.maskedUserPrompt;
    expect(sentPrompt).not.toContain('山田太郎');
    expect(cloudFixture.uiFeedback.beginTask).toHaveBeenCalledTimes(1);
    expect(cloudFixture.uiFeedback.finishTask).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: true }),
    );

    // Arrange 2: local LLM with approved=false (no external transmission)
    const localFixture = createFixture({
      approved: false,
      profile: {
        profileId: 'prof-local-1',
        transport: 'browser-direct-local',
        provider: 'ollama-local',
        endpointUrl: 'http://127.0.0.1:11434/v1/chat/completions',
        model: 'llama3.1:8b',
      },
    });

    // Act 2
    const localRes = await localFixture.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '表現を客観化してください',
      profileId: 'prof-local-1',
    });

    // Assert 2
    expect(localRes.ok).toBe(true);
    expect(localFixture.uiFeedback.beginTask).toHaveBeenCalledTimes(1);
    expect(localFixture.uiFeedback.finishTask).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: true }),
    );
  });

  it('[Falsification #9/#11] O04-F03: proposeCanvasDiffWithAi は未承認外部クラウドAIを AUTHORIZATION_DENIED、SSRF宛先を SSRF_BLOCKED で遮断し B-08 を1回も呼ばない', async () => {
    // Arrange 1: unapproved cloud AI
    const unapprovedFixture = createFixture({ approved: false });

    // Act 1
    const deniedRes = await unapprovedFixture.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '推敲してください',
      profileId: 'prof-cloud-1',
    });

    // Assert 1
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(unapprovedFixture.byoAiClient.complete).toHaveBeenCalledTimes(0);

    // Arrange 2: SSRF private IP endpoint
    const ssrfFixture = createFixture({
      approved: true,
      profile: {
        profileId: 'prof-ssrf',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://169.254.169.254/latest/meta-data',
        model: 'gpt-4o',
        apiKey: 'sk-test',
      },
    });

    // Act 2
    const ssrfRes = await ssrfFixture.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '推敲してください',
      profileId: 'prof-ssrf',
    });

    // Assert 2
    expect(ssrfRes.ok).toBe(false);
    if (!ssrfRes.ok) expect(ssrfRes.error.code).toBe('SSRF_BLOCKED');
    expect(ssrfFixture.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] Wave5 O04-C05 (v1.6同期): listCanonicalAiInsightModes は仕様9大モード①〜⑨を順序1..9で漏れなく返し全件に弁護士法72条非弁制約を含む', () => {
    // Arrange
    const { orchestrator } = createFixture();

    // Act
    const modes = orchestrator.listCanonicalAiInsightModes();

    // Assert
    expect(modes).toHaveLength(9);
    expect(modes.map((m) => m.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(modes.map((m) => m.mode)).toEqual([
      'timeline-contradiction',
      'missing-evidence',
      'contract-clause-risk',
      'uncollected-and-limitation-risk',
      'opponent-complaint-issues',
      'audio-transcript-draft',
      'lawyer-consultation-questions',
      'fact-vs-speculation',
      'objective-rewrite',
    ]);
    expect(modes.every((m) => m.systemPromptDirective.includes('弁護士法72条'))).toBe(true);
  });

  it('[Confirmation] Wave5 O04-C06: runByoAiAnalysis は7大モードの systemPromptDirective をライブAI送信とフォールバック双方へ組み込む', async () => {
    // Arrange
    const liveFx = createFixture({ approved: true });
    const fallbackFx = createFixture({ profile: null });
    const descriptor = liveFx.orchestrator
      .listCanonicalAiInsightModes()
      .find((m) => m.mode === 'opponent-complaint-issues');
    expect(descriptor).toBeDefined();

    // Act
    const liveRes = await liveFx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'opponent-complaint-issues',
      sourceText: '相手方山田太郎の訴状案',
      profileId: 'prof-cloud-1',
    });
    const fallbackRes = await fallbackFx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'opponent-complaint-issues',
      sourceText: '相手方山田太郎の訴状案',
    });

    // Assert
    expect(liveRes.ok && fallbackRes.ok).toBe(true);
    const liveReq = vi.mocked(liveFx.byoAiClient.complete).mock.calls[0]?.[0];
    expect(liveReq?.systemInstruction).toContain(descriptor!.systemPromptDirective);
    expect(liveReq?.maskedUserPrompt).not.toContain('山田太郎');
    if (fallbackRes.ok && fallbackRes.value.kind === 'masked-prompt-fallback') {
      expect(fallbackRes.value.maskedPromptForCopy).toContain(descriptor!.systemPromptDirective);
      expect(fallbackRes.value.maskedPromptForCopy).not.toContain('山田太郎');
    }
  });

  it('[Confirmation] Wave5 O04-C07: fetchEgovLawRevisions はオンライン取得・オフラインキャッシュ・オンライン障害時キャッシュフォールバックを決定論的に処理する', async () => {
    // Arrange
    const fx = createFixture({ online: true });
    await fx.orchestrator.fetchEgovLawDocument('129AC0000000089');

    // Act 1: online
    const onlineRes = await fx.orchestrator.fetchEgovLawRevisions('129AC0000000089');

    // Act 2: offline cache
    fx.setOnline(false);
    const offlineRes = await fx.orchestrator.fetchEgovLawRevisions('129AC0000000089');

    // Act 3: online API failure with warm cache fallback
    const failFx = createFixture({ online: true, revisionsApiFail: true });
    await failFx.orchestrator.fetchEgovLawDocument('129AC0000000089');
    const fallbackRes = await failFx.orchestrator.fetchEgovLawRevisions('129AC0000000089');

    // Assert
    expect(onlineRes.ok && offlineRes.ok && fallbackRes.ok).toBe(true);
    if (onlineRes.ok && offlineRes.ok && fallbackRes.ok) {
      expect(onlineRes.value.fromOfflineCache).toBe(false);
      expect(onlineRes.value.revisions[0]?.revisionId).toBe('rev-live-2025');

      // v1.9 REQ-147: Act 1 でオンライン取得した rev-live-2025 がグローバル e-Gov キャッシュに保存されるため、オフライン時はそれを返す
      expect(offlineRes.value.fromOfflineCache).toBe(true);
      expect(offlineRes.value.revisions[0]?.revisionId).toBe('rev-live-2025');

      expect(fallbackRes.value.fromOfflineCache).toBe(true);
      expect(fallbackRes.value.revisions[0]?.revisionId).toBe('rev-cached-2024');
    }
  });

  it('[Confirmation] Wave5 O04-C08: proposeCanvasDiffWithAi は対話履歴・指示・本文を一括仮名化し visualDiffLines と不変 updatedConversationHistory を返す', async () => {
    // Arrange
    const { orchestrator, byoAiClient } = createFixture({ approved: true });
    const history = [
      {
        role: 'user' as const,
        content: '前回の山田太郎に関する事実整理を続けてください',
        createdAtIso: '2026-04-01T11:00:00.000Z',
      },
      {
        role: 'assistant' as const,
        content: '山田太郎の主張を時系列順に整理しました',
        createdAtIso: '2026-04-01T11:01:00.000Z',
      },
    ];
    const snapshotHistory = JSON.stringify(history);

    // Act
    const res = await orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '山田太郎への催告表現を客観化してください',
      profileId: 'prof-cloud-1',
      conversationHistory: history,
    });

    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const sentPrompt = vi.mocked(byoAiClient.complete).mock.calls[0]?.[0]?.maskedUserPrompt ?? '';
    expect(sentPrompt).not.toContain('山田太郎');
    expect(res.value.visualDiffLines.length).toBeGreaterThan(0);
    expect(JSON.stringify(history)).toBe(snapshotHistory);
    expect(res.value.updatedConversationHistory).toHaveLength(4);
    expect(res.value.updatedConversationHistory[2]?.role).toBe('user');
    expect(res.value.updatedConversationHistory[2]?.content).toBe(
      '山田太郎への催告表現を客観化してください',
    );
    expect(res.value.updatedConversationHistory[3]?.role).toBe('assistant');
  });

  it('[Falsification #1/#8] Wave5 O04-F04: fetchEgovLawRevisions は空白ID(INVALID_INPUT)・オフライン不在(NOT_FOUND)・ポート未実装かつキャッシュ不在(INVARIANT_VIOLATION)を返す', async () => {
    // Arrange
    const offlineFx = createFixture({ online: false });
    const noPortFx = createFixture({ online: true, omitFetchLawRevisions: true });

    // Act
    const blankRes = await offlineFx.orchestrator.fetchEgovLawRevisions('   ');
    const offlineMiss = await offlineFx.orchestrator.fetchEgovLawRevisions('129AC0000000089');
    const noPortMiss = await noPortFx.orchestrator.fetchEgovLawRevisions('129AC0000000089');

    // Assert
    expect(blankRes.ok).toBe(false);
    if (!blankRes.ok) expect(blankRes.error.code).toBe('INVALID_INPUT');
    expect(offlineMiss.ok).toBe(false);
    if (!offlineMiss.ok) expect(offlineMiss.error.code).toBe('NOT_FOUND');
    expect(noPortMiss.ok).toBe(false);
    if (!noPortMiss.ok) expect(noPortMiss.error.code).toBe('INVARIANT_VIOLATION');
  });

  it('[Falsification #1/#3] Wave5 O04-F05: runByoAiAnalysis / proposeCanvasDiffWithAi は空入力・未知taskKind・不正conversationHistoryを B-08 呼出0回で INVALID_INPUT 拒否する', async () => {
    // Arrange
    const fx = createFixture({ approved: true });

    // Act
    const blankSource = await fx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'timeline-contradiction',
      sourceText: '   ',
      profileId: 'prof-cloud-1',
    });
    const unknownTask = await fx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'unsupported-task' as unknown as 'timeline-contradiction',
      sourceText: '本文',
      profileId: 'prof-cloud-1',
    });
    const blankInst = await fx.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '   ',
      profileId: 'prof-cloud-1',
    });
    const badHistory = await fx.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '修正案を出してください',
      profileId: 'prof-cloud-1',
      conversationHistory: [
        { role: 'user', content: '   ', createdAtIso: '2026-04-01T11:00:00.000Z' },
      ],
    });

    // Assert
    for (const failure of [blankSource, unknownTask, blankInst, badHistory]) {
      expect(failure.ok).toBe(false);
      if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
    }
    expect(fx.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #7/#11] Wave5 O04-F06: proposeCanvasDiffWithAi は対話履歴内の電話番号を残存PII警告として検知し、未承認外部AI送信を遮断する', async () => {
    // Arrange
    const approvedFx = createFixture({ approved: true });
    const deniedFx = createFixture({ approved: false });
    const historyWithPhone = [
      {
        role: 'user' as const,
        content: '山田太郎の携帯 090-1234-5678 について言及しないでください',
        createdAtIso: '2026-04-01T11:00:00.000Z',
      },
    ];

    // Act
    const approvedRes = await approvedFx.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '客観的に整理してください',
      profileId: 'prof-cloud-1',
      conversationHistory: historyWithPhone,
    });
    const deniedRes = await deniedFx.orchestrator.proposeCanvasDiffWithAi({
      caseId: 'case-1',
      documentId: 'DOC-001',
      instruction: '客観的に整理してください',
      profileId: 'prof-cloud-1',
      conversationHistory: historyWithPhone,
    });

    // Assert
    expect(approvedRes.ok).toBe(true);
    if (approvedRes.ok) {
      expect(approvedRes.value.residualPiiWarnings.some((w) => w.kind === 'phone')).toBe(true);
    }
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(deniedFx.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] Wave6 O04-C09: runByoAiOcr は 3種 ByoAiOcrSource (text-only / image-only / image-and-text) を往復仮名化・画像委譲・O-05進捗報告付で実行する', async () => {
    // Arrange
    const cloudFx = createFixture({ approved: true });
    const localFx = createFixture({
      approved: false,
      profile: {
        profileId: 'prof-local-vl',
        transport: 'browser-direct-local',
        provider: 'ollama-local',
        endpointUrl: 'http://localhost:11434/api/chat',
        model: 'qwen2.5vl:7b',
      },
    });
    const imgInput = {
      mimeType: 'image/png' as const,
      base64Data: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'),
    };

    // Act
    const textOnly = await cloudFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      profileId: 'prof-cloud-1',
      source: { sourceKind: 'text-only', localDraftText: '山田太郎の領収書 50,000円' },
    });
    const imageOnly = await localFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      profileId: 'prof-local-vl',
      source: {
        sourceKind: 'image-only',
        inlineImage: imgInput,
        imageRedactionState: 'redacted-burn-in',
      },
    });
    const imageAndText = await cloudFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      profileId: 'prof-cloud-1',
      source: {
        sourceKind: 'image-and-text',
        localDraftText: '山田太郎の署名欄',
        inlineImage: imgInput,
        imageRedactionState: 'redacted-burn-in',
      },
    });

    // Assert
    expect(textOnly.ok && imageOnly.ok && imageAndText.ok).toBe(true);
    if (textOnly.ok) {
      expect(textOnly.value.kind).toBe('completed');
      if (textOnly.value.kind === 'completed') {
        expect(textOnly.value.restoredText).toContain('山田太郎');
      }
    }
    const cloudCall1 = vi.mocked(cloudFx.byoAiClient.complete).mock.calls[0]?.[0];
    expect(cloudCall1?.maskedUserPrompt).not.toContain('山田太郎');
    const cloudCall2 = vi.mocked(cloudFx.byoAiClient.complete).mock.calls[1]?.[0];
    expect(cloudCall2?.inlineImage).toEqual(imgInput);
    expect(cloudCall2?.maskedUserPrompt).not.toContain('山田太郎');
    const localCall = vi.mocked(localFx.byoAiClient.complete).mock.calls[0]?.[0];
    expect(localCall?.inlineImage).toEqual(imgInput);
    expect(cloudFx.uiFeedback.beginTask).toHaveBeenCalled();
    expect(cloudFx.uiFeedback.finishTask).toHaveBeenCalled();
  });

  it('[Confirmation] Wave6 O04-C10: runByoAiOcr は unredacted-original 時に独立した imagePrivacyWarnings を返し、redacted-burn-in / text-only では空配列を返す', async () => {
    // Arrange
    const fx = createFixture({ approved: true });
    const imgInput = {
      mimeType: 'image/png' as const,
      base64Data: Buffer.from([1, 2, 3, 4]).toString('base64'),
    };

    // Act
    const unredacted = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: {
        sourceKind: 'image-only',
        inlineImage: imgInput,
        imageRedactionState: 'unredacted-original',
      },
    });
    const redacted = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: {
        sourceKind: 'image-only',
        inlineImage: imgInput,
        imageRedactionState: 'redacted-burn-in',
      },
    });
    const textOnly = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '領収書' },
    });

    // Assert
    expect(unredacted.ok && redacted.ok && textOnly.ok).toBe(true);
    if (unredacted.ok && redacted.ok && textOnly.ok) {
      expect(unredacted.value.imagePrivacyWarnings.length).toBeGreaterThan(0);
      expect(redacted.value.imagePrivacyWarnings).toEqual([]);
      expect(textOnly.value.imagePrivacyWarnings).toEqual([]);
    }
  });

  it('[Confirmation] Wave6 O04-C11: runByoAiOcr は profileId 省略かつ既定プロファイル未登録時に masked-prompt-fallback を返す', async () => {
    // Arrange
    const fx = createFixture({ profile: null });

    // Act
    const res = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: {
        sourceKind: 'image-and-text',
        localDraftText: '山田太郎の請求書 100,000円',
        inlineImage: {
          mimeType: 'image/png',
          base64Data: Buffer.from([1, 2, 3, 4]).toString('base64'),
        },
        imageRedactionState: 'unredacted-original',
      },
    });

    // Assert
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.kind).toBe('masked-prompt-fallback');
      if (res.value.kind === 'masked-prompt-fallback') {
        expect(res.value.maskedPromptForCopy).not.toContain('山田太郎');
      }
      expect(res.value.imagePrivacyWarnings.length).toBeGreaterThan(0);
    }
    expect(fx.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #1/#3/#9] Wave6 O04-F07: runByoAiOcr は金庫ロック中・不正入力・未存在事案・明示profileId不在を B-08 呼出0回で拒否する', async () => {
    // Arrange
    const lockedFx = createFixture({ vaultUnlocked: false });
    const fx = createFixture({ approved: true });

    // Act
    const lockedRes = await lockedFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });
    const emptyCase = await fx.orchestrator.runByoAiOcr({
      caseId: '   ',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });
    const emptyEvidence = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: '',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });
    const emptyDraft = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '   ' },
    });
    const missingCase = await fx.orchestrator.runByoAiOcr({
      caseId: 'missing-case',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });
    const missingProfile = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      profileId: 'non-existent-profile',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });

    // Assert
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    for (const bad of [emptyCase, emptyEvidence, emptyDraft]) {
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
    }
    for (const nf of [missingCase, missingProfile]) {
      expect(nf.ok).toBe(false);
      if (!nf.ok) expect(nf.error.code).toBe('NOT_FOUND');
    }
    expect(fx.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #9/#11] Wave6 O04-F08: runByoAiOcr は外部クラウド未承認を AUTHORIZATION_DENIED、SSRF宛先を SSRF_BLOCKED で遮断する', async () => {
    // Arrange
    const deniedFx = createFixture({ approved: false });
    const ssrfFx = createFixture({
      approved: true,
      profile: {
        profileId: 'prof-ssrf',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://169.254.169.254/latest/meta-data',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
      },
    });

    // Act
    const deniedRes = await deniedFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });
    const ssrfRes = await ssrfFx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: { sourceKind: 'text-only', localDraftText: '下書き' },
    });

    // Assert
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(ssrfRes.ok).toBe(false);
    if (!ssrfRes.ok) expect(ssrfRes.error.code).toBe('SSRF_BLOCKED');
    expect(deniedFx.byoAiClient.complete).toHaveBeenCalledTimes(0);
    expect(ssrfFx.byoAiClient.complete).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #6/#8] Wave6 O04-F09: runByoAiOcr で B-08.complete がエラーを返した場合、O-05 失敗通知を行い元エラーを伝播する', async () => {
    // Arrange
    const fx = createFixture({ approved: true });
    vi.mocked(fx.byoAiClient.complete).mockResolvedValueOnce({
      ok: false,
      error: { code: 'SIZE_LIMIT_EXCEEDED', message: 'inline image > 2.5 MiB' },
    });

    // Act
    const res = await fx.orchestrator.runByoAiOcr({
      caseId: 'case-1',
      evidenceId: 'E-001',
      source: {
        sourceKind: 'image-only',
        inlineImage: { mimeType: 'image/png', base64Data: 'AAAA' },
        imageRedactionState: 'redacted-burn-in',
      },
    });

    // Assert
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    expect(fx.uiFeedback.finishTask).toHaveBeenCalledWith(expect.any(String), {
      ok: false,
      rawErrorMessage: expect.any(String),
    });
  });

  it('[Confirmation] [v1.2] O04-C08: searchEgovLawKeyword はオンライン時に O-05 進捗付きで B-07.searchLawKeyword を呼び出す', async () => {
    const fx = createFixture({ online: true });
    fx.egovApiClient.searchLawKeyword = vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          promulgationDateYmd: '1896-04-27',
          repealStatus: 'None',
          snippets: [{ position: 622, text: '敷金を返還する' }],
        },
      ],
    }));

    const res = await fx.orchestrator.searchEgovLawKeyword('敷金', { limit: 5 });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.fromOfflineCache).toBe(false);
      expect(res.value.hits[0]?.lawId).toBe('129AC0000000089');
    }
    expect(fx.uiFeedback.beginTask).toHaveBeenCalled();
    expect(fx.uiFeedback.finishTask).toHaveBeenCalled();
  });

  it('[Confirmation] [v1.2] O04-C09: testByoAiProfileConnection は進捗付きで B-08.testConnection を呼び出し apiKey を露出しない', async () => {
    const secretKey = 'sk-o04-conn-secret';
    const fx = createFixture();
    fx.byoAiClient.testConnection = vi.fn(async () => ({
      ok: true as const,
      value: {
        overallStatus: 'ok' as const,
        normalizedBaseUrl: 'https://api.openai.com/v1',
        stages: {
          urlNormalization: { ok: true, detail: 'ok' },
          modelsProbe: { ok: true, detail: 'ok' },
          chatCompletionProbe: { ok: true, detail: 'ok' },
          toolsProbe: { ok: true, detail: 'ok' },
        },
        availableModels: ['gpt-4o-mini'],
        configuredModelFound: true,
        latencyMs: 120,
        toolsSupport: 'native-supported' as const,
      },
    }));

    const res = await fx.orchestrator.testByoAiProfileConnection({
      profile: {
        profileId: 'p1',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: secretKey,
      },
      probeTools: true,
    });

    expect(res.ok).toBe(true);
    if (res.ok) expect(JSON.stringify(res.value)).not.toContain(secretKey);
    const beginCalls = JSON.stringify(vi.mocked(fx.uiFeedback.beginTask).mock.calls);
    expect(beginCalls).not.toContain(secretKey);
  });

  it('[Confirmation] [v1.2] O04-C10: runAiConsultantTurn はマルチターンツール連鎖・e-Gov検証ID記録・書込提案収集・仮名復元を行う', async () => {
    const fx = createFixture({ approved: true });
    fx.egovApiClient.searchLawKeyword = vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          promulgationDateYmd: '1896-04-27',
          repealStatus: 'None',
          snippets: [{ position: 622, text: '敷金' }],
        },
      ],
    }));

    let round = 0;
    let echoedToken = '[[PII_TOKEN_001]]';
    const sentMessagesSnapshots: string[] = [];
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      const serialized = JSON.stringify(req.messages);
      sentMessagesSnapshots.push(serialized);
      const tokenMatch = /\[\[PII_TOKEN_\d+\]\]/.exec(serialized);
      if (tokenMatch) echoedToken = tokenMatch[0];
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 'c1', name: 'case_get_summary', rawArgumentsJson: '{}' },
              {
                id: 'c2',
                name: 'egov_search_law_keyword',
                rawArgumentsJson: JSON.stringify({ keyword: '敷金', limit: 3 }),
              },
              {
                id: 'c3',
                name: 'egov_get_law_articles',
                rawArgumentsJson: JSON.stringify({
                  lawId: '129AC0000000089',
                  articleNums: ['415'],
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      if (round === 2) {
        return {
          ok: true as const,
          value: {
            text: '確認結果を基にノード追加を提案します。',
            toolCalls: [
              {
                id: 'c4',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'fact',
                  title: `${echoedToken}との退去立会`,
                }),
              },
              {
                id: 'c5',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'law',
                  title: '民法415条',
                  lawId: '129AC0000000089',
                  lawNum: '明治二十九年法律第八十九号',
                  lawTitle: '民法',
                  lawOfficialAttribution: '出典：e-Gov法令検索（デジタル庁）',
                  lawArticleNum: '415',
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: `${echoedToken}への整理案と民法415条の出典を提案しました。`,
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const inputHistory = [
      { role: 'user' as const, content: '初回相談です', createdAtIso: '2026-04-01T10:00:00.000Z' },
    ];
    const historyBefore = JSON.stringify(inputHistory);

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の敷金トラブルを整理して',
      conversationHistory: inputHistory,
      profileId: 'prof-cloud-1',
      presetId: 'initial-hearing',
      caseReadSnapshot: {
        caseTitle: '敷金返還',
        disputeTypeLabel: '敷金返還',
        summaryJson: { owner: '山田太郎' },
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(sentMessagesSnapshots[0]).not.toContain('山田太郎');
    expect(res.value.pseudonymized).toBe(true);
    expect(res.value.egovVerifiedLawIds).toEqual(['129AC0000000089']);
    expect(res.value.pendingProposals).toHaveLength(2);
    expect(res.value.pendingProposals[0]?.payload.kind).toBe('create-node');
    expect(res.value.pendingProposals[1]?.payload.kind).toBe('create-law-node');
    expect(res.value.assistantText).toContain('山田太郎');
    expect(res.value.updatedHistory).toHaveLength(3);
    expect(JSON.stringify(inputHistory)).toBe(historyBefore);
    expect(fx.uiFeedback.finishTask).toHaveBeenCalled();
  });

  it('[Confirmation] [v1.2] O04-C11: runAiConsultantTurn は JSON フォールバックとローカル任意仮名化OFFを正確に扱う', async () => {
    const localFx = createFixture({
      approved: false,
      profile: {
        profileId: 'local-1',
        transport: 'browser-direct-local',
        provider: 'openai-compatible',
        endpointUrl: 'http://localhost:1234/v1',
        model: 'local',
      },
    });
    let sentRaw = '';
    let round = 0;
    localFx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      sentRaw = JSON.stringify(req.messages);
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '```json\n{"tool_calls":[{"name":"case_get_summary","arguments":{}}]}\n```',
            toolCalls: [],
            nativeToolsSupported: false,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: 'ローカル応答完了', toolCalls: [], nativeToolsSupported: false },
      };
    });

    const res = await localFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の件を相談',
      profileId: 'local-1',
      pseudonymizeBeforeSend: false,
      caseReadSnapshot: {
        caseTitle: '山田太郎案件',
        disputeTypeLabel: '敷金',
        summaryJson: { count: 1 },
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.usedFallbackProtocol).toBe(true);
    expect(res.value.pseudonymized).toBe(false);
    expect(sentRaw).toContain('山田太郎');
  });

  it('[Falsification #1/#8/#9] [v1.2] O04-F08: searchEgovLawKeyword / testByoAiProfileConnection の境界エラーを検証する', async () => {
    const offlineFx = createFixture({ online: false });
    const lockedFx = createFixture({ vaultUnlocked: false });
    const noPortFx = createFixture({ online: true, omitSearchLawKeyword: true });

    const blankKw = await offlineFx.orchestrator.searchEgovLawKeyword('   ');
    const offlineRes = await offlineFx.orchestrator.searchEgovLawKeyword('敷金');
    const noEgovPort = await noPortFx.orchestrator.searchEgovLawKeyword('敷金');
    const lockedConn = await lockedFx.orchestrator.testByoAiProfileConnection({
      profile: {
        profileId: 'p1',
        transport: 'browser-direct-local',
        provider: 'openai-compatible',
        endpointUrl: 'http://localhost:1234/v1',
        model: 'm',
      },
    });
    const noAiPort = await noPortFx.orchestrator.testByoAiProfileConnection({
      profile: {
        profileId: 'p1',
        transport: 'browser-direct-local',
        provider: 'openai-compatible',
        endpointUrl: 'http://localhost:1234/v1',
        model: 'm',
      },
    });

    expect(blankKw && !blankKw.ok && blankKw.error.code).toBe('INVALID_INPUT');
    expect(offlineRes && !offlineRes.ok && offlineRes.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(noEgovPort && !noEgovPort.ok && noEgovPort.error.code).toBe('INVARIANT_VIOLATION');
    expect(lockedConn && !lockedConn.ok && lockedConn.error.code).toBe('AUTHORIZATION_DENIED');
    expect(noAiPort && !noAiPort.ok && noAiPort.error.code).toBe('INVARIANT_VIOLATION');
  });

  it('[Falsification #9/#11] [v1.2] O04-F09: runAiConsultantTurn はロック/未承認遮断・クラウド強制仮名化・原本E-拒否・4ラウンド打切りを保証する', async () => {
    const lockedFx = createFixture({ vaultUnlocked: false });
    const deniedFx = createFixture({ approved: false });
    deniedFx.byoAiClient.completeChat = vi.fn();

    const lockedRes = await lockedFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '相談',
      profileId: 'prof-cloud-1',
    });
    const deniedRes = await deniedFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '相談',
      profileId: 'prof-cloud-1',
    });
    expect(lockedRes && !lockedRes.ok && lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(deniedRes && !deniedRes.ok && deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(deniedFx.byoAiClient.completeChat).toHaveBeenCalledTimes(0);

    // クラウド時は pseudonymizeBeforeSend: false でも強制仮名化 + E- 拒否 + 4ラウンド上限
    const cloudFx = createFixture({ approved: true });
    let capturedPrompt = '';
    let rounds = 0;
    cloudFx.byoAiClient.completeChat = vi.fn(async (req) => {
      rounds += 1;
      capturedPrompt += JSON.stringify(req.messages);
      if (rounds === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'bad-e',
                name: 'propose_update_node',
                rawArgumentsJson: JSON.stringify({
                  targetRefId: 'E-001',
                  title: '改ざん',
                  reason: 'r',
                }),
              },
              {
                id: 'bad-law',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({ nodeKind: 'law', title: '出典なし法令' }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: '',
          toolCalls: [{ id: `loop-${rounds}`, name: 'case_get_summary', rawArgumentsJson: '{}' }],
          nativeToolsSupported: true,
        },
      };
    });

    const guardedRes = await cloudFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の件を確認して',
      profileId: 'prof-cloud-1',
      pseudonymizeBeforeSend: false,
      caseReadSnapshot: {
        caseTitle: '山田太郎案件',
        disputeTypeLabel: '敷金',
        summaryJson: { party: '山田太郎' },
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
      },
    });

    expect(guardedRes.ok).toBe(true);
    if (!guardedRes.ok) return;
    expect(guardedRes.value.pseudonymized).toBe(true);
    expect(capturedPrompt).not.toContain('山田太郎');
    expect(guardedRes.value.pendingProposals).toHaveLength(0);
    expect(
      guardedRes.value.toolTrace.filter((t) => t.status === 'rejected').length,
    ).toBeGreaterThanOrEqual(2);
    // v2.0 REQ-160/161: up to 8 tool rounds + 1 mandatory Final Synthesis Turn without tools
    expect(rounds).toBeLessThanOrEqual(9);
  });

  it('[Confirmation] [v1.3] O04-C12: runAiConsultantTurn は handoffSummary と過去ログ3ツール結果をクラウド送信時に完全仮名化する', async () => {
    const cloudFx = createFixture({ approved: true });
    let round = 0;
    const sentPayloads: string[] = [];
    let observedToken = '';
    cloudFx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      const serialized = JSON.stringify(req.messages);
      sentPayloads.push(serialized);
      const tokenMatch = /\[\[PII_TOKEN_\d+\]\]/.exec(serialized);
      if (tokenMatch) observedToken = tokenMatch[0];
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'lg1',
                name: 'chat_list_sessions',
                rawArgumentsJson: JSON.stringify({ limit: 5 }),
              },
              {
                id: 'lg2',
                name: 'chat_search_logs',
                rawArgumentsJson: JSON.stringify({ query: '敷金', limit: 5 }),
              },
              {
                id: 'lg3',
                name: 'chat_get_session_messages',
                rawArgumentsJson: JSON.stringify({ sessionId: 'sess-old', offset: 0, limit: 10 }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: `${observedToken || '当事者'}の過去ログ確認を完了しました。`,
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const res = await cloudFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '前回の話を振り返って',
      profileId: 'prof-cloud-1',
      handoffSummary: '山田太郎との敷金返還交渉を引き継いでいます。',
      sessionLengthState: 'recommend-compaction',
      caseReadSnapshot: {
        caseTitle: '敷金案件',
        disputeTypeLabel: '敷金',
        summaryJson: { owner: '山田太郎' },
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
        listChatSessions: () => [{ sessionId: 'sess-old', title: '山田太郎相談' }],
        searchChatLogs: () => [{ sessionId: 'sess-old', snippet: '山田太郎の敷金領収書' }],
        getChatSessionMessages: () => ({
          sessionId: 'sess-old',
          messages: [{ role: 'user', content: '山田太郎から入金確認' }],
        }),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(sentPayloads.join('\n')).not.toContain('山田太郎');
    expect(sentPayloads[0]).toContain('Compaction');
    expect(res.value.toolTrace.filter((t) => t.status === 'executed')).toHaveLength(3);
    expect(res.value.assistantText).toContain('山田太郎');
  });

  it('[Confirmation] [v1.3] O04-C13: compactAiConsultantSession は承認済クラウドAIで強制仮名化往復＋O-05進捗付で LLM 要約を返す', async () => {
    const cloudFx = createFixture({ approved: true });
    let captured = '';
    let tokenSeen = '';
    cloudFx.byoAiClient.completeChat = vi.fn(async (req) => {
      captured = JSON.stringify(req.messages);
      const m = /\[\[PII_TOKEN_\d+\]\]/.exec(captured);
      if (m) tokenSeen = m[0];
      return {
        ok: true as const,
        value: {
          text: `### 相談の目的\n${tokenSeen}の敷金返還\n### 確認済みの事実\nなし`,
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const res = await cloudFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: '初回相談',
      profileId: 'prof-cloud-1',
      pseudonymizeBeforeSend: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: '山田太郎へ敷金返還を求めたい',
          createdAtIso: '2026-04-01T10:00:00.000Z',
        },
      ],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.method).toBe('llm');
    expect(res.value.pseudonymized).toBe(true);
    expect(captured).not.toContain('山田太郎');
    expect(res.value.summary).toContain('山田太郎');
    expect(cloudFx.uiFeedback.beginTask).toHaveBeenCalled();
    expect(cloudFx.uiFeedback.finishTask).toHaveBeenCalled();
  });

  it('[Confirmation] [v1.3] O04-C14: compactAiConsultantSession は未設定・オフライン・LLM障害/空応答で決定的フォールバック要約を返す', async () => {
    const noProfileFx = createFixture({ profile: null });
    const offlineFx = createFixture({ online: false, approved: true });
    const failingFx = createFixture({ approved: true });
    failingFx.byoAiClient.completeChat = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'TIMEOUT' as const, message: 'timeout' },
    }));
    const emptyFx = createFixture({ approved: true });
    emptyFx.byoAiClient.completeChat = vi.fn(async () => ({
      ok: true as const,
      value: { text: '   ', toolCalls: [], nativeToolsSupported: true },
    }));

    const sampleMessages = [
      {
        id: 'm1',
        role: 'user' as const,
        content: '退去立会日の争点を整理',
        createdAtIso: '2026-04-01T10:00:00.000Z',
      },
    ];

    const r1 = await noProfileFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: 's1',
      messages: sampleMessages,
    });
    const r2 = await offlineFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: 's2',
      profileId: 'prof-cloud-1',
      messages: sampleMessages,
    });
    const r3 = await failingFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: 's3',
      profileId: 'prof-cloud-1',
      messages: sampleMessages,
    });
    const r4 = await emptyFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: 's4',
      profileId: 'prof-cloud-1',
      messages: sampleMessages,
    });

    for (const r of [r1, r2, r3, r4]) {
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value.method).toBe('deterministic-fallback');
        expect(r.value.fallbackReason?.trim().length).toBeGreaterThan(0);
        expect(r.value.summary).toContain('相談の目的');
        expect(r.value.summary).toContain('次に確認すべき質問');
      }
    }
  });

  it('[Falsification #1/#8/#9/#11] [v1.3] O04-F10: 過去ログコールバック未設定は rejected 継続、compactAiConsultantSession はロック・不正入力・未承認・SSRF・明示profileId不在を遮断する', async () => {
    const cloudFx = createFixture({ approved: true });
    let round = 0;
    cloudFx.byoAiClient.completeChat = vi.fn(async () => {
      round += 1;
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 's-miss', name: 'chat_search_logs', rawArgumentsJson: '{"query":"test"}' },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '続行できました', toolCalls: [], nativeToolsSupported: true },
      };
    });
    const missingCb = await cloudFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '検索して',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: 'c',
        disputeTypeLabel: 'd',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(),
      },
    });
    expect(missingCb.ok).toBe(true);
    if (missingCb.ok) {
      expect(missingCb.value.toolTrace.some((t) => t.status === 'rejected')).toBe(true);
    }

    const baseMsg = [
      { id: 'm1', role: 'user' as const, content: '整理', createdAtIso: '2026-04-01T10:00:00Z' },
    ];
    const lockedFx = createFixture({ vaultUnlocked: false });
    const deniedFx = createFixture({ approved: false });
    deniedFx.byoAiClient.completeChat = vi.fn();
    const ssrfFx = createFixture({
      approved: true,
      profile: {
        profileId: 'prof-ssrf',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://169.254.169.254/v1',
        model: 'gpt-4o',
        apiKey: 'sk-test',
      },
    });
    ssrfFx.byoAiClient.completeChat = vi.fn();

    expect(
      await lockedFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: 's',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'AUTHORIZATION_DENIED' } });
    expect(
      await cloudFx.orchestrator.compactAiConsultantSession({
        caseId: '   ',
        sessionTitle: 's',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(
      await cloudFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: '   ',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(
      await cloudFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: 's',
        messages: [{ ...baseMsg[0], deliveryStatus: 'failed' }],
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(
      await cloudFx.orchestrator.compactAiConsultantSession({
        caseId: 'no-such-case',
        sessionTitle: 's',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(
      await cloudFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: 's',
        profileId: 'explicit-missing-profile',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(
      await deniedFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: 's',
        profileId: 'prof-cloud-1',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'AUTHORIZATION_DENIED' } });
    expect(deniedFx.byoAiClient.completeChat).toHaveBeenCalledTimes(0);
    expect(
      await ssrfFx.orchestrator.compactAiConsultantSession({
        caseId: 'case-1',
        sessionTitle: 's',
        profileId: 'prof-ssrf',
        messages: baseMsg,
      }),
    ).toMatchObject({ ok: false, error: { code: 'SSRF_BLOCKED' } });
    expect(ssrfFx.byoAiClient.completeChat).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O04-C15: case_get_submission_and_settings をクラウド送信時に強制 D-19 仮名化し、court_search_presets で D-22 705庁を検索する', async () => {
    const fx = createFixture({
      profile: {
        profileId: 'prof-cloud-1',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-4o-mini',
        apiKey: 'sk-super-secret-key',
      },
      approved: true,
      online: true,
    });
    const sentSnapshots: string[] = [];
    let round = 0;
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      sentSnapshots.push(JSON.stringify(req.messages));
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 'r-sub', name: 'case_get_submission_and_settings', rawArgumentsJson: '{}' },
              {
                id: 'r-crt',
                name: 'court_search_presets',
                rawArgumentsJson: JSON.stringify({ kind: 'high', limit: 14 }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: '設定と裁判所候補を確認しました。',
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の提出設定と高裁候補を確認して',
      pseudonymizeBeforeSend: false, // cloud forces true
      caseReadSnapshot: {
        caseTitle: '山田太郎 報酬請求',
        disputeTypeLabel: '売掛金',
        summaryJson: { title: '山田太郎 報酬請求' },
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
        existingEvidenceIds: new Set(['E-001']),
        getSubmissionAndSettings: () => ({
          targetCourtName: '東京地方裁判所',
          certifiedMailDraft: '山田太郎に対する催告書です。',
          eCertifiedMailDraft: {
            title: '通知書',
            senderName: '山田太郎',
            recipientName: '佐藤花子',
          },
        }),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pseudonymized).toBe(true);
    expect(res.value.toolTrace).toHaveLength(2);
    expect(res.value.toolTrace.every((t) => t.status === 'executed')).toBe(true);

    const secondRoundPayload = sentSnapshots[1] ?? '';
    expect(secondRoundPayload).not.toContain('山田太郎');
    expect(secondRoundPayload).not.toContain('sk-super-secret-key');
    expect(secondRoundPayload).toContain('東京高等裁判所');
    expect(secondRoundPayload).toContain('那覇支部');
  });

  it('[Confirmation] O04-C16: 全新設提案ペイロードで D-19 トークンを実名復元し、内容証明/e内容証明を実名文字数で D-24 再計算する', async () => {
    const fx = createFixture({
      profile: {
        profileId: 'prof-cloud-1',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test-secret',
      },
      approved: true,
      online: true,
    });
    let round = 0;
    let capturedToken = '[[PII_TOKEN_001]]';
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      const serialized = JSON.stringify(req.messages);
      const tokenMatch = /\[\[PII_TOKEN_\d+\]\]/.exec(serialized);
      if (tokenMatch) capturedToken = tokenMatch[0];
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'w-meta',
                name: 'propose_update_case_meta',
                rawArgumentsJson: JSON.stringify({
                  title: `${capturedToken} 請求事案`,
                  summary: `${capturedToken} への請求`,
                  reason: `${capturedToken} 確認`,
                }),
              },
              {
                id: 'w-mail',
                name: 'propose_draft_certified_mail',
                rawArgumentsJson: JSON.stringify({
                  channel: 'e-naiyoshoumei',
                  title: `${capturedToken} 宛通知`,
                  sender: { name: '佐藤花子', address: '東京都千代田区' },
                  recipient: { name: capturedToken, address: '大阪府大阪市' },
                  bodyText: `${capturedToken} に対し返還を求めます。`,
                  reason: `${capturedToken} への通知案`,
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '提案を作成しました。', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎宛のe内容証明と事案タイトルを提案して',
      caseReadSnapshot: {
        caseTitle: '山田太郎 報酬請求',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
        existingEvidenceIds: new Set(['E-001']),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pendingProposals).toHaveLength(2);
    const metaProposal = res.value.pendingProposals.find(
      (p) => p.payload.kind === 'update-case-meta',
    );
    const eMailProposal = res.value.pendingProposals.find(
      (p) => p.payload.kind === 'draft-e-certified-mail',
    );
    expect(metaProposal?.safetyTier).toBe('explicit-approval-required');
    if (metaProposal?.payload.kind === 'update-case-meta') {
      expect(metaProposal.payload.title).toContain('山田太郎');
      expect(metaProposal.payload.title).not.toContain('PII_TOKEN');
    }
    expect(eMailProposal?.safetyTier).toBe('explicit-approval-required');
    if (eMailProposal?.payload.kind === 'draft-e-certified-mail') {
      expect(eMailProposal.payload.draft.recipient.name).toBe('山田太郎');
      expect(eMailProposal.payload.compliancePlan.recipient.name).toBe('山田太郎');
      expect(eMailProposal.payload.compliancePlan.totalCharacters).toBeGreaterThan(0);
    }
  });

  it('[Falsification] O04-F11: 禁止セキュリティ領域ツール・原本禁止キー攻撃は副作用ゼロで rejected トレース記録される', async () => {
    const fx = createFixture({ online: true });
    let round = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      round += 1;
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 'bad-1', name: 'update_ai_profile', rawArgumentsJson: '{}' },
              { id: 'bad-2', name: 'delete_trash_permanently', rawArgumentsJson: '{}' },
              {
                id: 'bad-3',
                name: 'propose_update_evidence_presentation_meta',
                rawArgumentsJson: JSON.stringify({
                  evidenceId: 'E-001',
                  sha256: 'deadbeef',
                  title: '改ざん',
                  reason: '攻撃',
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: '禁止操作は実行できませんでした。',
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '設定とゴミ箱を操作して',
      caseReadSnapshot: {
        caseTitle: '山田太郎 報酬請求',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
        existingEvidenceIds: new Set(['E-001']),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pendingProposals).toEqual([]);
    expect(res.value.toolTrace).toHaveLength(3);
    expect(res.value.toolTrace.every((t) => t.status === 'rejected')).toBe(true);
  });

  it('[Confirmation] O04-C17(v1.5): プロファイル推論設定を全メソッドへ伝播し、履歴スライスと toolCallMode 3分岐（forceJsonFallback優先）を厳密制御する', async () => {
    // 1. Local profile with custom runtime settings
    const localFx = createFixture({
      approved: false,
      profile: {
        profileId: 'prof-local-tuned',
        transport: 'browser-direct-local',
        provider: 'openai-compatible',
        endpointUrl: 'http://localhost:11434/v1',
        model: 'qwen2.5:14b',
        timeoutSeconds: 600,
        temperature: 0.4,
        maxTokens: 2048,
        toolCallMode: 'native-tools',
        maxToolRounds: 2,
        contextWindowMessages: 6,
        customSystemNote: '箇条書きで簡潔に回答してください。',
      },
    });

    const capturedChatReqs: Parameters<NonNullable<typeof localFx.byoAiClient.completeChat>>[0][] =
      [];
    localFx.byoAiClient.completeChat = vi.fn(async (req) => {
      capturedChatReqs.push(req);
      return {
        ok: true as const,
        value: { text: 'ローカル応答完了', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const twentyHistory = Array.from({ length: 20 }, (_, idx) => ({
      role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `履歴メッセージ-${idx + 1}`,
      createdAtIso: `2026-04-01T10:${String(idx).padStart(2, '0')}:00.000Z`,
    }));

    const turnRes = await localFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '最新の質問です',
      conversationHistory: twentyHistory,
      profileId: 'prof-local-tuned',
    });

    expect(turnRes.ok).toBe(true);
    const req1 = capturedChatReqs[0];
    expect(req1?.timeoutMs).toBe(600_000);
    expect(req1?.temperature).toBe(0.4);
    expect(req1?.maxTokens).toBe(2048);
    // System (1) + last 6 history messages + current user message (1) = 8 messages
    expect(req1?.messages).toHaveLength(8);
    expect(req1?.messages[0]?.content).toContain('箇条書きで簡潔に回答してください。');
    expect(JSON.stringify(req1?.messages)).not.toContain('履歴メッセージ-14"');
    expect(JSON.stringify(req1?.messages)).toContain('履歴メッセージ-15');
    expect(req1?.tools).toBeDefined();

    // 2. forceJsonFallback: true overrides profile.toolCallMode === 'native-tools'
    const forcedRes = await localFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'フォールバック強制テスト',
      profileId: 'prof-local-tuned',
      forceJsonFallback: true,
    });
    expect(forcedRes.ok).toBe(true);
    if (forcedRes.ok) {
      expect(forcedRes.value.usedFallbackProtocol).toBe(true);
    }
    expect(capturedChatReqs[1]?.tools).toBeUndefined();

    // 3. profile.toolCallMode === 'json-fallback' uses fallback from round 1
    const jsonModeFx = createFixture({
      approved: false,
      profile: {
        profileId: 'prof-json',
        transport: 'browser-direct-local',
        provider: 'ollama-local',
        endpointUrl: 'http://localhost:11434/v1',
        model: 'gemma2:9b',
        toolCallMode: 'json-fallback',
      },
    });
    let jsonModeToolsArg: unknown = 'unset';
    jsonModeFx.byoAiClient.completeChat = vi.fn(async (req) => {
      jsonModeToolsArg = req.tools;
      return {
        ok: true as const,
        value: { text: 'JSONモード完了', toolCalls: [], nativeToolsSupported: false },
      };
    });
    const jsonRes = await jsonModeFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'テスト',
      profileId: 'prof-json',
    });
    expect(jsonRes.ok).toBe(true);
    if (jsonRes.ok) expect(jsonRes.value.usedFallbackProtocol).toBe(true);
    expect(jsonModeToolsArg).toBeUndefined();

    // 4. runByoAiAnalysis propagates timeoutMs / temperature / maxTokens
    const analysisRes = await localFx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'missing-evidence',
      sourceText: '契約書があります。',
      profileId: 'prof-local-tuned',
    });
    expect(analysisRes.ok).toBe(true);
    const analysisCall = vi.mocked(localFx.byoAiClient.complete).mock.calls[0]?.[0];
    expect(analysisCall?.timeoutMs).toBe(600_000);
    expect(analysisCall?.temperature).toBe(0.4);
    expect(analysisCall?.maxTokens).toBe(2048);
  });

  it('[Confirmation] O04-C18(v1.5): app_search_help / app_get_help_topic をオフライン・スナップショット未注入でも直接実行し、削除提案の仮名トークンを実名復元する', async () => {
    // Part 1: Offline help tools without caseReadSnapshot
    const offlineLocalFx = createFixture({
      online: false,
      approved: false,
      profile: {
        profileId: 'prof-local-help',
        transport: 'browser-direct-local',
        provider: 'ollama-local',
        endpointUrl: 'http://localhost:11434/v1',
        model: 'qwen2.5:7b',
      },
    });
    let helpRound = 0;
    const sentToModel: string[] = [];
    offlineLocalFx.byoAiClient.completeChat = vi.fn(async (req) => {
      helpRound += 1;
      sentToModel.push(JSON.stringify(req.messages));
      if (helpRound === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'h-1',
                name: 'app_search_help',
                rawArgumentsJson: JSON.stringify({ query: 'ゴミ箱 パスフレーズ' }),
              },
              {
                id: 'h-2',
                name: 'app_get_help_topic',
                rawArgumentsJson: JSON.stringify({ topicId: 'help-trash-permanent-delete' }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: {
          text: 'ゴミ箱からの完全消去は現物目視確認とマスターパスフレーズが必要です。',
          toolCalls: [],
          nativeToolsSupported: true,
        },
      };
    });

    const helpRes = await offlineLocalFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'ゴミ箱から完全に消す方法を教えて',
      profileId: 'prof-local-help',
      // Intentionally omit caseReadSnapshot
    });

    expect(helpRes.ok).toBe(true);
    if (!helpRes.ok) return;
    expect(helpRes.value.toolTrace).toHaveLength(2);
    expect(helpRes.value.toolTrace.every((t) => t.status === 'executed')).toBe(true);
    expect(sentToModel[1]).toContain('help-trash-permanent-delete');

    // Part 2: Cloud AI soft-delete / disconnect-edge token restoration
    const cloudFx = createFixture({ approved: true, online: true });
    let delRound = 0;
    let capturedToken = '[[PII_TOKEN_001]]';
    cloudFx.byoAiClient.completeChat = vi.fn(async (req) => {
      delRound += 1;
      const serialized = JSON.stringify(req.messages);
      const tokenMatch = /\[\[PII_TOKEN_\d+\]\]/.exec(serialized);
      if (tokenMatch) capturedToken = tokenMatch[0];
      if (delRound === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'sd-1',
                name: 'propose_soft_delete_node',
                rawArgumentsJson: JSON.stringify({
                  targetNodeId: 'node-1',
                  targetRefId: 'E-001',
                  reason: `${capturedToken}の重複登録ファイルをゴミ箱へ移動`,
                }),
              },
              {
                id: 'de-1',
                name: 'propose_disconnect_edge',
                rawArgumentsJson: JSON.stringify({
                  fromNodeId: 'node-1',
                  toNodeId: 'node-2',
                  reason: `${capturedToken}に関する誤接続を解除`,
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '削除提案を作成しました。', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const delRes = await cloudFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の重複ノードと誤接続を整理して',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: '山田太郎 案件',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1', 'node-2']),
      },
    });

    expect(delRes.ok).toBe(true);
    if (!delRes.ok) return;
    expect(delRes.value.pendingProposals).toHaveLength(2);
    expect(
      delRes.value.pendingProposals.every((p) => p.safetyTier === 'destructive-soft-delete'),
    ).toBe(true);
    const softDel = delRes.value.pendingProposals.find(
      (p) => p.payload.kind === 'soft-delete-node',
    );
    const discEdge = delRes.value.pendingProposals.find(
      (p) => p.payload.kind === 'disconnect-edge',
    );
    if (softDel?.payload.kind === 'soft-delete-node') {
      expect(softDel.payload.reason).toContain('山田太郎');
      expect(softDel.payload.reason).not.toContain('PII_TOKEN');
    }
    if (discEdge?.payload.kind === 'disconnect-edge') {
      expect(discEdge.payload.reason).toContain('山田太郎');
      expect(discEdge.payload.reason).not.toContain('PII_TOKEN');
    }
  });

  it('[Falsification #2/#6/#7] O04-F12(v1.5): 可逆削除提案1ターン上限3件・ABORTED非フォールバック＆O-05タスク完結・不正プロファイル拒否を検証する', async () => {
    // 1. Cap at 3 destructive-soft-delete proposals per turn (4th rejected)
    const capFx = createFixture({ approved: true, online: true });
    let round = 0;
    capFx.byoAiClient.completeChat = vi.fn(async () => {
      round += 1;
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [1, 2, 3, 4].map((idx) => ({
              id: `sd-${idx}`,
              name: 'propose_soft_delete_node',
              rawArgumentsJson: JSON.stringify({
                targetNodeId: `node-${idx}`,
                reason: `不要ノード${idx}`,
              }),
            })),
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '整理案を作成しました。', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const capRes = await capFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '不要ノード4件を整理して',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: '整理案件',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1', 'node-2', 'node-3', 'node-4']),
      },
    });
    expect(capRes.ok).toBe(true);
    if (capRes.ok) {
      expect(capRes.value.pendingProposals).toHaveLength(3);
      expect(capRes.value.toolTrace).toHaveLength(4);
      expect(capRes.value.toolTrace[3]?.status).toBe('rejected');
    }

    // 2. Pre-aborted signal returns ABORTED and compactAiConsultantSession does NOT fall back
    const abortFx = createFixture({ approved: true, online: true });
    abortFx.byoAiClient.completeChat = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'ABORTED' as const, message: 'aborted' },
    }));
    const preAborted = new AbortController();
    preAborted.abort();

    const turnAborted = await abortFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '質問',
      profileId: 'prof-cloud-1',
      signal: preAborted.signal,
    });
    expect(turnAborted.ok).toBe(false);
    if (!turnAborted.ok) expect(turnAborted.error.code).toBe('ABORTED');

    const compactAborted = await abortFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: '相談1',
      profileId: 'prof-cloud-1',
      messages: [
        {
          id: 'm-abort-1',
          role: 'user',
          content: '相談内容です',
          createdAtIso: '2026-04-01T10:00:00.000Z',
        },
      ],
      signal: preAborted.signal,
    });
    expect(compactAborted.ok).toBe(false);
    if (!compactAborted.ok) expect(compactAborted.error.code).toBe('ABORTED');

    // Mid-flight ABORTED from B-08 on compactAiConsultantSession also does NOT fall back and closes O-05
    const activeController = new AbortController();
    const compactMidAborted = await abortFx.orchestrator.compactAiConsultantSession({
      caseId: 'case-1',
      sessionTitle: '相談1',
      profileId: 'prof-cloud-1',
      messages: [
        {
          id: 'm-abort-2',
          role: 'user',
          content: '相談内容です',
          createdAtIso: '2026-04-01T10:00:00.000Z',
        },
      ],
      signal: activeController.signal,
    });
    expect(compactMidAborted.ok).toBe(false);
    if (!compactMidAborted.ok) expect(compactMidAborted.error.code).toBe('ABORTED');
    expect(vi.mocked(abortFx.uiFeedback.finishTask).mock.calls.length).toBe(
      vi.mocked(abortFx.uiFeedback.beginTask).mock.calls.length,
    );

    // 3. Invalid profile runtime settings (timeoutSeconds: 5) rejected before calling B-08
    const invalidProfFx = createFixture({
      approved: true,
      online: true,
      profile: {
        profileId: 'prof-bad-timeout',
        transport: 'cloud-direct',
        provider: 'openai-compatible',
        endpointUrl: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
        timeoutSeconds: 5,
      },
    });
    invalidProfFx.byoAiClient.completeChat = vi.fn();
    const invalidRes = await invalidProfFx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'テスト',
      profileId: 'prof-bad-timeout',
    });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) expect(invalidRes.error.code).toBe('INVALID_INPUT');
    expect(invalidProfFx.byoAiClient.completeChat).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O04-C19: v1.6 新設の fact-vs-speculation と objective-rewrite をライブ送信・仮名化フォールバック双方で弁護士法72条指示付き実行できる', async () => {
    const liveFx = createFixture({ approved: true });
    const fallbackFx = createFixture({ profile: null });

    for (const taskKind of ['fact-vs-speculation', 'objective-rewrite'] as const) {
      const desc = liveFx.orchestrator
        .listCanonicalAiInsightModes()
        .find((m) => m.mode === taskKind);
      expect(desc).toBeDefined();
      expect(desc?.systemPromptDirective).toContain('弁護士法72条');

      const liveRes = await liveFx.orchestrator.runByoAiAnalysis({
        caseId: 'case-1',
        taskKind,
        sourceText: '山田太郎は絶対にわざと支払いを遅らせたに違いない。許せない。',
        profileId: 'prof-cloud-1',
      });
      const fallbackRes = await fallbackFx.orchestrator.runByoAiAnalysis({
        caseId: 'case-1',
        taskKind,
        sourceText: '山田太郎は絶対にわざと支払いを遅らせたに違いない。',
      });

      expect(liveRes.ok && fallbackRes.ok).toBe(true);
      if (fallbackRes.ok && fallbackRes.value.kind === 'masked-prompt-fallback') {
        expect(fallbackRes.value.maskedPromptForCopy).toContain(desc!.systemPromptDirective);
        expect(fallbackRes.value.maskedPromptForCopy).not.toContain('山田太郎');
      }
    }
  });

  it('[Falsification #9/#11] O04-F13: fact-vs-speculation / objective-rewrite もロック中・未承認送信・空入力を厳格に拒否する', async () => {
    const lockedFx = createFixture({ vaultUnlocked: false });
    const unapprovedFx = createFixture({ approved: false });
    unapprovedFx.byoAiClient.complete = vi.fn();

    const lockedRes = await lockedFx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'fact-vs-speculation',
      sourceText: '本文',
      profileId: 'prof-cloud-1',
    });
    const unapprovedRes = await unapprovedFx.orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'objective-rewrite',
      sourceText: '感情的な本文',
      profileId: 'prof-cloud-1',
    });
    const blankRes = await createFixture({ approved: true }).orchestrator.runByoAiAnalysis({
      caseId: 'case-1',
      taskKind: 'fact-vs-speculation',
      sourceText: '   ',
      profileId: 'prof-cloud-1',
    });

    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(unapprovedRes.ok).toBe(false);
    if (!unapprovedRes.ok) expect(unapprovedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(unapprovedFx.byoAiClient.complete).toHaveBeenCalledTimes(0);
    expect(blankRes.ok).toBe(false);
    if (!blankRes.ok) expect(blankRes.error.code).toBe('INVALID_INPUT');
  });

  it('[Confirmation] O04-C20(v1.7): runAiConsultantTurn が onToolActivity を started→completed 順でリアルタイム通知し、仮名トークンを復元しつつ既存の事後 toolTrace を完全維持する', async () => {
    const fx = createFixture({ approved: true, online: true });
    let round = 0;
    let capturedToken = '[[PII_TOKEN_001]]';
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      round += 1;
      const serialized = JSON.stringify(req.messages);
      const tokenMatch = /\[\[PII_TOKEN_\d+\]\]/.exec(serialized);
      if (tokenMatch) capturedToken = tokenMatch[0];
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'tc-law',
                name: 'egov_search_laws_by_title',
                rawArgumentsJson: JSON.stringify({ keyword: '民法' }),
              },
              {
                id: 'tc-search',
                name: 'case_search',
                rawArgumentsJson: JSON.stringify({ query: `${capturedToken}の契約書` }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '調査完了しました。', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const activities: Array<{
      callId: string;
      toolName: string;
      phase: string;
      displayMessage: string;
      keyword?: string;
    }> = [];

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の契約書と民法を調べてください',
      profileId: 'prof-cloud-1',
      onToolActivity: (activity) => {
        activities.push({ ...activity });
      },
      caseReadSnapshot: {
        caseTitle: '山田太郎 案件',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [{ id: 'E-001', title: '契約書' }],
        existingNodeIds: new Set(['node-1']),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Post-hoc toolTrace must remain completely intact
    expect(res.value.toolTrace).toHaveLength(2);
    expect(res.value.toolTrace.every((t) => t.status === 'executed')).toBe(true);

    // Real-time activity sequence: started -> completed for each tool
    expect(activities.map((a) => `${a.callId}:${a.phase}`)).toEqual([
      'tc-law:started',
      'tc-law:completed',
      'tc-search:started',
      'tc-search:completed',
    ]);

    // Law keyword visible & human-readable (no raw tool name)
    const lawStarted = activities[0]!;
    expect(lawStarted.displayMessage).toContain('民法');
    expect(lawStarted.displayMessage).not.toContain('egov_search_laws');

    // Token restored in both displayMessage & keyword for user-facing display
    const searchStarted = activities[2]!;
    expect(searchStarted.displayMessage).toContain('山田太郎');
    expect(searchStarted.displayMessage).not.toContain('PII_TOKEN');
    expect(searchStarted.keyword).toContain('山田太郎');
    expect(searchStarted.keyword).not.toContain('PII_TOKEN');
  });

  it('[Falsification #6/#11] O04-F14(v1.7): onToolActivity コールバック例外を安全吸収してターン完走し、6禁止領域ツール拒否時も安全文言で phase:rejected を通知する', async () => {
    const fx = createFixture({ approved: true, online: true });
    let round = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      round += 1;
      if (round === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 'bad-sec', name: 'delete_trash_permanently', rawArgumentsJson: '{}' },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '安全に完了しました。', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const recorded: Array<{ phase: string; displayMessage: string }> = [];
    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'ゴミ箱を消して',
      profileId: 'prof-cloud-1',
      onToolActivity: (activity) => {
        recorded.push({ phase: activity.phase, displayMessage: activity.displayMessage });
        throw new Error('UI callback boom');
      },
      caseReadSnapshot: {
        caseTitle: '案件',
        disputeTypeLabel: '売掛金',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['node-1']),
      },
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.toolTrace).toHaveLength(1);
    expect(res.value.toolTrace[0]?.status).toBe('rejected');
    expect(recorded.some((r) => r.phase === 'rejected')).toBe(true);
    for (const item of recorded) {
      expect(item.displayMessage).not.toContain('delete_trash_permanently');
      expect(item.displayMessage).not.toMatch(/REQ-\d+|D-\d{2}|O-\d{2}/);
    }
  });

  it('[v1.9] O04-C20: listEgovCacheEntries / deleteEgovCacheEntry / clearEgovCache を公開し Cache-First で外部呼出を削減する', async () => {
    const fx = createFixture({ online: true });
    expect(typeof fx.orchestrator.listEgovCacheEntries).toBe('function');
    expect(typeof fx.orchestrator.deleteEgovCacheEntry).toBe('function');
    expect(typeof fx.orchestrator.clearEgovCache).toBe('function');

    const first = await fx.orchestrator.searchEgovLaws('民法', { limit: 5 });
    expect(first.ok).toBe(true);
    const second = await fx.orchestrator.searchEgovLaws('　民法　', { limit: 5 });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.value.fromOfflineCache).toBe(true);
    }
  });

  it('[v1.9] O04-C21 / O04-F18: ツール完走後空応答時に最終統合ターンを実行し失敗時は決定論フォールバックを返す', async () => {
    const fx = createFixture({ online: true });
    let callIdx = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      callIdx += 1;
      if (callIdx === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [{ id: 'tc1', name: 'case_list_edges', rawArgumentsJson: '{"limit":10}' }],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '', toolCalls: [], nativeToolsSupported: true, truncatedByTokenLimit: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'エッジを調べてまとめてください',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: '案件',
        disputeTypeLabel: '不動産賃貸借・管理・修繕トラブル',
        summaryJson: {},
        listNodes: () => [],
        listEdges: () => [{ id: 'e1', fromId: 'a', toId: 'b', kind: 'supports' }],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['a', 'b']),
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.assistantText.length).toBeGreaterThan(0);
    expect(res.value.usedDeterministicSynthesisFallback).toBe(true);
  });

  it('[v2.0] O04-C22: 非 openai-compatible プロバイダは auto/native-tools でも初回ターンから自動で json-fallback へ切り替わる', async () => {
    for (const provider of ['gemini', 'anthropic', 'ollama-local'] as const) {
      const profile: ByoAiProfile =
        provider === 'ollama-local'
          ? {
              profileId: `prof-${provider}`,
              transport: 'browser-direct-local',
              provider,
              endpointUrl: 'http://localhost:11434/api/chat',
              model: 'qwen2.5:14b',
              toolCallMode: 'native-tools',
            }
          : {
              profileId: `prof-${provider}`,
              transport: 'cloud-direct',
              provider,
              endpointUrl:
                provider === 'gemini'
                  ? 'https://generativelanguage.googleapis.com/v1beta'
                  : 'https://api.anthropic.com/v1/messages',
              model: `${provider}-model`,
              apiKey: 'sk-test-key',
              toolCallMode: 'auto',
            };
      const fx = createFixture({ profile, approved: true, online: true });
      const seenToolsCounts: number[] = [];
      fx.byoAiClient.completeChat = vi.fn(async (req) => {
        seenToolsCounts.push(req.tools?.length ?? 0);
        return {
          ok: true as const,
          value: { text: '了解しました', toolCalls: [], nativeToolsSupported: false },
        };
      });

      const res = await fx.orchestrator.runAiConsultantTurn({
        caseId: 'case-1',
        userMessage: '確認してください',
        profileId: profile.profileId,
      });
      expect(res.ok, provider).toBe(true);
      if (!res.ok) continue;
      expect(res.value.effectiveToolMode).toBe('json-fallback');
      expect(res.value.usedFallbackProtocol).toBe(true);
      expect(seenToolsCounts).toEqual([0]);
    }
  });

  it('[v2.0] O04-C23: caseReadSnapshot.existingEdges が D-35 へ伝播され構造単一エッジ重複が rejected となる', async () => {
    const fx = createFixture({ online: true });
    let call = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'tc-dup',
                name: 'propose_connect_edge',
                rawArgumentsJson: JSON.stringify({
                  fromNodeId: 'n1',
                  toNodeId: 'n2',
                  edgeType: 'timeline-next',
                  label: '重複',
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '完了', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '接続して',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: '案件',
        disputeTypeLabel: 'その他',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['n1', 'n2']),
        existingEdges: [
          { edgeId: 'e1', fromNodeId: 'n1', toNodeId: 'n2', edgeType: 'timeline-next' },
        ],
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.toolTrace[0]?.status).toBe('rejected');
    expect(res.value.pendingProposals).toHaveLength(0);
  });

  it('[v2.0] O04-C24: 同一ターン並列 tempId 先行スキャン受理（`.`/`:`・法令ノード含む）＆仮名復元時の識別子/日付/列挙/periodNote/roleLabel保全', async () => {
    const fx = createFixture({ online: true });
    let call = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 'tc-a',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'actor',
                  tempId: 'tmp_actor.01:a',
                  title: '[[PII_TOKEN_001]]',
                  partySide: 'opponent',
                }),
              },
              {
                id: 'tc-law',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'law',
                  tempId: 'tmp.law:01',
                  title: '民法606条',
                  lawId: '129AC0000000089',
                  lawNum: '明治二十九年法律第八十九号',
                  lawTitle: '民法',
                  lawOfficialAttribution: '出典：e-Gov法令検索（民法）',
                  description: '[[PII_TOKEN_001]]に関わる賃貸人の修繕義務',
                }),
              },
              {
                id: 'tc-f',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'fact',
                  tempId: 'tmp_fact.01:a',
                  title: '漏水発生',
                  occurredAt: '2026-04-01',
                  endDateYmd: '2026-04-05',
                  periodNote: '[[PII_TOKEN_001]]との協議期間',
                  partySide: 'self',
                  involvedActorIds: ['tmp_actor.01:a'],
                }),
              },
              {
                id: 'tc-upd',
                name: 'propose_update_node',
                rawArgumentsJson: JSON.stringify({
                  targetNodeId: 'existing-node-1',
                  roleLabel: '[[PII_TOKEN_001]]の代理人',
                  periodNote: '[[PII_TOKEN_001]]の連絡期間',
                  reason: '情報補完',
                }),
              },
              {
                id: 'tc-e',
                name: 'propose_connect_edge',
                rawArgumentsJson: JSON.stringify({
                  fromNodeId: 'tmp_fact.01:a',
                  toNodeId: 'tmp.law:01',
                  edgeType: 'supports',
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '登録提案しました', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の件を整理して登録して',
      profileId: 'prof-cloud-1',
      pseudonymizeBeforeSend: true,
      caseReadSnapshot: {
        caseTitle: '案件',
        disputeTypeLabel: 'その他',
        summaryJson: {},
        listNodes: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['existing-node-1']),
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pendingProposals).toHaveLength(5);
    const factProp = res.value.pendingProposals.find(
      (p) => p.payload.kind === 'create-node' && p.payload.nodeKind === 'fact',
    );
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.tempId).toBe(
      'tmp_fact.01:a',
    );
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.occurredAt).toBe(
      '2026-04-01',
    );
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.endDateYmd).toBe(
      '2026-04-05',
    );
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.periodNote).toBe(
      '山田太郎との協議期間',
    );
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.partySide).toBe('self');
    expect(factProp?.payload.kind === 'create-node' && factProp.payload.involvedActorIds).toEqual([
      'tmp_actor.01:a',
    ]);
    const lawProp = res.value.pendingProposals.find((p) => p.payload.kind === 'create-law-node');
    expect(lawProp?.payload.kind === 'create-law-node' && lawProp.payload.tempId).toBe(
      'tmp.law:01',
    );
    const updProp = res.value.pendingProposals.find((p) => p.payload.kind === 'update-node');
    expect(updProp?.payload.kind === 'update-node' && updProp.payload.roleLabel).toBe(
      '山田太郎の代理人',
    );
    expect(updProp?.payload.kind === 'update-node' && updProp.payload.periodNote).toBe(
      '山田太郎の連絡期間',
    );
  });

  it('[v2.0] O04-C25: 1 ラウンド 60 並列ツール呼出で誤上限発火せず、nodes/hits キー・truncated・正確な totalCount を返す', async () => {
    const fx = createFixture({ online: true });
    const parallelCalls = Array.from({ length: 60 }, (_, i) => ({
      id: `tc-${i}`,
      name: 'propose_create_node',
      rawArgumentsJson: JSON.stringify({ nodeKind: 'fact', title: `出来事${i}` }),
    }));
    let call = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true as const,
          value: { text: '', toolCalls: parallelCalls, nativeToolsSupported: true },
        };
      }
      return {
        ok: true as const,
        value: { text: '60件の提案が完了しました', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '全件登録して',
      profileId: 'prof-cloud-1',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pendingProposals).toHaveLength(60);
    expect(res.value.assistantText).not.toContain('最大ツール実行回数に達しました');

    // pagination metadata via case_list_nodes / case_search (mock returns full un-sliced list)
    const listSpy = vi.fn(
      (_k?: string, _opts?: { readonly offset?: number; readonly limit?: number }) =>
        Array.from({ length: 120 }, (_, i) => ({ id: `N-${i}` })),
    );
    const searchSpy = vi.fn((_q: string, _limit?: number) =>
      Array.from({ length: 80 }, (_, i) => ({ id: `H-${i}` })),
    );
    let readCall = 0;
    let capturedToolPayloads: string[] = [];
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      readCall += 1;
      if (readCall === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              { id: 'r1', name: 'case_list_nodes', rawArgumentsJson: '{"offset":50,"limit":40}' },
              { id: 'r2', name: 'case_search', rawArgumentsJson: '{"query":"契約","limit":30}' },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      capturedToolPayloads = req.messages
        .filter((m: { role: string; content: string }) => m.role === 'tool')
        .map((m: { role: string; content: string }) => m.content);
      return {
        ok: true as const,
        value: { text: '確認済', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const pagedRes = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '一覧と検索',
      profileId: 'prof-cloud-1',
      caseReadSnapshot: {
        caseTitle: '案件',
        disputeTypeLabel: 'その他',
        summaryJson: {},
        listNodes: listSpy,
        getNodeDetail: () => null,
        searchCase: searchSpy,
        existingNodeIds: new Set(),
      },
    });
    expect(pagedRes.ok).toBe(true);
    expect(listSpy).toHaveBeenCalledWith(undefined, { offset: 50, limit: 40 });
    expect(searchSpy).toHaveBeenCalledWith('契約', 30);
    const parsedPayloads = capturedToolPayloads.map(
      (p) => JSON.parse(p) as Record<string, unknown>,
    );
    const listPayload = parsedPayloads.find((p) => 'nodes' in p);
    expect(listPayload).toBeDefined();
    expect(listPayload?.offset).toBe(50);
    expect(listPayload?.limit).toBe(40);
    expect(listPayload?.totalCount).toBe(120);
    expect(listPayload?.truncated).toBe(true);
    const listNodes = listPayload?.nodes as { id: string }[] | undefined;
    expect(listNodes).toHaveLength(40);
    expect(listNodes?.[0]?.id).toBe('N-50');

    const searchPayload = parsedPayloads.find((p) => 'hits' in p);
    expect(searchPayload).toBeDefined();
    expect(searchPayload?.limit).toBe(30);
    expect(searchPayload?.totalCount).toBe(80);
    expect(searchPayload?.truncated).toBe(true);
    expect(searchPayload?.hits as { id: string }[]).toHaveLength(30);
  });

  it('[v2.0] O04-F19: 同一ターン重複 tempId と不正 tempId は 2 件目以降/不正分を rejected にする', async () => {
    const fx = createFixture({ online: true });
    let call = 0;
    fx.byoAiClient.completeChat = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [
              {
                id: 't1',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'fact',
                  tempId: 'tmp-dup',
                  title: '1件目',
                }),
              },
              {
                id: 't2',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'fact',
                  tempId: 'tmp-dup',
                  title: '2件目',
                }),
              },
              {
                id: 't3',
                name: 'propose_create_node',
                rawArgumentsJson: JSON.stringify({
                  nodeKind: 'fact',
                  tempId: 'bad id!',
                  title: '不正',
                }),
              },
            ],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '完了', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: 'テスト',
      profileId: 'prof-cloud-1',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pendingProposals).toHaveLength(1);
    expect(res.value.toolTrace.filter((t) => t.status === 'rejected')).toHaveLength(2);
  });

  it('[v2.0] O04-F20: クラウド AI 仮名化 ON 時は大量提案＆ページング読取結果でも生実名が送信されない', async () => {
    const fx = createFixture({ online: true });
    const sentPayloads: string[] = [];
    let call = 0;
    fx.byoAiClient.completeChat = vi.fn(async (req) => {
      sentPayloads.push(JSON.stringify(req.messages));
      call += 1;
      if (call === 1) {
        return {
          ok: true as const,
          value: {
            text: '',
            toolCalls: [{ id: 'r1', name: 'case_list_nodes', rawArgumentsJson: '{"limit":100}' }],
            nativeToolsSupported: true,
          },
        };
      }
      return {
        ok: true as const,
        value: { text: '確認しました', toolCalls: [], nativeToolsSupported: true },
      };
    });

    const res = await fx.orchestrator.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '山田太郎の件を確認して',
      profileId: 'prof-cloud-1',
      pseudonymizeBeforeSend: true,
      caseReadSnapshot: {
        caseTitle: '山田太郎案件',
        disputeTypeLabel: 'その他',
        summaryJson: { note: '山田太郎' },
        listNodes: () => [{ id: 'N-1', title: '山田太郎からの連絡' }],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(['N-1']),
      },
    });
    expect(res.ok).toBe(true);
    for (const payload of sentPayloads) {
      expect(payload).not.toContain('山田太郎');
    }
  });
});
