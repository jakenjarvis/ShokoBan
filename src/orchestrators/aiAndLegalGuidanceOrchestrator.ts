/**
 * 実装: O-04 AiAndLegalGuidanceOrchestrator
 * 参照IF定義書: docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type {
  ByoAiChatMessage,
  ByoAiConnectionTestReport,
  ByoAiInlineImageInput,
  ByoAiProfile,
} from '../adapters/ai/byoAiClient.contract';
import { normalizeEgovCacheKey } from '../adapters/egov/b07EgovLawApiClient';
import {
  EGOV_CACHE_POLICY,
  type EgovCacheEntryKind,
  type EgovCacheEntryRecord,
} from '../adapters/storage/indexedDbVaultStore.contract';
import { aiConsultantToolEngine } from '../domain/ai/aiConsultantToolEngine';
import {
  AI_CASE_LIST_NODES_LIMIT_BOUNDS,
  AI_CASE_SEARCH_LIMIT_BOUNDS,
  AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN,
  type AiSessionVerifiedLawContextInput,
  type AiWriteProposal,
  type ResolvedAiRuntimeSettings,
  type ValidatedAiReadToolCall,
} from '../domain/ai/aiConsultantToolEngine.contract';
import type { Result } from '../domain/common/contracts';
import type {
  CanvasDiffHunk,
  CanvasVisualDiffLine,
  CitationValidationReport,
} from '../domain/document/markdownCanvasDiffEngine.contract';
import type { ChecklistItemEvaluation } from '../domain/legal/disputeProcedureGuideEngine.contract';
import type {
  EgovKeywordSearchHit,
  EgovLawSearchHit,
  LawRevisionSummary,
  NormalizedLawDocument,
} from '../domain/legal/egovLawParser.contract';
import { certifiedMailFormatter as defaultCertifiedMailFormatter } from '../domain/output/certifiedMailFormatter';
import type { ECertifiedMailDraftInput } from '../domain/output/certifiedMailFormatter.contract';
import type { ResidualPiiWarning } from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  AiAnalysisTaskKind,
  AiAndLegalGuidanceOrchestrator,
  AiAndLegalGuidanceOrchestratorDeps,
  AiConsultantHistoryMessage,
  AiConsultantToolExecutionTrace,
  AiConsultantTurnInput,
  AiConsultantTurnOutcome,
  AiInsightModeDescriptor,
  ByoAiAnalysisOutcome,
  ByoAiOcrInput,
  ByoAiOcrOutcome,
  CanonicalAiInsightMode,
  CanvasConversationTurn,
  CompactAiConsultantSessionInput,
  CompactAiConsultantSessionOutcome,
} from './aiAndLegalGuidanceOrchestrator.contract';

const AI_SYSTEM_GUIDANCE_PREFIX =
  'あなたは弁護士法72条を遵守する証拠整理補助ツールです。法的判断や訴訟代理を行わず、事実と推測の分離・客観的整理のみを行ってください。';

export const CANONICAL_AI_INSIGHT_MODES: readonly AiInsightModeDescriptor[] = [
  {
    mode: 'timeline-contradiction',
    order: 1,
    label: '① 時系列・証跡矛盾チェック',
    description: '出来事の日時前後関係や証跡間の食い違い・未整合箇所を客観的に抽出します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】個別事案の法的判断や勝敗予測は行わず、提示された時系列と証跡記述の間の日付・時刻・金額・事実関係の矛盾点と要確認箇所のみを箇条書きで整理してください。',
  },
  {
    mode: 'missing-evidence',
    order: 2,
    label: '② 立証不足・裏付け欠落チェック',
    description:
      '主張や出来事のうち客観証跡（契約書・明細・通知等）が不足している論点を整理します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】法的助言は行わず、事実主張に対して客観資料（契約・送金・履行・催告等）の裏付けが不足している項目と収集検討すべき一般的資料種別を整理してください。',
  },
  {
    mode: 'contract-clause-risk',
    order: 3,
    label: '③ 契約特約・条項リスク確認',
    description:
      '契約書・覚書の特約条項（違約金・管轄合意・解除・原状回復等）の着眼点を抽出します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】契約条項の有効・無効の法的断定は行わず、合意管轄・解除・違約金・原状回復特約など確認優先度の高い条文箇所と事実確認ポイントを客観的に列挙してください。',
  },
  {
    mode: 'uncollected-and-limitation-risk',
    order: 4,
    label: '④ 未回収・消滅時効リスク確認',
    description: '未回収残高・支払期日経過・消滅時効起算点に関する確認事項を整理します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】時効成立の最終的な法的判断は行わず、支払期日・最終取引日・催告記録から見た未回収残高および時効起算点確認のチェックポイントを事実ベースで整理してください。',
  },
  {
    mode: 'opponent-complaint-issues',
    order: 5,
    label: '⑤ 相手方訴状の争点＆認否候補抽出',
    description:
      '相手方の訴状・主張書面から段落ごとの争点と「認める／否認／不知」の整理候補を抽出します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】訴訟代理や答弁方針の断定は行わず、相手方書面の主張事実を段落単位に分解し、事実確認のための争点メモおよび認否（認める・否認・不知）確認チェック表のたたき台を作成してください。',
  },
  {
    mode: 'audio-transcript-draft',
    order: 6,
    label: '⑥ 音声反訳ドラフト整形',
    description:
      '録音書き起こしメモから話者分離・タイムスタンプ付き反訳書ドラフト形式へ整形します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】発言内容の脚色や法的評価を加えず、提供された書き起こし素材を話者ラベル・時刻目安・発言原文ベースの反訳書ドラフト形式へ客観的に整形し、聞き取り不明箇所を明示してください。',
  },
  {
    mode: 'lawyer-consultation-questions',
    order: 7,
    label: '⑦ 整理方針・弁護士相談質問リスト',
    description: '初回30分の弁護士相談を有効活用するための事実要約と確認質問リストを作成します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】自ら法的結論を出さず、弁護士への相談時に持参すべき事実経過サマリと、弁護士に確認すべき質問リストを優先度順に整理してください。',
  },
  {
    mode: 'fact-vs-speculation',
    order: 8,
    label: '⑧ 事実と推測の分離チェック',
    description:
      '記述の中から客観的観測事実・日付金額データと、主観的推測・感情表現を切り分けて一覧化します。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】法的評価や勝敗見込みを述べず、入力文を「客観的事実（裏付け確認対象）」と「推測・意見・評価表現（要書き換え候補）」に明確に二分して箇条書きで整理してください。',
  },
  {
    mode: 'objective-rewrite',
    order: 9,
    label: '⑨ 客観的・冷静表現へのリライト',
    description:
      '感情的・断定的な表現を抑え、裁判所提出書面や催告書に適した事実ベースの客観表現へ整えます。',
    systemPromptDirective:
      '【弁護士法72条遵守・非弁禁止】新たな事実の創作や法的助言を行わず、入力文に含まれる事実関係を保ったまま、感情的・攻撃的な語調を取り除いた客観的かつ簡潔な日本語へリライト案を作成してください。',
  },
];

const CANONICAL_MODE_BY_ID: ReadonlyMap<CanonicalAiInsightMode, AiInsightModeDescriptor> = new Map(
  CANONICAL_AI_INSIGHT_MODES.map((descriptor) => [descriptor.mode, descriptor]),
);

const ALLOWED_TASK_KINDS: ReadonlySet<AiAnalysisTaskKind> = new Set<AiAnalysisTaskKind>([
  'timeline-contradiction',
  'missing-evidence',
  'contract-clause-risk',
  'uncollected-and-limitation-risk',
  'opponent-complaint-issues',
  'audio-transcript-draft',
  'lawyer-consultation-questions',
  'fact-vs-speculation',
  'risk-and-contradiction',
  'objective-rewrite',
  'law-plain-explanation',
]);

function isValidTaskKind(value: unknown): value is AiAnalysisTaskKind {
  return typeof value === 'string' && ALLOWED_TASK_KINDS.has(value as AiAnalysisTaskKind);
}

function isValidConversationHistory(
  history: unknown,
): history is readonly CanvasConversationTurn[] {
  if (!Array.isArray(history)) {
    return false;
  }
  for (const turn of history) {
    if (typeof turn !== 'object' || turn === null) {
      return false;
    }
    const candidate = turn as Record<string, unknown>;
    if (candidate.role !== 'user' && candidate.role !== 'assistant') {
      return false;
    }
    if (typeof candidate.content !== 'string' || candidate.content.trim().length === 0) {
      return false;
    }
    if (typeof candidate.createdAtIso !== 'string' || candidate.createdAtIso.trim().length === 0) {
      return false;
    }
  }
  return true;
}

export function createAiAndLegalGuidanceOrchestrator(
  deps: AiAndLegalGuidanceOrchestratorDeps,
): AiAndLegalGuidanceOrchestrator {
  const toolEngine = deps.aiConsultantToolEngine ?? aiConsultantToolEngine;

  const resolveProfileRuntime = (profile: ByoAiProfile): Result<ResolvedAiRuntimeSettings> =>
    toolEngine.validateAiRuntimeSettings({
      isLocalEndpoint: profile.transport === 'browser-direct-local',
      ...(profile.timeoutSeconds !== undefined ? { timeoutSeconds: profile.timeoutSeconds } : {}),
      ...(profile.temperature !== undefined ? { temperature: profile.temperature } : {}),
      ...(profile.maxTokens !== undefined ? { maxTokens: profile.maxTokens } : {}),
      ...(profile.toolCallMode !== undefined ? { toolCallMode: profile.toolCallMode } : {}),
      ...(profile.maxToolRounds !== undefined ? { maxToolRounds: profile.maxToolRounds } : {}),
      ...(profile.contextWindowMessages !== undefined
        ? { contextWindowMessages: profile.contextWindowMessages }
        : {}),
      ...(profile.customSystemNote !== undefined
        ? { customSystemNote: profile.customSystemNote }
        : {}),
    });

  const makeAbortedError = <T>(): Result<T> => ({
    ok: false,
    error: {
      code: 'ABORTED',
      message: 'ユーザー操作により AI リクエストを中断しました。',
    },
  });

  const evaluateOfflineDisputeChecklist = (
    caseId: string,
  ): Result<{
    readonly items: readonly ChecklistItemEvaluation[];
    readonly missingRequiredCount: number;
    readonly disclaimer: string;
  }> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const evidenceItems = snapshot.existingEvidenceCategories.map((category, idx) => ({
      id: `E-${String(idx + 1).padStart(3, '0')}`,
      title: category,
      category,
      tags: [category],
    }));

    return deps.disputeGuide.evaluateChecklist(snapshot.disputeType, evidenceItems);
  };

  const listCanonicalAiInsightModes = (): readonly AiInsightModeDescriptor[] => [
    ...CANONICAL_AI_INSIGHT_MODES,
  ];

  const isCacheEntryFresh = (entry: EgovCacheEntryRecord, nowMs: number): boolean => {
    const cachedAtMs = Date.parse(entry.cachedAtIso);
    if (Number.isNaN(cachedAtMs)) return false;
    return nowMs - cachedAtMs < entry.ttlMs;
  };

  const searchEgovLaws = async (
    keyword: string,
    options?: { readonly limit?: number; readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly hits: readonly EgovLawSearchHit[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  > => {
    const trimmed = keyword.trim();
    if (!trimmed) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'keyword',
          message: '法令検索語を入力してください。',
        },
      };
    }

    const taskId = `egov-search-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'e-Gov 法令検索を実行中');
    const cacheKey = normalizeEgovCacheKey('title-search', trimmed);
    const nowMs = deps.clock.nowEpochMs();
    const nowIso = deps.clock.nowIso();

    let staleEntry: EgovCacheEntryRecord | null = null;
    if (deps.indexedDbStore.getEgovCacheEntry) {
      const cached = await deps.indexedDbStore.getEgovCacheEntry(cacheKey, nowIso);
      if (cached.ok && cached.value) {
        const fresh = isCacheEntryFresh(cached.value, nowMs);
        staleEntry = cached.value;
        if ((!options?.forceRefresh && fresh) || !deps.context.isOnline()) {
          try {
            const parsedHits = JSON.parse(cached.value.payloadJson) as readonly EgovLawSearchHit[];
            deps.uiFeedback.finishTask(taskId, { ok: true });
            return {
              ok: true,
              value: {
                hits: parsedHits,
                fromOfflineCache: true,
                cachedAtIso: cached.value.cachedAtIso,
                isStale: !fresh,
              },
            };
          } catch {
            staleEntry = null;
          }
        }
      }
    }

    if (!deps.context.isOnline()) {
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: { hits: [], fromOfflineCache: true } };
    }

    const res = await deps.egovApiClient.searchLaws(trimmed, options);
    if (!res.ok) {
      if (staleEntry) {
        try {
          const parsedHits = JSON.parse(staleEntry.payloadJson) as readonly EgovLawSearchHit[];
          deps.uiFeedback.finishTask(taskId, { ok: true });
          return {
            ok: true,
            value: {
              hits: parsedHits,
              fromOfflineCache: true,
              cachedAtIso: staleEntry.cachedAtIso,
              isStale: true,
            },
          };
        } catch {
          staleEntry = null;
        }
      }
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: res.error.message });
      return res;
    }

    if (deps.indexedDbStore.putEgovCacheEntry) {
      await deps.indexedDbStore.putEgovCacheEntry({
        cacheKey,
        kind: 'title-search',
        queryLabel: trimmed,
        payloadJson: JSON.stringify(res.value),
        cachedAtIso: nowIso,
        lastAccessedAtIso: nowIso,
        ttlMs: EGOV_CACHE_POLICY.SEARCH_TTL_MS,
      });
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { hits: res.value, fromOfflineCache: false } };
  };

  const fetchEgovLawDocument = async (
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly document: NormalizedLawDocument;
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  > => {
    const trimmed = lawId.trim();
    if (!trimmed) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'lawId', message: '法令IDを指定してください。' },
      };
    }

    const taskId = `egov-fetch-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'e-Gov 法令本文を取得中');
    const cacheKey = normalizeEgovCacheKey('law-data', trimmed);
    const nowMs = deps.clock.nowEpochMs();
    const nowIso = deps.clock.nowIso();

    let staleEntry: EgovCacheEntryRecord | null = null;
    if (deps.indexedDbStore.getEgovCacheEntry) {
      const cachedEntry = await deps.indexedDbStore.getEgovCacheEntry(cacheKey, nowIso);
      if (cachedEntry.ok && cachedEntry.value) {
        const fresh = isCacheEntryFresh(cachedEntry.value, nowMs);
        staleEntry = cachedEntry.value;
        if ((!options?.forceRefresh && fresh) || !deps.context.isOnline()) {
          try {
            const parsedDoc = JSON.parse(cachedEntry.value.payloadJson) as NormalizedLawDocument;
            deps.uiFeedback.finishTask(taskId, { ok: true });
            return {
              ok: true,
              value: {
                document: parsedDoc,
                fromOfflineCache: true,
                cachedAtIso: cachedEntry.value.cachedAtIso,
                isStale: !fresh,
              },
            };
          } catch {
            staleEntry = null;
          }
        }
      }
    }

    if (!deps.context.isOnline()) {
      const cached = await deps.indexedDbStore.getPublicLawCache(trimmed);
      if (!cached.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: cached.error.message });
        return cached;
      }
      if (!cached.value) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: 'オフラインキャッシュに該当法令がありません。',
        });
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'オフラインキャッシュに該当法令がありません。' },
        };
      }
      try {
        const parsedDoc = JSON.parse(cached.value.normalizedDocumentJson) as NormalizedLawDocument;
        deps.uiFeedback.finishTask(taskId, { ok: true });
        return { ok: true, value: { document: parsedDoc, fromOfflineCache: true } };
      } catch {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: 'キャッシュ法令データの形式が不正です。',
        });
        return {
          ok: false,
          error: { code: 'INVARIANT_VIOLATION', message: 'キャッシュ法令データの形式が不正です。' },
        };
      }
    }

    const fetched = await deps.egovApiClient.fetchLawDocument(trimmed, nowIso);
    if (!fetched.ok) {
      if (staleEntry) {
        try {
          const parsedDoc = JSON.parse(staleEntry.payloadJson) as NormalizedLawDocument;
          deps.uiFeedback.finishTask(taskId, { ok: true });
          return {
            ok: true,
            value: {
              document: parsedDoc,
              fromOfflineCache: true,
              cachedAtIso: staleEntry.cachedAtIso,
              isStale: true,
            },
          };
        } catch {
          staleEntry = null;
        }
      }
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: fetched.error.message });
      return fetched;
    }

    // Store normalized public law document in separate unencrypted cache namespace
    await deps.indexedDbStore.putPublicLawCache({
      lawId: trimmed,
      normalizedDocumentJson: JSON.stringify(fetched.value),
      cachedAtIso: nowIso,
    });
    if (deps.indexedDbStore.putEgovCacheEntry) {
      await deps.indexedDbStore.putEgovCacheEntry({
        cacheKey,
        kind: 'law-data',
        queryLabel: fetched.value.lawTitle || trimmed,
        payloadJson: JSON.stringify(fetched.value),
        cachedAtIso: nowIso,
        lastAccessedAtIso: nowIso,
        ttlMs: EGOV_CACHE_POLICY.DOCUMENT_TTL_MS,
        lawId: fetched.value.lawId,
        lawTitle: fetched.value.lawTitle,
        lawNum: fetched.value.lawNum,
      });
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { document: fetched.value, fromOfflineCache: false } };
  };

  const readCachedLawRevisions = async (
    trimmedLawId: string,
  ): Promise<Result<readonly LawRevisionSummary[] | null>> => {
    const cached = await deps.indexedDbStore.getPublicLawCache(trimmedLawId);
    if (!cached.ok) {
      return cached;
    }
    if (!cached.value) {
      return { ok: true, value: null };
    }
    try {
      const parsedDoc = JSON.parse(cached.value.normalizedDocumentJson) as NormalizedLawDocument;
      return { ok: true, value: parsedDoc.revisionHistory ?? [] };
    } catch {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: 'キャッシュ法令データの形式が不正です。' },
      };
    }
  };

  const fetchEgovLawRevisions = async (
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly revisions: readonly LawRevisionSummary[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  > => {
    const trimmed = typeof lawId === 'string' ? lawId.trim() : '';
    if (!trimmed) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'lawId', message: '法令IDを指定してください。' },
      };
    }

    const taskId = `egov-revisions-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'e-Gov 法令改正履歴を取得中');
    const cacheKey = normalizeEgovCacheKey('law-revisions', trimmed);
    const nowMs = deps.clock.nowEpochMs();
    const nowIso = deps.clock.nowIso();

    let staleEntry: EgovCacheEntryRecord | null = null;
    if (deps.indexedDbStore.getEgovCacheEntry) {
      const cached = await deps.indexedDbStore.getEgovCacheEntry(cacheKey, nowIso);
      if (cached.ok && cached.value) {
        const fresh = isCacheEntryFresh(cached.value, nowMs);
        staleEntry = cached.value;
        if ((!options?.forceRefresh && fresh) || !deps.context.isOnline()) {
          try {
            const parsedRevisions = JSON.parse(
              cached.value.payloadJson,
            ) as readonly LawRevisionSummary[];
            deps.uiFeedback.finishTask(taskId, { ok: true });
            return {
              ok: true,
              value: {
                revisions: parsedRevisions,
                fromOfflineCache: true,
                cachedAtIso: cached.value.cachedAtIso,
                isStale: !fresh,
              },
            };
          } catch {
            staleEntry = null;
          }
        }
      }
    }

    if (!deps.context.isOnline()) {
      const cachedRes = await readCachedLawRevisions(trimmed);
      if (!cachedRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: cachedRes.error.message });
        return cachedRes;
      }
      if (cachedRes.value === null) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: 'オフラインキャッシュに該当法令がありません。',
        });
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'オフラインキャッシュに該当法令がありません。' },
        };
      }
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: { revisions: cachedRes.value, fromOfflineCache: true } };
    }

    if (!deps.egovApiClient.fetchLawRevisions) {
      const cachedRes = await readCachedLawRevisions(trimmed);
      if (!cachedRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: cachedRes.error.message });
        return cachedRes;
      }
      if (cachedRes.value !== null) {
        deps.uiFeedback.finishTask(taskId, { ok: true });
        return { ok: true, value: { revisions: cachedRes.value, fromOfflineCache: true } };
      }
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: 'e-Gov 改正履歴取得クライアントが未提供でキャッシュもありません。',
      });
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message:
            'e-Gov 改正履歴取得ポートが未提供であり、公開キャッシュにも該当法令がありません。',
        },
      };
    }

    const fetched = await deps.egovApiClient.fetchLawRevisions(trimmed);
    if (fetched.ok) {
      if (deps.indexedDbStore.putEgovCacheEntry) {
        await deps.indexedDbStore.putEgovCacheEntry({
          cacheKey,
          kind: 'law-revisions',
          queryLabel: trimmed,
          lawId: trimmed,
          payloadJson: JSON.stringify(fetched.value),
          cachedAtIso: nowIso,
          lastAccessedAtIso: nowIso,
          ttlMs: EGOV_CACHE_POLICY.REVISION_TTL_MS,
        });
      }
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: { revisions: fetched.value, fromOfflineCache: false } };
    }

    if (staleEntry) {
      try {
        const parsedRevisions = JSON.parse(staleEntry.payloadJson) as readonly LawRevisionSummary[];
        deps.uiFeedback.finishTask(taskId, { ok: true });
        return {
          ok: true,
          value: {
            revisions: parsedRevisions,
            fromOfflineCache: true,
            cachedAtIso: staleEntry.cachedAtIso,
            isStale: true,
          },
        };
      } catch {
        staleEntry = null;
      }
    }

    if (fetched.error.code === 'EXTERNAL_IO_ERROR' || fetched.error.code === 'TIMEOUT') {
      const cachedRes = await readCachedLawRevisions(trimmed);
      if (cachedRes.ok && cachedRes.value !== null) {
        deps.uiFeedback.finishTask(taskId, { ok: true });
        return { ok: true, value: { revisions: cachedRes.value, fromOfflineCache: true } };
      }
    }

    deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: fetched.error.message });
    return fetched;
  };

  const runByoAiAnalysis = async (input: {
    readonly caseId: string;
    readonly taskKind: AiAnalysisTaskKind;
    readonly sourceText: string;
    readonly profileId?: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<ByoAiAnalysisOutcome>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    if (!isValidTaskKind(input.taskKind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'taskKind',
          message: '未対応のAI分析タスク種別です。',
        },
      };
    }

    if (typeof input.sourceText !== 'string' || input.sourceText.trim().length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'sourceText',
          message: '分析対象テキストを入力してください。',
        },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(input.caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const canonicalDescriptor = CANONICAL_MODE_BY_ID.get(input.taskKind as CanonicalAiInsightMode);

    // Always tokenize BEFORE deciding fallback or external send (zero real-name leak)
    const tokenized = deps.pseudonymEngine.tokenizeForAiRoundTrip(
      input.sourceText,
      snapshot.pseudonymRules,
    );
    if (!tokenized.ok) {
      return tokenized;
    }

    const profile = deps.context.getAiProfile(input.profileId);
    if (!profile) {
      const fallbackHeader = canonicalDescriptor
        ? `[タスク:${input.taskKind} / ${canonicalDescriptor.label}]\n[指示:${canonicalDescriptor.systemPromptDirective}]`
        : `[タスク:${input.taskKind}]`;
      return {
        ok: true,
        value: {
          kind: 'masked-prompt-fallback',
          maskedPromptForCopy: `${fallbackHeader}\n${tokenized.value.maskedPrompt}`,
          residualPiiWarnings: tokenized.value.residualWarnings,
        },
      };
    }

    if (profile.transport !== 'browser-direct-local') {
      const ssrfCheck = deps.relaySecurity.validateRelayTargetUrl(profile.endpointUrl);
      if (!ssrfCheck.ok) {
        return ssrfCheck;
      }
      if (!deps.context.isExternalAiSendApproved(profile.profileId)) {
        return {
          ok: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '外部AIプロバイダへの送信確認承認が必要です。',
          },
        };
      }
    } else {
      const localCheck = deps.relaySecurity.validateBrowserDirectLocalLlmUrl(profile.endpointUrl);
      if (!localCheck.ok) {
        return localCheck;
      }
    }

    const runtimeRes = resolveProfileRuntime(profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const taskId = `ai-analysis-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'AI気づき分析を実行中');

    const systemInstruction = canonicalDescriptor
      ? `${AI_SYSTEM_GUIDANCE_PREFIX}\n[${canonicalDescriptor.label}] ${canonicalDescriptor.systemPromptDirective}`
      : `${AI_SYSTEM_GUIDANCE_PREFIX} タスク種別: ${input.taskKind}`;

    const aiRes = await deps.byoAiClient.complete({
      profile,
      systemInstruction,
      maskedUserPrompt: tokenized.value.maskedPrompt,
      timeoutMs: runtimeRes.value.timeoutMs,
      temperature: runtimeRes.value.temperature,
      ...(runtimeRes.value.maxTokens !== null ? { maxTokens: runtimeRes.value.maxTokens } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (!aiRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: aiRes.error.message });
      return aiRes;
    }

    const restored = deps.pseudonymEngine.restoreAiTokens(
      aiRes.value.text,
      tokenized.value.tokenToOriginalMap,
    );
    if (!restored.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: restored.error.message });
      return restored;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        kind: 'completed',
        restoredText: restored.value,
        residualPiiWarnings: tokenized.value.residualWarnings,
      },
    };
  };

  const proposeCanvasDiffWithAi = async (input: {
    readonly caseId: string;
    readonly documentId: string;
    readonly instruction: string;
    readonly profileId: string;
    readonly conversationHistory?: readonly CanvasConversationTurn[];
    readonly signal?: AbortSignal;
  }): Promise<
    Result<{
      readonly hunks: readonly CanvasDiffHunk[];
      readonly visualDiffLines: readonly CanvasVisualDiffLine[];
      readonly proposedMarkdown: string;
      readonly citationValidation: CitationValidationReport;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
      readonly updatedConversationHistory: readonly CanvasConversationTurn[];
    }>
  > => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    const trimmedInstruction =
      typeof input.instruction === 'string' ? input.instruction.trim() : '';
    if (trimmedInstruction.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'instruction',
          message: 'Markdown Canvas の推敲指示を入力してください。',
        },
      };
    }

    if (
      input.conversationHistory !== undefined &&
      !isValidConversationHistory(input.conversationHistory)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'conversationHistory',
          message: '対話履歴の形式が不正です。',
        },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(input.caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const baseMarkdown = snapshot.documentsById[input.documentId];
    if (baseMarkdown === undefined) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象文書が見つかりません。' },
      };
    }

    const profile = deps.context.getAiProfile(input.profileId);
    if (!profile) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: '指定されたBYO-AIプロファイルが見つかりません。',
        },
      };
    }

    if (profile.transport !== 'browser-direct-local') {
      const ssrfCheck = deps.relaySecurity.validateRelayTargetUrl(profile.endpointUrl);
      if (!ssrfCheck.ok) {
        return ssrfCheck;
      }
      if (!deps.context.isExternalAiSendApproved(profile.profileId)) {
        return {
          ok: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '外部AIプロバイダへの送信確認承認が必要です。',
          },
        };
      }
    } else {
      const localCheck = deps.relaySecurity.validateBrowserDirectLocalLlmUrl(profile.endpointUrl);
      if (!localCheck.ok) {
        return localCheck;
      }
    }

    const history = input.conversationHistory ?? [];
    const historyBlock =
      history.length > 0
        ? `対話履歴:\n${history.map((turn) => `[${turn.role}] ${turn.content}`).join('\n')}\n\n`
        : '';
    const combinedPayload = `${historyBlock}指示: ${trimmedInstruction}\n\n本文:\n${baseMarkdown}`;

    // Single round-trip tokenization across history + instruction + baseMarkdown
    const tokenized = deps.pseudonymEngine.tokenizeForAiRoundTrip(
      combinedPayload,
      snapshot.pseudonymRules,
    );
    if (!tokenized.ok) {
      return tokenized;
    }

    const runtimeRes = resolveProfileRuntime(profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const taskId = `canvas-diff-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'Markdown Canvas のAI差分提案を生成中');

    const aiRes = await deps.byoAiClient.complete({
      profile,
      systemInstruction: `${AI_SYSTEM_GUIDANCE_PREFIX} タスク種別: objective-rewrite（Markdown Canvas 差分推敲）`,
      maskedUserPrompt: tokenized.value.maskedPrompt,
      timeoutMs: runtimeRes.value.timeoutMs,
      temperature: runtimeRes.value.temperature,
      ...(runtimeRes.value.maxTokens !== null ? { maxTokens: runtimeRes.value.maxTokens } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (!aiRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: aiRes.error.message });
      return aiRes;
    }

    const restored = deps.pseudonymEngine.restoreAiTokens(
      aiRes.value.text,
      tokenized.value.tokenToOriginalMap,
    );
    if (!restored.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: restored.error.message });
      return restored;
    }

    const proposedMarkdown = restored.value;
    const hunksRes = deps.canvasDiffEngine.computeHunks(baseMarkdown, proposedMarkdown);
    if (!hunksRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: hunksRes.error.message });
      return hunksRes;
    }

    const visualLinesRes = deps.canvasDiffEngine.buildVisualDiffLines(
      baseMarkdown,
      hunksRes.value,
      [],
    );
    if (!visualLinesRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: visualLinesRes.error.message,
      });
      return visualLinesRes;
    }

    const citationRes = deps.canvasDiffEngine.validateCitations(
      proposedMarkdown,
      snapshot.existingEntityIds,
    );
    if (!citationRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: citationRes.error.message });
      return citationRes;
    }

    const nowIso = deps.clock.nowIso();
    const assistantSummary = `差分ハンク ${hunksRes.value.length} 件を提案しました（未解決引用 ${citationRes.value.unresolvedRawRefs.length} 件）。`;
    const updatedConversationHistory: readonly CanvasConversationTurn[] = [
      ...history,
      { role: 'user', content: trimmedInstruction, createdAtIso: nowIso },
      { role: 'assistant', content: assistantSummary, createdAtIso: nowIso },
    ];

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        hunks: hunksRes.value,
        visualDiffLines: visualLinesRes.value,
        proposedMarkdown,
        citationValidation: citationRes.value,
        residualPiiWarnings: tokenized.value.residualWarnings,
        updatedConversationHistory,
      },
    };
  };

  const runByoAiOcr = async (input: ByoAiOcrInput): Promise<Result<ByoAiOcrOutcome>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    const caseId = typeof input.caseId === 'string' ? input.caseId.trim() : '';
    const evidenceId = typeof input.evidenceId === 'string' ? input.evidenceId.trim() : '';
    if (caseId.length === 0 || evidenceId.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'caseId および evidenceId は空文字にできません。',
        },
      };
    }

    const source = input.source;
    if (!source || typeof source !== 'object') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'OCR 入力ソースが指定されていません。' },
      };
    }

    let rawPromptBody = '';
    let inlineImage: ByoAiInlineImageInput | undefined;
    const imagePrivacyWarnings: string[] = [];

    if (source.sourceKind === 'text-only') {
      if (typeof source.localDraftText !== 'string' || source.localDraftText.trim().length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            field: 'localDraftText',
            message: 'text-only モードでは localDraftText を入力してください。',
          },
        };
      }
      rawPromptBody = `証跡ID: ${evidenceId}\nローカルOCR下書き:\n${source.localDraftText}`;
    } else if (source.sourceKind === 'image-only') {
      inlineImage = source.inlineImage;
      if (source.imageRedactionState === 'unredacted-original') {
        imagePrivacyWarnings.push(
          '未黒塗り原本画像が OCR 送信対象に指定されています。氏名・口座番号・住所等の写り込みに注意し、必要に応じて黒塗り焼込画像またはローカルLLMを使用してください。',
        );
      }
      rawPromptBody = `証跡ID: ${evidenceId}\n添付された証跡画像から文字・日付・金額・宛名を正確に文字起こししてください。`;
    } else if (source.sourceKind === 'image-and-text') {
      if (typeof source.localDraftText !== 'string' || source.localDraftText.trim().length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            field: 'localDraftText',
            message: 'image-and-text モードでは localDraftText を入力してください。',
          },
        };
      }
      inlineImage = source.inlineImage;
      if (source.imageRedactionState === 'unredacted-original') {
        imagePrivacyWarnings.push(
          '未黒塗り原本画像が OCR 送信対象に指定されています。氏名・口座番号・住所等の写り込みに注意し、必要に応じて黒塗り焼込画像またはローカルLLMを使用してください。',
        );
      }
      rawPromptBody = `証跡ID: ${evidenceId}\n添付画像と以下のローカルOCR下書きを照合し、誤認識を補正した正確な文字起こし本文を出力してください。\n\nローカルOCR下書き:\n${source.localDraftText}`;
    } else {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '未対応の OCR 入力ソース種別です。' },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const tokenized = deps.pseudonymEngine.tokenizeForAiRoundTrip(
      rawPromptBody,
      snapshot.pseudonymRules,
    );
    if (!tokenized.ok) {
      return tokenized;
    }

    const explicitProfileId =
      typeof input.profileId === 'string' && input.profileId.trim().length > 0
        ? input.profileId.trim()
        : undefined;
    const profile = deps.context.getAiProfile(explicitProfileId);
    if (!profile) {
      if (explicitProfileId !== undefined) {
        return {
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: '指定された BYO-AI プロファイルが見つかりません。',
          },
        };
      }
      return {
        ok: true,
        value: {
          kind: 'masked-prompt-fallback',
          maskedPromptForCopy: `[タスク:BYO-AI OCR 文字起こし補正]\n${tokenized.value.maskedPrompt}`,
          residualPiiWarnings: tokenized.value.residualWarnings,
          imagePrivacyWarnings,
        },
      };
    }

    if (profile.transport !== 'browser-direct-local') {
      const ssrfCheck = deps.relaySecurity.validateRelayTargetUrl(profile.endpointUrl);
      if (!ssrfCheck.ok) {
        return ssrfCheck;
      }
      if (!deps.context.isExternalAiSendApproved(profile.profileId)) {
        return {
          ok: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '外部AIプロバイダへの送信確認承認が必要です。',
          },
        };
      }
    } else {
      const localCheck = deps.relaySecurity.validateBrowserDirectLocalLlmUrl(profile.endpointUrl);
      if (!localCheck.ok) {
        return localCheck;
      }
    }

    const runtimeRes = resolveProfileRuntime(profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const taskId = `ai-ocr-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'BYO-AI OCR 補正を実行中');

    const aiRes = await deps.byoAiClient.complete({
      profile,
      systemInstruction: `${AI_SYSTEM_GUIDANCE_PREFIX} 役割: 証跡 OCR テキスト抽出・誤認識補正（法的評価や推測を一切加えず、書面・画像に記載された文字情報のみを忠実に書き起こしてください）。`,
      maskedUserPrompt: tokenized.value.maskedPrompt,
      timeoutMs: runtimeRes.value.timeoutMs,
      temperature: runtimeRes.value.temperature,
      ...(runtimeRes.value.maxTokens !== null ? { maxTokens: runtimeRes.value.maxTokens } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
      ...(inlineImage !== undefined ? { inlineImage } : {}),
    });
    if (!aiRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: aiRes.error.message });
      return aiRes;
    }

    const restored = deps.pseudonymEngine.restoreAiTokens(
      aiRes.value.text,
      tokenized.value.tokenToOriginalMap,
    );
    if (!restored.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: restored.error.message });
      return restored;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        kind: 'completed',
        restoredText: restored.value,
        residualPiiWarnings: tokenized.value.residualWarnings,
        imagePrivacyWarnings,
      },
    };
  };

  const searchEgovLawKeyword = async (
    keyword: string,
    options?: { readonly limit?: number; readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly hits: readonly EgovKeywordSearchHit[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  > => {
    const trimmed = typeof keyword === 'string' ? keyword.trim() : '';
    if (!trimmed) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'keyword',
          message: '条文キーワードを入力してください。',
        },
      };
    }

    const cacheKey = normalizeEgovCacheKey('keyword-search', trimmed);
    const nowMs = deps.clock.nowEpochMs();
    const nowIso = deps.clock.nowIso();
    let staleEntry: EgovCacheEntryRecord | null = null;
    if (deps.indexedDbStore.getEgovCacheEntry) {
      const cached = await deps.indexedDbStore.getEgovCacheEntry(cacheKey, nowIso);
      if (cached.ok && cached.value) {
        const fresh = isCacheEntryFresh(cached.value, nowMs);
        staleEntry = cached.value;
        if ((!options?.forceRefresh && fresh) || !deps.context.isOnline()) {
          try {
            const parsedHits = JSON.parse(
              cached.value.payloadJson,
            ) as readonly EgovKeywordSearchHit[];
            return {
              ok: true,
              value: {
                hits: parsedHits,
                fromOfflineCache: true,
                cachedAtIso: cached.value.cachedAtIso,
                isStale: !fresh,
              },
            };
          } catch {
            staleEntry = null;
          }
        }
      }
    }

    if (!deps.context.isOnline()) {
      return {
        ok: false,
        error: {
          code: 'EXTERNAL_IO_ERROR',
          message: 'e-Gov 条文本文横断検索はオンライン接続時のみ利用できます。',
        },
      };
    }
    if (!deps.egovApiClient.searchLawKeyword) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'e-Gov 条文本文キーワード検索クライアントが未実装です。',
        },
      };
    }

    const taskId = `egov-kw-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'e-Gov 条文本文キーワード検索を実行中');
    const res = await deps.egovApiClient.searchLawKeyword(trimmed, options);
    if (!res.ok) {
      if (staleEntry) {
        try {
          const parsedHits = JSON.parse(staleEntry.payloadJson) as readonly EgovKeywordSearchHit[];
          deps.uiFeedback.finishTask(taskId, { ok: true });
          return {
            ok: true,
            value: {
              hits: parsedHits,
              fromOfflineCache: true,
              cachedAtIso: staleEntry.cachedAtIso,
              isStale: true,
            },
          };
        } catch {
          staleEntry = null;
        }
      }
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: res.error.message });
      return res;
    }

    if (deps.indexedDbStore.putEgovCacheEntry) {
      await deps.indexedDbStore.putEgovCacheEntry({
        cacheKey,
        kind: 'keyword-search',
        queryLabel: trimmed,
        payloadJson: JSON.stringify(res.value),
        cachedAtIso: nowIso,
        lastAccessedAtIso: nowIso,
        ttlMs: EGOV_CACHE_POLICY.SEARCH_TTL_MS,
      });
    }
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { hits: res.value, fromOfflineCache: false } };
  };

  const listEgovCacheEntries = async (
    kind?: EgovCacheEntryKind,
  ): Promise<Result<readonly EgovCacheEntryRecord[]>> =>
    deps.indexedDbStore.listEgovCacheEntries(kind);

  const deleteEgovCacheEntry = async (cacheKey: string): Promise<Result<void>> =>
    deps.indexedDbStore.deleteEgovCacheEntry(cacheKey);

  const clearEgovCache = async (): Promise<Result<void>> => deps.indexedDbStore.clearEgovCache();

  const testByoAiProfileConnection = async (input: {
    readonly profile: ByoAiProfile;
    readonly currentPageProtocol?: 'https:' | 'http:';
    readonly probeTools?: boolean;
    readonly signal?: AbortSignal;
  }): Promise<Result<ByoAiConnectionTestReport>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }
    if (!deps.byoAiClient.testConnection) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'BYO-AI 接続テスト機能が未実装です。',
        },
      };
    }

    const runtimeRes = resolveProfileRuntime(input.profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const taskId = `ai-conn-test-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'BYO-AI 接続診断テストを実行中');
    const res = await deps.byoAiClient.testConnection({
      profile: input.profile,
      timeoutMs: runtimeRes.value.timeoutMs,
      ...(input.currentPageProtocol ? { currentPageProtocol: input.currentPageProtocol } : {}),
      ...(input.probeTools !== undefined ? { probeTools: input.probeTools } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (!res.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: res.error.message });
      return res;
    }
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return res;
  };

  const restoreProposalStrings = (
    proposal: AiWriteProposal,
    tokenMap: Readonly<Record<string, string>>,
  ): AiWriteProposal => {
    const restore = (text: string): string => {
      const res = deps.pseudonymEngine.restoreAiTokens(text, tokenMap);
      return res.ok ? res.value : text;
    };
    const restoreOpt = (text?: string): string | undefined =>
      text !== undefined ? restore(text) : undefined;

    const payload = proposal.payload;
    if (payload.kind === 'create-node') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          title: restore(payload.title),
          ...(payload.description !== undefined
            ? { description: restoreOpt(payload.description) }
            : {}),
          ...(payload.roleLabel !== undefined ? { roleLabel: restoreOpt(payload.roleLabel) } : {}),
          ...(payload.periodNote !== undefined
            ? { periodNote: restoreOpt(payload.periodNote) }
            : {}),
        },
      };
    }
    if (payload.kind === 'create-law-node') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          title: restore(payload.title),
          ...(payload.description !== undefined
            ? { description: restoreOpt(payload.description) }
            : {}),
        },
      };
    }
    if (payload.kind === 'update-node') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          ...(payload.title !== undefined ? { title: restoreOpt(payload.title) } : {}),
          ...(payload.description !== undefined
            ? { description: restoreOpt(payload.description) }
            : {}),
          ...(payload.roleLabel !== undefined ? { roleLabel: restoreOpt(payload.roleLabel) } : {}),
          ...(payload.periodNote !== undefined
            ? { periodNote: restoreOpt(payload.periodNote) }
            : {}),
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'connect-edge') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          ...(payload.label !== undefined ? { label: restoreOpt(payload.label) } : {}),
        },
      };
    }
    if (payload.kind === 'update-case-meta') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          ...(payload.title !== undefined ? { title: restoreOpt(payload.title) } : {}),
          ...(payload.summary !== undefined ? { summary: restoreOpt(payload.summary) } : {}),
          ...(payload.hearingCheatSheet !== undefined
            ? { hearingCheatSheet: restoreOpt(payload.hearingCheatSheet) }
            : {}),
          ...(payload.enforcementMemo !== undefined
            ? { enforcementMemo: restoreOpt(payload.enforcementMemo) }
            : {}),
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'select-court') {
      const nextMemo =
        payload.resolvedCourt.jurisdictionMemo.length > 0
          ? restore(payload.resolvedCourt.jurisdictionMemo)
          : '';
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          selection:
            payload.selection.mode === 'manual'
              ? {
                  ...payload.selection,
                  courtName: restore(payload.selection.courtName),
                  ...(payload.selection.prefecture !== undefined
                    ? { prefecture: restoreOpt(payload.selection.prefecture) }
                    : {}),
                  ...(payload.selection.jurisdictionMemo !== undefined
                    ? { jurisdictionMemo: restoreOpt(payload.selection.jurisdictionMemo) }
                    : {}),
                }
              : {
                  ...payload.selection,
                  presetName: restore(payload.selection.presetName),
                  ...(payload.selection.jurisdictionMemo !== undefined
                    ? { jurisdictionMemo: restoreOpt(payload.selection.jurisdictionMemo) }
                    : {}),
                },
          resolvedCourt: {
            ...payload.resolvedCourt,
            courtName: restore(payload.resolvedCourt.courtName),
            prefecture: restore(payload.resolvedCourt.prefecture),
            jurisdictionMemo: nextMemo,
          },
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'draft-paper-certified-mail') {
      const restoredText = restore(payload.draftText);
      const formatter = deps.certifiedMailFormatter ?? defaultCertifiedMailFormatter;
      const recomputed = formatter.formatCertifiedMail(restoredText, {
        maxCharsPerLine: payload.maxCharsPerLine,
        maxLinesPerPage: payload.maxLinesPerPage,
      });
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          draftText: restoredText,
          ...(recomputed.ok
            ? {
                totalPages: recomputed.value.totalPages,
                totalCharacters: recomputed.value.totalCharacters,
                warnings: recomputed.value.warnings,
              }
            : {}),
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'draft-e-certified-mail') {
      const restoredDraft: ECertifiedMailDraftInput = {
        ...payload.draft,
        title: restore(payload.draft.title),
        ...(payload.draft.documentDateText !== undefined
          ? { documentDateText: restoreOpt(payload.draft.documentDateText) }
          : {}),
        sender: {
          name: restore(payload.draft.sender.name),
          address: restore(payload.draft.sender.address),
        },
        recipient: {
          name: restore(payload.draft.recipient.name),
          address: restore(payload.draft.recipient.address),
        },
        bodyText: restore(payload.draft.bodyText),
      };
      const formatter = deps.certifiedMailFormatter ?? defaultCertifiedMailFormatter;
      const recomputed = formatter.evaluateECertifiedMail(restoredDraft);
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          draft: restoredDraft,
          ...(recomputed.ok ? { compliancePlan: recomputed.value } : {}),
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'upsert-pseudonym-rule') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          realValue: restore(payload.realValue),
          aliasValue: restore(payload.aliasValue),
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'soft-delete-node') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'disconnect-edge') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          reason: restore(payload.reason),
        },
      };
    }
    if (payload.kind === 'update-edge') {
      return {
        ...proposal,
        summary: restore(proposal.summary),
        payload: {
          ...payload,
          ...(payload.label !== undefined ? { label: restoreOpt(payload.label) } : {}),
          reason: restore(payload.reason),
        },
      };
    }
    return {
      ...proposal,
      summary: restore(proposal.summary),
      payload: {
        ...payload,
        ...(payload.title !== undefined ? { title: restoreOpt(payload.title) } : {}),
        ...(payload.groupKey !== undefined ? { groupKey: restoreOpt(payload.groupKey) } : {}),
        reason: restore(payload.reason),
      },
    };
  };

  const executeReadTool = async (
    call: ValidatedAiReadToolCall,
    input: AiConsultantTurnInput,
    verifiedLawIds: Set<string>,
    verifiedLawContexts: AiSessionVerifiedLawContextInput[],
  ): Promise<{ readonly ok: boolean; readonly summary: string; readonly payload: string }> => {
    const pushVerifiedContext = (ctx: AiSessionVerifiedLawContextInput): void => {
      const existingIdx = verifiedLawContexts.findIndex(
        (item) => item.lawId === ctx.lawId && item.articleNum === ctx.articleNum,
      );
      if (existingIdx >= 0) {
        verifiedLawContexts[existingIdx] = ctx;
      } else {
        verifiedLawContexts.push(ctx);
      }
    };
    const readSnapshot = input.caseReadSnapshot;
    switch (call.toolName) {
      case 'case_get_summary': {
        const data = readSnapshot?.summaryJson ?? { notice: '事案スナップショット未指定' };
        return { ok: true, summary: '事案サマリ取得', payload: JSON.stringify(data) };
      }
      case 'case_list_nodes': {
        const offset = call.args.offset ?? 0;
        const limit = call.args.limit ?? AI_CASE_LIST_NODES_LIMIT_BOUNDS.defaultValue;
        const rawNodes = readSnapshot?.listNodes(call.args.nodeKind, { offset, limit }) ?? [];
        const isUnsliced = rawNodes.length > limit;
        const nodes = isUnsliced ? rawNodes.slice(offset, offset + limit) : rawNodes;
        const totalCount = rawNodes.length;
        const truncated = isUnsliced ? offset + nodes.length < totalCount : nodes.length >= limit;
        return {
          ok: true,
          summary: `ノード一覧取得（${nodes.length} 件 / offset=${offset}）`,
          payload: JSON.stringify({
            nodes,
            totalCount,
            offset,
            limit,
            truncated,
          }),
        };
      }
      case 'case_list_edges': {
        const edges =
          readSnapshot?.listEdges?.({
            ...(call.args.nodeId ? { nodeId: call.args.nodeId } : {}),
            ...(call.args.edgeType ? { edgeType: call.args.edgeType } : {}),
            limit: call.args.limit,
          }) ?? (readSnapshot?.existingEdges ?? []).slice(0, call.args.limit);
        return {
          ok: true,
          summary: `エッジ一覧取得（${edges.length} 件）`,
          payload: JSON.stringify(edges),
        };
      }
      case 'case_get_node_detail': {
        const detail = readSnapshot?.getNodeDetail(call.args.nodeOrRefId) ?? null;
        return detail
          ? {
              ok: true,
              summary: `ノード詳細取得（${call.args.nodeOrRefId}）`,
              payload: JSON.stringify(detail),
            }
          : {
              ok: false,
              summary: `ノード未検出（${call.args.nodeOrRefId}）`,
              payload: JSON.stringify({ error: 'NOT_FOUND', id: call.args.nodeOrRefId }),
            };
      }
      case 'case_search': {
        const limit = call.args.limit ?? AI_CASE_SEARCH_LIMIT_BOUNDS.defaultValue;
        const rawMatches = readSnapshot?.searchCase(call.args.query, limit) ?? [];
        const isUnsliced = rawMatches.length > limit;
        const hits = isUnsliced ? rawMatches.slice(0, limit) : rawMatches;
        const totalCount = rawMatches.length;
        const truncated = isUnsliced ? hits.length < totalCount : hits.length >= limit;
        return {
          ok: true,
          summary: `事案検索「${call.args.query}」（${hits.length} 件）`,
          payload: JSON.stringify({
            hits,
            totalCount,
            limit,
            truncated,
          }),
        };
      }
      case 'case_get_submission_and_settings': {
        const data = readSnapshot?.getSubmissionAndSettings?.() ?? {
          notice: '提出・設定スナップショット未指定',
        };
        return {
          ok: true,
          summary: '提出設定・仮名辞書・証跡整理メタ取得',
          payload: JSON.stringify(data),
        };
      }
      case 'court_search_presets': {
        const hits = deps.disputeGuide
          .searchCourts({
            query: call.args.query,
            kind: call.args.kind,
            prefecture: call.args.prefecture,
          })
          .slice(0, call.args.limit);
        return {
          ok: true,
          summary: `裁判所プリセット検索（${hits.length} 件）`,
          payload: JSON.stringify(hits),
        };
      }
      case 'egov_search_laws_by_title': {
        const res = await searchEgovLaws(call.args.keyword);
        if (!res.ok) {
          return {
            ok: false,
            summary: `e-Gov 法令名検索失敗: ${res.error.message}`,
            payload: JSON.stringify({ error: res.error.code, message: res.error.message }),
          };
        }
        const limited = res.value.hits.slice(0, call.args.limit);
        for (const hit of limited) {
          verifiedLawIds.add(hit.lawId);
          pushVerifiedContext({
            lawId: hit.lawId,
            lawTitle: hit.lawTitle,
            lawNum: hit.lawNum,
            excerpt: `${hit.lawTitle}（${hit.lawNum}）`,
          });
        }
        return {
          ok: true,
          summary: `e-Gov 法令名検索「${call.args.keyword}」（${limited.length} 件）`,
          payload: JSON.stringify(limited),
        };
      }
      case 'egov_search_law_keyword': {
        const res = await searchEgovLawKeyword(call.args.keyword, { limit: call.args.limit });
        if (!res.ok) {
          return {
            ok: false,
            summary: `e-Gov 条文検索失敗: ${res.error.message}`,
            payload: JSON.stringify({ error: res.error.code, message: res.error.message }),
          };
        }
        for (const hit of res.value.hits) {
          verifiedLawIds.add(hit.lawId);
          const firstSnippet = hit.snippets[0];
          pushVerifiedContext({
            lawId: hit.lawId,
            lawTitle: hit.lawTitle,
            lawNum: hit.lawNum,
            excerpt: firstSnippet ? firstSnippet.text : `${hit.lawTitle}（${hit.lawNum}）`,
          });
        }
        return {
          ok: true,
          summary: `e-Gov 条文検索「${call.args.keyword}」（${res.value.hits.length} 件）`,
          payload: JSON.stringify(res.value.hits),
        };
      }
      case 'egov_get_law_articles': {
        const docRes = await fetchEgovLawDocument(call.args.lawId);
        if (!docRes.ok) {
          return {
            ok: false,
            summary: `e-Gov 条文取得失敗: ${docRes.error.message}`,
            payload: JSON.stringify({ error: docRes.error.code, message: docRes.error.message }),
          };
        }
        const extractRes = deps.egovLawParser.extractArticles(docRes.value.document, {
          ...(call.args.articleNums ? { articleNums: call.args.articleNums } : {}),
          ...(call.args.keyword ? { keyword: call.args.keyword } : {}),
          maxArticles: call.args.maxArticles,
        });
        if (!extractRes.ok) {
          return {
            ok: false,
            summary: `条文抽出失敗: ${extractRes.error.message}`,
            payload: JSON.stringify({
              error: extractRes.error.code,
              message: extractRes.error.message,
            }),
          };
        }
        verifiedLawIds.add(docRes.value.document.lawId);
        for (const art of extractRes.value.slice(0, 3)) {
          const paraText = art.paragraphs.map((p) => p.text).join(' ');
          pushVerifiedContext({
            lawId: docRes.value.document.lawId,
            lawTitle: docRes.value.document.lawTitle,
            lawNum: docRes.value.document.lawNum,
            articleNum: art.articleNum,
            excerpt: paraText.slice(0, 240),
          });
        }
        if (extractRes.value.length === 0) {
          pushVerifiedContext({
            lawId: docRes.value.document.lawId,
            lawTitle: docRes.value.document.lawTitle,
            lawNum: docRes.value.document.lawNum,
            excerpt: `${docRes.value.document.lawTitle}（${docRes.value.document.lawNum}）`,
          });
        }
        return {
          ok: true,
          summary: `e-Gov 条文抽出（${docRes.value.document.lawTitle}・${extractRes.value.length} 条）`,
          payload: JSON.stringify({
            lawId: docRes.value.document.lawId,
            lawNum: docRes.value.document.lawNum,
            lawTitle: docRes.value.document.lawTitle,
            officialAttribution: docRes.value.document.officialAttribution,
            fromOfflineCache: docRes.value.fromOfflineCache,
            articles: extractRes.value,
          }),
        };
      }
      case 'egov_get_law_revisions': {
        const revRes = await fetchEgovLawRevisions(call.args.lawId);
        if (!revRes.ok) {
          return {
            ok: false,
            summary: `e-Gov 改正履歴取得失敗: ${revRes.error.message}`,
            payload: JSON.stringify({
              error: revRes.error.code,
              message: revRes.error.message,
            }),
          };
        }
        verifiedLawIds.add(call.args.lawId);
        return {
          ok: true,
          summary: `e-Gov 改正履歴取得（${call.args.lawId}・${revRes.value.revisions.length} 件）`,
          payload: JSON.stringify(revRes.value),
        };
      }
      case 'chat_list_sessions': {
        if (!readSnapshot?.listChatSessions) {
          return {
            ok: false,
            summary: '過去チャット一覧コールバックが未設定です。',
            payload: JSON.stringify({ error: 'UNAVAILABLE', message: 'listChatSessions 未設定' }),
          };
        }
        const sessions = readSnapshot.listChatSessions(call.args.limit);
        return {
          ok: true,
          summary: `過去チャットセッション一覧取得（${sessions.length} 件）`,
          payload: JSON.stringify(sessions),
        };
      }
      case 'chat_search_logs': {
        if (!readSnapshot?.searchChatLogs) {
          return {
            ok: false,
            summary: '過去チャット検索コールバックが未設定です。',
            payload: JSON.stringify({ error: 'UNAVAILABLE', message: 'searchChatLogs 未設定' }),
          };
        }
        const hits = readSnapshot.searchChatLogs(
          call.args.query,
          call.args.sessionId,
          call.args.limit,
        );
        return {
          ok: true,
          summary: `過去チャット検索「${call.args.query}」（${hits.length} 件）`,
          payload: JSON.stringify(hits),
        };
      }
      case 'chat_get_session_messages': {
        if (!readSnapshot?.getChatSessionMessages) {
          return {
            ok: false,
            summary: '過去チャット履歴取得コールバックが未設定です。',
            payload: JSON.stringify({
              error: 'UNAVAILABLE',
              message: 'getChatSessionMessages 未設定',
            }),
          };
        }
        const slice = readSnapshot.getChatSessionMessages(
          call.args.sessionId,
          call.args.offset,
          call.args.limit,
        );
        return slice
          ? {
              ok: true,
              summary: `過去チャット履歴取得（${call.args.sessionId ?? 'current'}）`,
              payload: JSON.stringify(slice),
            }
          : {
              ok: false,
              summary: `対象チャットセッション未検出（${call.args.sessionId ?? 'current'}）`,
              payload: JSON.stringify({
                error: 'NOT_FOUND',
                sessionId: call.args.sessionId ?? null,
              }),
            };
      }
      case 'app_search_help': {
        const searchRes = toolEngine.searchShokobanHelpTopics({
          query: call.args.query,
          ...(call.args.category ? { category: call.args.category } : {}),
          ...(call.args.limit !== undefined ? { limit: call.args.limit } : {}),
        });
        if (!searchRes.ok) {
          return {
            ok: false,
            summary: `証拠番公式ヘルプ検索失敗: ${searchRes.error.message}`,
            payload: JSON.stringify({
              error: searchRes.error.code,
              message: searchRes.error.message,
            }),
          };
        }
        return {
          ok: true,
          summary: `証拠番公式ヘルプ検索「${call.args.query}」（${searchRes.value.length} 件）`,
          payload: JSON.stringify(searchRes.value),
        };
      }
      case 'app_get_help_topic': {
        const topicRes = toolEngine.getShokobanHelpTopic(call.args.topicId);
        if (!topicRes.ok) {
          return {
            ok: false,
            summary: `証拠番公式ヘルプ未検出（${call.args.topicId}）`,
            payload: JSON.stringify({
              error: topicRes.error.code,
              topicId: call.args.topicId,
              message: topicRes.error.message,
            }),
          };
        }
        return {
          ok: true,
          summary: `証拠番公式ヘルプ取得（${topicRes.value.title}）`,
          payload: JSON.stringify(topicRes.value),
        };
      }
    }
  };

  const runAiConsultantTurn = async (
    input: AiConsultantTurnInput,
  ): Promise<Result<AiConsultantTurnOutcome>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    const caseId = typeof input.caseId === 'string' ? input.caseId.trim() : '';
    const userMessage = typeof input.userMessage === 'string' ? input.userMessage.trim() : '';
    if (caseId.length === 0 || userMessage.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'caseId および userMessage は必須です。',
        },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const profile = deps.context.getAiProfile(input.profileId);
    if (!profile) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'BYO-AI プロファイルが登録されていません。' },
      };
    }

    if (!deps.byoAiClient.completeChat) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '対話型 AI クライアント（completeChat）が未実装です。',
        },
      };
    }

    const isCloud = profile.transport !== 'browser-direct-local';
    if (isCloud) {
      const ssrfCheck = deps.relaySecurity.validateRelayTargetUrl(profile.endpointUrl);
      if (!ssrfCheck.ok) return ssrfCheck;
      if (!deps.context.isExternalAiSendApproved(profile.profileId)) {
        return {
          ok: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '外部AIプロバイダへの送信確認承認が必要です。',
          },
        };
      }
    } else {
      const localCheck = deps.relaySecurity.validateBrowserDirectLocalLlmUrl(profile.endpointUrl);
      if (!localCheck.ok) return localCheck;
    }

    const runtimeRes = resolveProfileRuntime(profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    const runtime = runtimeRes.value;

    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const pseudonymized = isCloud ? true : (input.pseudonymizeBeforeSend ?? true);
    const tokenToOriginal: Record<string, string> = {};
    const residualPiiWarnings: ResidualPiiWarning[] = [];

    const maskText = (raw: string): Result<string> => {
      if (!pseudonymized) return { ok: true, value: raw };
      const res = deps.pseudonymEngine.tokenizeForAiRoundTrip(raw, snapshot.pseudonymRules);
      if (!res.ok) return res;
      for (const [token, original] of Object.entries(res.value.tokenToOriginalMap)) {
        tokenToOriginal[token] = original;
      }
      for (const warning of res.value.residualWarnings) {
        residualPiiWarnings.push(warning);
      }
      return { ok: true, value: res.value.maskedPrompt };
    };

    const effectiveToolCallMode = toolEngine.resolveEffectiveToolCallMode({
      provider: profile.provider,
      configuredMode: runtime.toolCallMode,
      ...(input.forceJsonFallback ? { forceJsonFallback: true } : {}),
    });
    let usedFallbackProtocol = effectiveToolCallMode === 'json-fallback';
    const promptRes = toolEngine.buildConsultantSystemPrompt({
      caseTitle: input.caseReadSnapshot?.caseTitle ?? caseId,
      disputeTypeLabel: input.caseReadSnapshot?.disputeTypeLabel ?? snapshot.disputeType,
      toolMode: usedFallbackProtocol ? 'json-fallback' : 'native-tools',
      ...(input.presetId ? { presetId: input.presetId } : {}),
      ...(input.selectedNodeSummary ? { selectedNodeSummary: input.selectedNodeSummary } : {}),
      ...(input.handoffSummary ? { handoffSummary: input.handoffSummary } : {}),
      ...(input.sessionLengthState ? { sessionLengthState: input.sessionLengthState } : {}),
      ...(input.verifiedLawContexts && input.verifiedLawContexts.length > 0
        ? { verifiedLawContexts: input.verifiedLawContexts }
        : {}),
      ...(runtime.customSystemNote.length > 0
        ? { customSystemNote: runtime.customSystemNote }
        : {}),
      pseudonymizedSession: pseudonymized,
    });
    if (!promptRes.ok) return promptRes;

    const maskedSystem = maskText(promptRes.value);
    if (!maskedSystem.ok) return maskedSystem;

    const history = input.conversationHistory ?? [];
    const slicedHistory = history.slice(-runtime.contextWindowMessages);
    const messages: ByoAiChatMessage[] = [{ role: 'system', content: maskedSystem.value }];
    for (const turn of slicedHistory) {
      const maskedTurn = maskText(turn.content);
      if (!maskedTurn.ok) return maskedTurn;
      messages.push({ role: turn.role, content: maskedTurn.value });
    }
    const maskedUser = maskText(userMessage);
    if (!maskedUser.ok) return maskedUser;
    messages.push({ role: 'user', content: maskedUser.value });

    const nativeToolSpecs = toolEngine.listToolDefinitions().map((def) => ({
      name: def.name,
      description: def.description,
      parameters: def.parametersJsonSchema,
    }));

    const toolTrace: AiConsultantToolExecutionTrace[] = [];
    const pendingProposals: AiWriteProposal[] = [];
    const verifiedLawIds = new Set<string>(
      (input.verifiedLawContexts ?? []).map((ctx) => ctx.lawId),
    );
    const verifiedLawContexts: AiSessionVerifiedLawContextInput[] = [
      ...(input.verifiedLawContexts ?? []),
    ];
    const existingNodeIds = input.caseReadSnapshot?.existingNodeIds;
    const existingEdges = input.caseReadSnapshot?.existingEdges;
    const turnTempIds = new Set<string>();
    const turnTempActorIds = new Set<string>();
    const TEMP_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;
    let executedRounds = 0;
    let softDeleteProposalCount = 0;
    let finalAssistantText = '';
    let lastTruncatedByTokenLimit = false;
    let usedDeterministicSynthesisFallback = false;

    const taskId = `ai-consultant-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'AI相談・ツール連携を実行中');

    const restoreLiveText = (text: string): string => {
      if (!pseudonymized || Object.keys(tokenToOriginal).length === 0) {
        return text;
      }
      const restored = deps.pseudonymEngine.restoreAiTokens(text, tokenToOriginal);
      return restored.ok ? restored.value : text;
    };

    const restoreRawArgsForActivity = (rawArgs: unknown): unknown => {
      if (!pseudonymized || Object.keys(tokenToOriginal).length === 0) {
        return rawArgs;
      }
      if (typeof rawArgs === 'string') {
        return restoreLiveText(rawArgs);
      }
      if (rawArgs && typeof rawArgs === 'object') {
        try {
          return JSON.parse(restoreLiveText(JSON.stringify(rawArgs)));
        } catch {
          return rawArgs;
        }
      }
      return rawArgs;
    };

    const emitLiveToolActivity = (
      callId: string,
      toolName: string,
      rawArgs: unknown,
      phase: 'started' | 'completed' | 'rejected',
      roundIndex: number,
    ): void => {
      if (!input.onToolActivity) return;
      const restoredArgs = restoreRawArgsForActivity(rawArgs);
      const formatted = toolEngine.formatLiveToolActivityMessage({
        toolName: toolName as AiConsultantToolExecutionTrace['toolName'],
        rawArguments: restoredArgs,
        phase,
      });
      const displayMessage = restoreLiveText(formatted.displayMessage);
      const keyword =
        formatted.keyword !== undefined ? restoreLiveText(formatted.keyword) : undefined;
      let ignoredUiCallbackErrors = 0;
      try {
        input.onToolActivity({
          callId,
          toolName: toolName as AiConsultantToolExecutionTrace['toolName'],
          phase,
          displayMessage,
          ...(keyword !== undefined ? { keyword } : {}),
          round: roundIndex + 1,
        });
      } catch {
        ignoredUiCallbackErrors += 1;
      }
      void ignoredUiCallbackErrors;
    };

    for (let round = 0; round < runtime.maxToolRounds; round += 1) {
      executedRounds += 1;
      if (input.signal?.aborted) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: 'ユーザー操作により AI リクエストを中断しました。',
        });
        return makeAbortedError();
      }
      const chatRes = await deps.byoAiClient.completeChat({
        profile,
        messages,
        timeoutMs: runtime.timeoutMs,
        temperature: runtime.temperature,
        ...(runtime.maxTokens !== null ? { maxTokens: runtime.maxTokens } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
        ...(usedFallbackProtocol ? {} : { tools: nativeToolSpecs }),
      });
      if (!chatRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: chatRes.error.message });
        return chatRes;
      }

      let rawCalls: Array<{ id: string; name: string; rawArgs: unknown }> = [];
      let roundVisibleText = chatRes.value.text;

      if (chatRes.value.toolCalls.length > 0) {
        rawCalls = chatRes.value.toolCalls.map((call) => ({
          id: call.id,
          name: call.name,
          rawArgs: call.rawArgumentsJson,
        }));
      } else if (
        usedFallbackProtocol ||
        (runtime.toolCallMode === 'auto' && !chatRes.value.nativeToolsSupported)
      ) {
        usedFallbackProtocol = true;
        const parsedFallback = toolEngine.parseFallbackToolCalls(chatRes.value.text);
        if (parsedFallback.ok && parsedFallback.value.toolCalls.length > 0) {
          roundVisibleText = parsedFallback.value.visibleText;
          rawCalls = parsedFallback.value.toolCalls.map((call, idx) => ({
            id: `fb-${round + 1}-${idx + 1}`,
            name: call.name,
            rawArgs: call.arguments,
          }));
        }
      }

      if (chatRes.value.truncatedByTokenLimit) {
        lastTruncatedByTokenLimit = true;
      }
      if (roundVisibleText.trim().length > 0) {
        finalAssistantText = roundVisibleText;
      }

      if (rawCalls.length === 0) {
        break;
      }

      messages.push({
        role: 'assistant',
        content: roundVisibleText,
        ...(!usedFallbackProtocol && chatRes.value.toolCalls.length > 0
          ? { toolCalls: chatRes.value.toolCalls }
          : {}),
      });

      const duplicateTempCallIds = new Set<string>();
      const roundTempIds = new Set<string>(turnTempIds);
      const roundTempActorIds = new Set<string>(turnTempActorIds);
      const seenTempIdsThisRound = new Set<string>();
      for (const call of rawCalls) {
        if (call.name !== 'propose_create_node' && call.name !== 'propose_create_law_node') {
          continue;
        }
        let parsed: Record<string, unknown> | null = null;
        if (typeof call.rawArgs === 'string') {
          try {
            const tmp = JSON.parse(call.rawArgs);
            if (tmp && typeof tmp === 'object' && !Array.isArray(tmp)) {
              parsed = tmp as Record<string, unknown>;
            }
          } catch {
            parsed = null;
          }
        } else if (
          call.rawArgs &&
          typeof call.rawArgs === 'object' &&
          !Array.isArray(call.rawArgs)
        ) {
          parsed = call.rawArgs as Record<string, unknown>;
        }
        if (!parsed || typeof parsed.tempId !== 'string') continue;
        const candidateTempId = parsed.tempId.trim();
        if (!TEMP_ID_PATTERN.test(candidateTempId)) continue;
        if (seenTempIdsThisRound.has(candidateTempId) || turnTempIds.has(candidateTempId)) {
          duplicateTempCallIds.add(call.id);
          continue;
        }
        seenTempIdsThisRound.add(candidateTempId);
        roundTempIds.add(candidateTempId);
        if (call.name === 'propose_create_node' && parsed.nodeKind === 'actor') {
          roundTempActorIds.add(candidateTempId);
        }
      }

      for (const call of rawCalls) {
        if (duplicateTempCallIds.has(call.id)) {
          const dupMsg = '同一ターン内で重複する tempId が指定されたため拒否しました。';
          emitLiveToolActivity(call.id, call.name, call.rawArgs, 'rejected', round);
          toolTrace.push({
            callId: call.id,
            toolName: call.name as AiConsultantToolExecutionTrace['toolName'],
            status: 'rejected',
            summary: dupMsg,
          });
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            toolName: call.name,
            content: JSON.stringify({
              status: 'rejected',
              code: 'INVALID_INPUT',
              message: dupMsg,
            }),
          });
          continue;
        }
        const validated = toolEngine.validateToolCallAndBuildProposal({
          callId: call.id,
          toolName: call.name,
          rawArguments: call.rawArgs,
          ...(existingNodeIds ? { existingNodeIds } : {}),
          ...(input.caseReadSnapshot?.existingEvidenceIds
            ? { existingEvidenceIds: input.caseReadSnapshot.existingEvidenceIds }
            : {}),
          ...(existingEdges ? { existingEdges } : {}),
          pendingTempIds: roundTempIds,
          pendingTempActorIds: roundTempActorIds,
        });

        if (!validated.ok) {
          emitLiveToolActivity(call.id, call.name, call.rawArgs, 'rejected', round);
          toolTrace.push({
            callId: call.id,
            toolName: call.name as AiConsultantToolExecutionTrace['toolName'],
            status: 'rejected',
            summary: validated.error.message,
          });
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            toolName: call.name,
            content: JSON.stringify({
              status: 'rejected',
              code: validated.error.code,
              message: validated.error.message,
            }),
          });
          continue;
        }

        if (validated.value.kind === 'read') {
          emitLiveToolActivity(call.id, validated.value.toolName, call.rawArgs, 'started', round);
          const readRes = await executeReadTool(
            validated.value,
            input,
            verifiedLawIds,
            verifiedLawContexts,
          );
          emitLiveToolActivity(
            call.id,
            validated.value.toolName,
            call.rawArgs,
            readRes.ok ? 'completed' : 'rejected',
            round,
          );
          const maskedPayload = maskText(readRes.payload);
          if (!maskedPayload.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: maskedPayload.error.message,
            });
            return maskedPayload;
          }
          const trimmedForLlm = toolEngine.trimToolResultForLlmContext(maskedPayload.value);
          toolTrace.push({
            callId: call.id,
            toolName: validated.value.toolName,
            status: readRes.ok ? 'executed' : 'rejected',
            summary: readRes.summary,
          });
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            toolName: validated.value.toolName,
            content: trimmedForLlm.text,
          });
        } else {
          if (validated.value.proposal.safetyTier === 'destructive-soft-delete') {
            if (softDeleteProposalCount >= AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN) {
              const limitMessage = `1ターンあたりの削除・解除提案の上限（${AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN} 件）を超過したため拒否しました。`;
              emitLiveToolActivity(
                call.id,
                validated.value.proposal.toolName,
                call.rawArgs,
                'rejected',
                round,
              );
              toolTrace.push({
                callId: call.id,
                toolName: validated.value.proposal.toolName,
                status: 'rejected',
                summary: limitMessage,
              });
              messages.push({
                role: 'tool',
                toolCallId: call.id,
                toolName: validated.value.proposal.toolName,
                content: JSON.stringify({
                  status: 'rejected',
                  code: 'INVARIANT_VIOLATION',
                  message: limitMessage,
                }),
              });
              continue;
            }
            softDeleteProposalCount += 1;
          }
          emitLiveToolActivity(
            call.id,
            validated.value.proposal.toolName,
            call.rawArgs,
            'started',
            round,
          );
          pendingProposals.push(validated.value.proposal);
          if (
            (validated.value.proposal.payload.kind === 'create-node' ||
              validated.value.proposal.payload.kind === 'create-law-node') &&
            validated.value.proposal.payload.tempId
          ) {
            const tid = validated.value.proposal.payload.tempId;
            turnTempIds.add(tid);
            if (
              validated.value.proposal.payload.kind === 'create-node' &&
              validated.value.proposal.payload.nodeKind === 'actor'
            ) {
              turnTempActorIds.add(tid);
            }
          }
          emitLiveToolActivity(
            call.id,
            validated.value.proposal.toolName,
            call.rawArgs,
            'completed',
            round,
          );
          toolTrace.push({
            callId: call.id,
            toolName: validated.value.proposal.toolName,
            status: 'proposed',
            summary: validated.value.proposal.summary,
          });
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            toolName: validated.value.proposal.toolName,
            content: JSON.stringify({
              status: 'proposed',
              proposalId: validated.value.proposal.proposalId,
              summary: validated.value.proposal.summary,
            }),
          });
        }
      }
    }

    if (
      toolTrace.length > 0 &&
      (finalAssistantText.trim().length === 0 || lastTruncatedByTokenLimit)
    ) {
      const synthMessages: ByoAiChatMessage[] = [
        ...messages,
        {
          role: 'user',
          content:
            'これまでに取得したツール結果をもとに、ツールを呼ばずに利用者向けの分かりやすい日本語回答を簡潔にまとめてください。',
        },
      ];
      const synthRes = await deps.byoAiClient.completeChat({
        profile,
        messages: synthMessages,
        timeoutMs: runtime.timeoutMs,
        temperature: runtime.temperature,
        ...(runtime.maxTokens !== null ? { maxTokens: runtime.maxTokens } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      });
      if (
        synthRes.ok &&
        synthRes.value.text.trim().length > 0 &&
        !synthRes.value.truncatedByTokenLimit
      ) {
        finalAssistantText = synthRes.value.text;
      } else {
        usedDeterministicSynthesisFallback = true;
        finalAssistantText = toolEngine.buildDeterministicToolSynthesisFallback({
          userPrompt: userMessage,
          executedToolSummaries: toolTrace.map((t) => ({
            toolName: t.toolName,
            summary: t.summary,
          })),
          proposals: pendingProposals,
          truncatedByTokenLimit:
            lastTruncatedByTokenLimit ||
            Boolean(synthRes.ok && synthRes.value.truncatedByTokenLimit),
          reachedMaxToolRounds: executedRounds >= runtime.maxToolRounds,
        });
      }
    }

    const restoredAssistant = deps.pseudonymEngine.restoreAiTokens(
      finalAssistantText,
      tokenToOriginal,
    );
    const assistantText =
      restoredAssistant.ok && restoredAssistant.value.trim().length > 0
        ? restoredAssistant.value
        : pendingProposals.length > 0
          ? `ツール実行を完了し、${pendingProposals.length} 件の更新提案を作成しました。内容を確認してください。`
          : 'ツール実行回数の上限に到達したため処理を区切りました。必要に応じて続けて質問してください。';

    const restoredProposals = pendingProposals.map((proposal) =>
      restoreProposalStrings(proposal, tokenToOriginal),
    );
    const nowIso = deps.clock.nowIso();
    const updatedHistory: readonly AiConsultantHistoryMessage[] = [
      ...history,
      { role: 'user', content: userMessage, createdAtIso: nowIso },
      { role: 'assistant', content: assistantText, createdAtIso: nowIso },
    ];

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        assistantText,
        toolTrace,
        pendingProposals: restoredProposals,
        residualPiiWarnings,
        pseudonymized,
        usedFallbackProtocol,
        effectiveToolMode: usedFallbackProtocol ? 'json-fallback' : 'native-tools',
        ...(usedDeterministicSynthesisFallback ? { usedDeterministicSynthesisFallback: true } : {}),
        egovVerifiedLawIds: [...verifiedLawIds],
        verifiedLawContexts,
        updatedHistory,
      },
    };
  };

  const compactAiConsultantSession = async (
    input: CompactAiConsultantSessionInput,
  ): Promise<Result<CompactAiConsultantSessionOutcome>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }

    const caseId = typeof input.caseId === 'string' ? input.caseId.trim() : '';
    const sessionTitle = typeof input.sessionTitle === 'string' ? input.sessionTitle.trim() : '';
    if (caseId.length === 0 || sessionTitle.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'caseId および sessionTitle は必須です。',
        },
      };
    }

    const snapshot = deps.context.getCaseSnapshot(caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }

    const fallbackSummaryRes = toolEngine.buildDeterministicCompactionSummary({
      caseTitle: caseId,
      sessionTitle,
      messages: input.messages,
      ...(input.previousHandoffSummary
        ? { previousHandoffSummary: input.previousHandoffSummary }
        : {}),
    });
    if (!fallbackSummaryRes.ok) {
      return fallbackSummaryRes;
    }

    const explicitProfileId =
      typeof input.profileId === 'string' && input.profileId.trim().length > 0
        ? input.profileId.trim()
        : undefined;
    const profile = deps.context.getAiProfile(explicitProfileId);
    if (!profile) {
      if (explicitProfileId !== undefined) {
        return {
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: '指定された BYO-AI プロファイルが見つかりません。',
          },
        };
      }
      return {
        ok: true,
        value: {
          summary: fallbackSummaryRes.value,
          method: 'deterministic-fallback',
          residualPiiWarnings: [],
          pseudonymized: false,
          fallbackReason: 'BYO-AI プロファイル未登録のためローカル決定的要約を作成しました。',
        },
      };
    }

    const isCloud = profile.transport !== 'browser-direct-local';
    if (isCloud) {
      const ssrfCheck = deps.relaySecurity.validateRelayTargetUrl(profile.endpointUrl);
      if (!ssrfCheck.ok) return ssrfCheck;
      if (!deps.context.isExternalAiSendApproved(profile.profileId)) {
        return {
          ok: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '外部AIプロバイダへの送信確認承認が必要です。',
          },
        };
      }
    } else {
      const localCheck = deps.relaySecurity.validateBrowserDirectLocalLlmUrl(profile.endpointUrl);
      if (!localCheck.ok) return localCheck;
    }

    if (!deps.context.isOnline() && isCloud) {
      return {
        ok: true,
        value: {
          summary: fallbackSummaryRes.value,
          method: 'deterministic-fallback',
          residualPiiWarnings: [],
          pseudonymized: false,
          fallbackReason: 'オフライン環境のためローカル決定的要約を作成しました。',
        },
      };
    }

    if (!deps.byoAiClient.completeChat) {
      return {
        ok: true,
        value: {
          summary: fallbackSummaryRes.value,
          method: 'deterministic-fallback',
          residualPiiWarnings: [],
          pseudonymized: false,
          fallbackReason: '対話クライアント未対応のためローカル決定的要約を作成しました。',
        },
      };
    }

    const promptRes = toolEngine.buildCompactionPrompt({
      caseTitle: caseId,
      sessionTitle,
      messages: input.messages,
      ...(input.previousHandoffSummary
        ? { previousHandoffSummary: input.previousHandoffSummary }
        : {}),
    });
    if (!promptRes.ok) return promptRes;

    const pseudonymized = isCloud ? true : (input.pseudonymizeBeforeSend ?? true);
    let maskedPrompt = promptRes.value;
    let tokenToOriginal: Record<string, string> = {};
    let residualPiiWarnings: readonly ResidualPiiWarning[] = [];

    if (pseudonymized) {
      const tokenized = deps.pseudonymEngine.tokenizeForAiRoundTrip(
        promptRes.value,
        snapshot.pseudonymRules,
      );
      if (!tokenized.ok) return tokenized;
      maskedPrompt = tokenized.value.maskedPrompt;
      tokenToOriginal = tokenized.value.tokenToOriginalMap;
      residualPiiWarnings = tokenized.value.residualWarnings;
    }

    const runtimeRes = resolveProfileRuntime(profile);
    if (!runtimeRes.ok) {
      return runtimeRes;
    }
    if (input.signal?.aborted) {
      return makeAbortedError();
    }

    const taskId = `ai-compact-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'AI相談セッションを引き継ぎ要約（Compaction）中');

    const chatRes = await deps.byoAiClient.completeChat({
      profile,
      messages: [
        { role: 'system', content: AI_SYSTEM_GUIDANCE_PREFIX },
        { role: 'user', content: maskedPrompt },
      ],
      timeoutMs: runtimeRes.value.timeoutMs,
      temperature: runtimeRes.value.temperature,
      ...(runtimeRes.value.maxTokens !== null ? { maxTokens: runtimeRes.value.maxTokens } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (!chatRes.ok) {
      if (chatRes.error.code === 'ABORTED') {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: chatRes.error.message,
        });
        return chatRes;
      }
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return {
        ok: true,
        value: {
          summary: fallbackSummaryRes.value,
          method: 'deterministic-fallback',
          residualPiiWarnings,
          pseudonymized,
          fallbackReason: `LLM 要約の呼び出しに失敗したため決定的要約へ切り替えました（${chatRes.error.code}）。`,
        },
      };
    }

    const rawText = chatRes.value.text.trim();
    if (rawText.length === 0) {
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return {
        ok: true,
        value: {
          summary: fallbackSummaryRes.value,
          method: 'deterministic-fallback',
          residualPiiWarnings,
          pseudonymized,
          fallbackReason: 'LLM から空の応答が返却されたため決定的要約へ切り替えました。',
        },
      };
    }

    const restored = pseudonymized
      ? deps.pseudonymEngine.restoreAiTokens(rawText, tokenToOriginal)
      : { ok: true as const, value: rawText };
    const summaryText =
      restored.ok && restored.value.trim().length > 0 ? restored.value.trim() : rawText;

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        summary: summaryText,
        method: 'llm',
        residualPiiWarnings,
        pseudonymized,
      },
    };
  };

  return {
    evaluateOfflineDisputeChecklist,
    listCanonicalAiInsightModes,
    searchEgovLaws,
    searchEgovLawKeyword,
    fetchEgovLawDocument,
    fetchEgovLawRevisions,
    listEgovCacheEntries,
    deleteEgovCacheEntry,
    clearEgovCache,
    testByoAiProfileConnection,
    runAiConsultantTurn,
    compactAiConsultantSession,
    runByoAiAnalysis,
    runByoAiOcr,
    proposeCanvasDiffWithAi,
  };
}
