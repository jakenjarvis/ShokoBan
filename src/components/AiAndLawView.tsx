import {
  ArrowLeftRight,
  BookMarked,
  CheckSquare,
  Copy,
  GitBranch,
  History,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import {
  EGOV_CACHE_KIND_CATALOG,
  WORKSPACE_LAYER_Z_INDEX,
} from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  DataScope,
  LawArticleSnapshot,
  PseudonymRule as LegacyPseudonymRule,
} from '../domain/contracts';
import { unifiedIdAndBacklinkEngine } from '../domain/identity/unifiedIdAndBacklinkEngine';
import { disputeProcedureGuideEngine } from '../domain/legal/disputeProcedureGuideEngine';
import { CANONICAL_DISPUTE_TYPE_CATALOG } from '../domain/legal/disputeProcedureGuideEngine.contract';
import { egovLawParser } from '../domain/legal/egovLawParser';
import type {
  EgovKeywordSearchHit,
  LawRevisionSummary,
  NormalizedLawDocument,
  NormalizedLawTreeNode,
} from '../domain/legal/egovLawParser.contract';
import { pseudonymMappingEngine } from '../domain/privacy/pseudonymMappingEngine';
import type { PseudonymRule as D19PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import { CANONICAL_AI_INSIGHT_MODES } from '../orchestrators/aiAndLegalGuidanceOrchestrator';
import type { CanonicalAiInsightMode } from '../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import {
  createB07EgovLawApiClient,
  defaultByoAiClient,
  defaultEgovLawApiClient,
  type EgovCacheEntryRecord,
  type EgovSearchItem,
} from '../store/runtime/uiAdapterBridge';
import { useVault } from '../store/vaultStore';
import { BacklinkInspectorPanel } from './BacklinkInspectorPanel';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import { EgovCachedLawsPanel } from './pure/EgovCachedLawsPanel';
import type { EgovCachedLawKind } from './pure/egovCachedLawsPanel.contract';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import { mapEgovCacheRecordsToViewItems } from './ui/egovCacheViewMapper';
import { AI_INSIGHT_MODE_OPTIONS, DATA_SCOPE_OPTIONS, parseOneOf } from './ui/enumSelectParsers';
import { safeCopyToClipboard } from './ui/safeClipboard';
import { DATA_SCOPE_SHORT_CATALOG } from './ui/selectCatalogs';

const FLOW_POLICY = createWorkspaceFlowAndWindowPolicy();

function resolveDisputeTypeTitle(disputeType: string): string {
  const normalized = disputeProcedureGuideEngine.normalizeDisputeTypeKey(disputeType);
  const entry = CANONICAL_DISPUTE_TYPE_CATALOG.find((c) => c.value === normalized);
  return entry?.label ?? '一般民事・その他';
}

function toD19Rules(rules: readonly LegacyPseudonymRule[]): readonly D19PseudonymRule[] {
  return rules.map((r) => ({
    id: r.id,
    sourceText: r.realValue,
    replacementText: r.aliasValue,
    category: r.category === 'bank' ? 'bank-account' : 'other',
    scope: r.scope,
  }));
}

function applyCanonicalPseudonyms(text: string, rules: readonly LegacyPseudonymRule[]): string {
  const res = pseudonymMappingEngine.applyPseudonyms(text, toD19Rules(rules));
  return res.ok ? res.value.outputText : text;
}

const LawStructureTreeNodeView: React.FC<{
  readonly node: NormalizedLawTreeNode;
  readonly selectedArticleNum: string;
  readonly onSelectArticle: (articleNum: string) => void;
}> = ({ node, selectedArticleNum, onSelectArticle }) => {
  if (node.kind === 'article') {
    const artKey = node.articleNum ?? node.num;
    const isSelected = selectedArticleNum === artKey;
    return (
      <button
        type="button"
        onClick={() => onSelectArticle(artKey)}
        className={`w-full min-h-[44px] px-2.5 py-1.5 text-left rounded text-[11px] flex items-center justify-between gap-2 ${
          isSelected
            ? 'bg-brand text-white font-semibold'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
        }`}
      >
        <span className="truncate">{node.title}</span>
        <span className="font-mono text-[10px] opacity-80 shrink-0">#{artKey}</span>
      </button>
    );
  }
  return (
    <details className="pl-2 border-l border-slate-200 dark:border-slate-800 space-y-1">
      <summary className="cursor-pointer py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 select-none">
        {node.title}
      </summary>
      <div className="space-y-1 pl-1">
        {node.children.map((child) => (
          <LawStructureTreeNodeView
            key={`${child.kind}_${child.num}_${child.title}`}
            node={child}
            selectedArticleNum={selectedArticleNum}
            onSelectArticle={onSelectArticle}
          />
        ))}
      </div>
    </details>
  );
};

export interface AiAndLawViewProps {
  readonly focusedEntityId?: string | null;
  readonly focusSeq?: number;
  readonly initialSubTab?: 'checklist' | 'laws' | 'ai-audit';
  readonly originNodeId?: string | null;
  readonly onJumpToGraph?: (entityId: string) => void;
  readonly onOpenAiSettings?: () => void;
}

export const AiAndLawView: React.FC<AiAndLawViewProps> = ({
  focusedEntityId,
  focusSeq,
  initialSubTab = 'checklist',
  originNodeId = null,
  onJumpToGraph,
  onOpenAiSettings,
}) => {
  const {
    activeCase,
    globalData,
    mergedPseudonymRules,
    maskText,
    runTrackedTask,
    requestConfirmation,
    saveLawRecord,
    updateLawExplanation,
    migrateAssetBidirectional,
    transitionEntityTrashState,
    addGraphNode,
    addGraphEdge,
    searchEgovLawKeyword,
    fetchEgovLawDocument,
    listEgovCacheEntries,
    deleteEgovCacheEntry,
    clearEgovCache,
    getCurrentEpochMs,
  } = useVault();

  const b07EgovClient = useMemo(() => createB07EgovLawApiClient(), []);
  const { openWindow } = useModelessWindows();
  const [aiLawSubTab, setAiLawSubTab] = useState<'checklist' | 'laws' | 'ai-audit'>(initialSubTab);

  // e-Gov Law Search & Independent Global e-Gov Cache (O-04 -> B-02)
  const [searchMode, setSearchMode] = useState<'title' | 'keyword'>('title');
  const [keyword, setKeyword] = useState('民法');
  const [articleNum, setArticleNum] = useState('587');
  const [searchHits, setSearchHits] = useState<readonly EgovSearchItem[]>([]);
  const [keywordHits, setKeywordHits] = useState<readonly EgovKeywordSearchHit[]>([]);
  const [lawScope, setLawScope] = useState<DataScope>('case');
  const [lawStatus, setLawStatus] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [copiedLawId, setCopiedLawId] = useState<string | null>(null);
  const [egovCacheRecords, setEgovCacheRecords] = useState<readonly EgovCacheEntryRecord[]>([]);
  const [egovCacheLoading, setEgovCacheLoading] = useState(false);
  const [egovCacheKindFilter, setEgovCacheKindFilter] = useState<EgovCachedLawKind | 'all'>('all');
  const [egovCacheSearchQuery, setEgovCacheSearchQuery] = useState('');
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  // REQ-063: e-Gov structure tree, revision history & article/paragraph picker state
  const [inspectedLawDoc, setInspectedLawDoc] = useState<NormalizedLawDocument | null>(null);
  const [inspectedRevisions, setInspectedRevisions] = useState<readonly LawRevisionSummary[]>([]);
  const [selectedTreeArticleNum, setSelectedTreeArticleNum] = useState<string>('');
  const [selectedTreeParagraphNum, setSelectedTreeParagraphNum] = useState<number>(1);
  const [savedParagraphChoice, setSavedParagraphChoice] = useState<
    Readonly<Record<string, number>>
  >({});
  const [treeBusy, setTreeBusy] = useState(false);

  const refreshPublicLawCache = useCallback(async () => {
    setEgovCacheLoading(true);
    try {
      const res = await listEgovCacheEntries();
      if (res.ok) {
        setEgovCacheRecords(res.value);
      } else {
        setCacheNotice(`キャッシュ読込エラー: ${res.error.message}`);
      }
    } finally {
      setEgovCacheLoading(false);
    }
  }, [listEgovCacheEntries]);

  useEffect(() => {
    void refreshPublicLawCache();
  }, [refreshPublicLawCache]);

  const egovCacheViewItems = useMemo(
    () => mapEgovCacheRecordsToViewItems(egovCacheRecords, getCurrentEpochMs()),
    [egovCacheRecords, getCurrentEpochMs],
  );

  // Direct focus scroll from Cmd/Ctrl+K global search (REQ-034)
  useEffect(() => {
    if (!focusedEntityId) return;
    if (focusedEntityId.startsWith('LAW-')) {
      setAiLawSubTab('laws');
    }
    const behavior: ScrollBehavior = focusSeq && focusSeq > 0 ? 'smooth' : 'auto';
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-entity-id="${CSS.escape(focusedEntityId)}"]`);
      target?.scrollIntoView({ behavior, block: 'center' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusedEntityId, focusSeq]);

  // BYO-AI Analysis (Canonical 7 insight modes per REQ-065 + mandatory cloud pre-send confirmation modal)
  const [aiMode, setAiMode] = useState<CanonicalAiInsightMode>('timeline-contradiction');
  const [aiInput, setAiInput] = useState('');
  const [aiOutput, setAiOutput] = useState<string | null>(null);
  const [maskedPreview, setMaskedPreview] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [pendingCloudSend, setPendingCloudSend] = useState<{
    readonly maskedText: string;
    readonly systemPrompt: string;
    readonly onApproved: () => Promise<void>;
  } | null>(null);

  const checklist = useMemo(() => {
    if (!activeCase) return null;
    const evalRes = disputeProcedureGuideEngine.evaluateChecklist(
      activeCase.disputeType,
      activeCase.evidences
        .filter((e) => !e.softDeleted)
        .map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          tags: [],
        })),
    );
    if (!evalRes.ok) return null;
    const annualRes = disputeProcedureGuideEngine.evaluateSmallClaimsAnnualLimit(0);
    return {
      title: resolveDisputeTypeTitle(activeCase.disputeType),
      smallClaimsAnnualLimitNote: annualRes.ok
        ? annualRes.value.guidanceNote
        : '少額訴訟は同一簡易裁判所で年間10回まで利用可能です。',
      requiredItems: evalRes.value.items.map((item) => ({
        key: item.itemKey,
        label: item.label,
        fulfilled: item.satisfied,
        tip: item.guidanceNote,
      })),
    };
  }, [activeCase]);

  const activeAiProfile = useMemo(
    () =>
      globalData.aiProfiles.find((p) => p.id === globalData.activeAiProfileId) ??
      globalData.aiProfiles[0],
    [globalData.aiProfiles, globalData.activeAiProfileId],
  );

  const hasUsableLlmProfile = Boolean(
    activeAiProfile && activeAiProfile.kind !== 'browser-local-rules',
  );

  const lawAiGuard = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'law-ai-insight',
      hasRegisteredLlmProfile: hasUsableLlmProfile,
      usesLocalRuleFallback: !hasUsableLlmProfile,
      sourceTextLength: aiInput.trim().length,
    });
    return res.ok ? res.value : null;
  }, [hasUsableLlmProfile, aiInput]);

  if (!activeCase) return null;

  const handleEgovSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    setLawStatus(null);
    try {
      if (searchMode === 'keyword') {
        const res = await searchEgovLawKeyword(keyword, 20);
        if (res.ok) {
          setKeywordHits(res.value.hits);
          setSearchHits([]);
          if (res.value.hits.length === 0) {
            setLawStatus('条文本文に一致する現行法令が見つかりませんでした。');
          }
        } else {
          setLawStatus(res.error.message);
        }
        return;
      }
      const res = await runTrackedTask(`e-Gov 法令検索 (${keyword})`, async (setPct) => {
        setPct(40);
        const out = await defaultEgovLawApiClient.searchLaws(keyword);
        setPct(90);
        return out;
      });
      if (res.ok) {
        setSearchHits(res.value);
        setKeywordHits([]);
        if (res.value.length === 0) setLawStatus('該当する法令が見つかりませんでした。');
      } else {
        setLawStatus(res.error.message);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleFetchAndSaveLaw = async (item: EgovSearchItem) => {
    setSearching(true);
    setLawStatus(null);
    try {
      const existingIds = [
        ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
        ...activeCase.lawRefs.map((l) => l.snapshot.lawRefId),
      ];
      const nextId = unifiedIdAndBacklinkEngine.allocateNextId('law', existingIds);
      const lawRefId = nextId.ok ? nextId.value : `LAW-${existingIds.length + 1}`;
      const res = await runTrackedTask(
        `e-Gov 条文スナップショット取得 (${lawRefId})`,
        async (setPct) => {
          setPct(45);
          const out = await defaultEgovLawApiClient.fetchLawArticle(
            item.lawId,
            lawRefId,
            articleNum.trim() || undefined,
          );
          setPct(90);
          return out;
        },
      );
      if (!res.ok) {
        const cachedDoc = await fetchEgovLawDocument(item.lawId);
        if (cachedDoc.ok) {
          const doc = cachedDoc.value.document;
          const picked =
            doc.articles.find(
              (a) => articleNum.trim().length > 0 && a.articleNum === articleNum.trim(),
            ) ?? doc.articles[0];
          const offlineSnapshot: LawArticleSnapshot = {
            lawRefId,
            lawId: doc.lawId,
            lawTitle: doc.lawTitle,
            lawNum: doc.lawNum,
            articleNum: picked?.title || (articleNum ? `第${articleNum}条` : '全文'),
            articleCaption: picked?.caption ?? '',
            paragraphs: picked ? picked.paragraphs.map((p) => p.text) : [],
            revisionDate: doc.enforcementDateYmd ?? doc.promulgationDateYmd ?? doc.revisionId,
            attribution: doc.officialAttribution,
          };
          await saveLawRecord(
            lawScope,
            offlineSnapshot,
            `${doc.lawTitle}（グローバル法令キャッシュから取得）`,
          );
          await refreshPublicLawCache();
          setLawStatus(`グローバル法令キャッシュから ${lawRefId} を取得し暗号化保存しました。`);
          return;
        }
        setLawStatus(res.error.message);
        return;
      }
      await fetchEgovLawDocument(item.lawId).catch(() => undefined);
      await refreshPublicLawCache();
      await saveLawRecord(
        lawScope,
        res.value,
        `${item.lawTitle} ${articleNum ? `第${articleNum}条` : ''} 参照`,
      );
      setLawStatus(
        `${lawRefId} として暗号化保存し、グローバル法令キャッシュを更新しました（出典: デジタル庁 e-Gov法令検索）。`,
      );
    } finally {
      setSearching(false);
    }
  };

  const handleLoadLawTreeAndRevisions = async (lawId: string, lawTitle: string) => {
    setTreeBusy(true);
    setLawStatus(null);
    try {
      const loaded = await runTrackedTask(
        `e-Gov 法令構造ツリー・改正履歴を取得 (${lawTitle})`,
        async (setPct) => {
          setPct(35);
          const docRes = await fetchEgovLawDocument(lawId);
          setPct(70);
          const revRes = b07EgovClient.fetchLawRevisions
            ? await b07EgovClient.fetchLawRevisions(lawId)
            : { ok: true as const, value: [] as readonly LawRevisionSummary[] };
          setPct(95);
          return { docRes, revRes };
        },
      );

      if (!loaded.docRes.ok) {
        setLawStatus(`法令構造の取得に失敗しました: ${loaded.docRes.error.message}`);
        return;
      }
      const resolvedDoc = loaded.docRes.value.document;
      await refreshPublicLawCache();
      if (loaded.docRes.value.fromOfflineCache) {
        setLawStatus(
          `グローバル法令キャッシュから ${resolvedDoc.lawTitle} の構造ツリーを表示しました。`,
        );
      }

      setInspectedLawDoc(resolvedDoc);
      const revisions =
        loaded.revRes.ok && loaded.revRes.value.length > 0
          ? loaded.revRes.value
          : (resolvedDoc.revisionHistory ?? []);
      setInspectedRevisions(revisions);
      const firstArt =
        resolvedDoc.articles.find(
          (a) => articleNum.trim().length > 0 && a.articleNum === articleNum.trim(),
        ) ?? resolvedDoc.articles[0];
      setSelectedTreeArticleNum(firstArt?.articleNum ?? '');
      setSelectedTreeParagraphNum(firstArt?.paragraphs[0]?.paragraphNum ?? 1);
    } finally {
      setTreeBusy(false);
    }
  };

  const handleSavePickedArticleSnapshot = async () => {
    if (!inspectedLawDoc || !selectedTreeArticleNum) return;
    const article = inspectedLawDoc.articles.find((a) => a.articleNum === selectedTreeArticleNum);
    if (!article) return;
    const existingIds = [
      ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
      ...activeCase.lawRefs.map((l) => l.snapshot.lawRefId),
    ];
    const nextId = unifiedIdAndBacklinkEngine.allocateNextId('law', existingIds);
    const lawRefId = nextId.ok ? nextId.value : `LAW-${existingIds.length + 1}`;
    const snapshot: LawArticleSnapshot = {
      lawRefId,
      lawId: inspectedLawDoc.lawId,
      lawTitle: inspectedLawDoc.lawTitle,
      lawNum: inspectedLawDoc.lawNum,
      articleNum: article.title || `第${article.articleNum}条`,
      articleCaption: article.caption ?? '',
      paragraphs: article.paragraphs.map((p) => p.text),
      revisionDate:
        inspectedLawDoc.enforcementDateYmd ??
        inspectedLawDoc.promulgationDateYmd ??
        inspectedLawDoc.revisionId,
      attribution: inspectedLawDoc.officialAttribution,
    };
    await saveLawRecord(
      lawScope,
      snapshot,
      `${inspectedLawDoc.lawTitle} 第${article.articleNum}条第${selectedTreeParagraphNum}項 参照`,
    );
    const existingNodes = activeCase.graphNodes;
    if (!existingNodes.some((n) => n.refId === lawRefId)) {
      const idx = existingNodes.length;
      const createdLawNode = await addGraphNode({
        type: 'law',
        refId: lawRefId,
        label: `${inspectedLawDoc.lawTitle} 第${article.articleNum}条`,
        x: 60 + (idx % 4) * 210,
        y: 60 + Math.floor(idx / 4) * 120,
      });
      if (originNodeId && createdLawNode) {
        await addGraphEdge({
          sourceId: createdLawNode.id,
          targetId: originNodeId,
          type: 'legal-basis',
          label: '法的根拠',
          basisRefs: [`${lawRefId}#art${article.articleNum}-p${selectedTreeParagraphNum}`],
        });
      }
    }
    setLawStatus(
      `${lawRefId}（${inspectedLawDoc.lawTitle} 第${article.articleNum}条・全${article.paragraphs.length}項）を保存し、ノードへ配置しました。`,
    );
  };

  const handleInspectCachedLaw = (cacheKey: string) => {
    const rec = egovCacheRecords.find((r) => r.cacheKey === cacheKey);
    if (!rec) return;
    if (rec.kind === 'law-data') {
      try {
        const doc = JSON.parse(rec.payloadJson) as NormalizedLawDocument;
        setInspectedLawDoc(doc);
        setInspectedRevisions(doc.revisionHistory ?? []);
        const firstArt = doc.articles[0];
        setSelectedTreeArticleNum(firstArt?.articleNum ?? '');
        setSelectedTreeParagraphNum(firstArt?.paragraphs[0]?.paragraphNum ?? 1);
        setCacheNotice(`キャッシュ「${doc.lawTitle}」の構造ツリーを開きました。`);
        return;
      } catch {
        setCacheNotice('キャッシュ本文の解析に失敗しました。');
        return;
      }
    }
    setCacheNotice(`キャッシュ詳細: ${rec.queryLabel}`);
  };

  const handlePinLawIdToCase = async (lawId: string) => {
    setCacheNotice(null);
    const docRes = await fetchEgovLawDocument(lawId);
    if (!docRes.ok) {
      setCacheNotice(`法令取得エラー: ${docRes.error.message}`);
      return;
    }
    const doc = docRes.value.document;
    const firstArt = doc.articles[0];
    const existingIds = [
      ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
      ...activeCase.lawRefs.map((l) => l.snapshot.lawRefId),
    ];
    const nextId = unifiedIdAndBacklinkEngine.allocateNextId('law', existingIds);
    const lawRefId = nextId.ok ? nextId.value : `LAW-${existingIds.length + 1}`;
    const snapshot: LawArticleSnapshot = {
      lawRefId,
      lawId: doc.lawId,
      lawTitle: doc.lawTitle,
      lawNum: doc.lawNum,
      articleNum: firstArt?.title || '全文',
      articleCaption: firstArt?.caption ?? '',
      paragraphs: firstArt ? firstArt.paragraphs.map((p) => p.text) : [],
      revisionDate: doc.enforcementDateYmd ?? doc.promulgationDateYmd ?? doc.revisionId,
      attribution: doc.officialAttribution,
    };
    await saveLawRecord(lawScope, snapshot, `${doc.lawTitle}（キャッシュから事案へ登録）`);
    if (!activeCase.graphNodes.some((n) => n.refId === lawRefId)) {
      const idx = activeCase.graphNodes.length;
      await addGraphNode({
        type: 'law',
        refId: lawRefId,
        label: `${doc.lawTitle} ${snapshot.articleNum}`.trim(),
        x: 60 + (idx % 4) * 210,
        y: 60 + Math.floor(idx / 4) * 120,
      });
    }
    await refreshPublicLawCache();
    setCacheNotice(`${doc.lawTitle} を ${lawRefId} として事案の法令ノードへ登録しました。`);
  };

  const handlePinCachedLawToCase = async (cacheKey: string) => {
    const rec = egovCacheRecords.find((r) => r.cacheKey === cacheKey);
    if (!rec?.lawId) {
      setCacheNotice('法令IDが特定できないキャッシュは検索結果の法令ボタンから登録してください。');
      return;
    }
    await handlePinLawIdToCase(rec.lawId);
  };

  const handleRefreshCachedLaw = async (cacheKey: string) => {
    const rec = egovCacheRecords.find((r) => r.cacheKey === cacheKey);
    if (!rec?.lawId) {
      setCacheNotice('法令本文キャッシュのみ再取得に対応しています。');
      return;
    }
    setCacheNotice(null);
    const res = await fetchEgovLawDocument(rec.lawId, { forceRefresh: true });
    if (!res.ok) {
      setCacheNotice(`最新化エラー: ${res.error.message}`);
      return;
    }
    await refreshPublicLawCache();
    setCacheNotice(`「${res.value.document.lawTitle}」を最新のe-Gov応答で更新しました。`);
  };

  const handleDeleteCachedLaw = async (cacheKey: string) => {
    setCacheNotice(null);
    const res = await deleteEgovCacheEntry(cacheKey);
    if (!res.ok) {
      setCacheNotice(`キャッシュ削除エラー: ${res.error.message}`);
      return;
    }
    await refreshPublicLawCache();
    setCacheNotice(`グローバル法令キャッシュ（${cacheKey}）を削除しました。`);
  };

  const handleRequestClearPublicLawCache = () => {
    requestConfirmation({
      title: 'グローバルe-Gov法令キャッシュをすべて消去しますか？',
      description:
        '暗号化金庫内に保存済みの法令スナップショット（LAW-）は消えません。金庫外に共有保存されたe-Gov法令キャッシュのみ消去します。',
      confirmLabel: 'キャッシュをすべて消去',
      tone: 'danger',
      onConfirm: async () => {
        const res = await clearEgovCache();
        if (!res.ok) {
          setCacheNotice(`キャッシュ一括消去エラー: ${res.error.message}`);
          return;
        }
        await refreshPublicLawCache();
        setCacheNotice('グローバルe-Gov法令キャッシュをすべて消去しました。');
      },
    });
  };

  const executeExplainLaw = async (
    scope: DataScope,
    lawRefId: string,
    lawTitle: string,
    bodyText: string,
  ) => {
    if (!activeAiProfile || !hasUsableLlmProfile) {
      setLawStatus(
        'AI解説を利用するには、設定画面でBYO-AI（クラウドまたはローカルLLM）プロファイルを設定してください。',
      );
      return;
    }
    setAiBusy(true);
    setLawStatus(null);
    try {
      const res = await runTrackedTask(`条文AI解説 (${lawRefId})`, async (setPct) => {
        setPct(45);
        const out = await defaultByoAiClient.runCompletion({
          profile: activeAiProfile,
          systemPrompt:
            '条文の一般構成をわかりやすく整理してください。個別事件の勝敗判断や弁護士法72条に抵触する法的助言は行わないでください。',
          userPrompt: `${lawTitle}\n${bodyText.slice(0, 1200)}`,
          pseudonymizeBeforeSend: true,
          pseudonymRules: mergedPseudonymRules,
        });
        setPct(90);
        return out;
      });
      if (res.ok) {
        await updateLawExplanation(scope, lawRefId, res.value.responseText);
        setLawStatus(`${lawRefId} の条文AI解説を保存しました。`);
      } else {
        setLawStatus(`条文AI解説の生成に失敗しました: ${res.error.message}`);
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleExplainLaw = (
    scope: DataScope,
    lawRefId: string,
    lawTitle: string,
    bodyText: string,
  ) => {
    if (!activeAiProfile || !hasUsableLlmProfile) {
      setLawStatus(
        'AI解説を利用するには、設定画面でBYO-AI（クラウドまたはローカルLLM）プロファイルを設定してください。',
      );
      return;
    }
    if (activeAiProfile.kind === 'cloud-openai') {
      const masked = applyCanonicalPseudonyms(
        `${lawTitle}\n${bodyText.slice(0, 1200)}`,
        mergedPseudonymRules,
      );
      setPendingCloudSend({
        maskedText: masked,
        systemPrompt: '条文の一般構成のAI解説（外部クラウドAI送信）',
        onApproved: () => executeExplainLaw(scope, lawRefId, lawTitle, bodyText),
      });
      return;
    }
    void executeExplainLaw(scope, lawRefId, lawTitle, bodyText);
  };

  const selectedInsightMode =
    CANONICAL_AI_INSIGHT_MODES.find((m) => m.mode === aiMode) ?? CANONICAL_AI_INSIGHT_MODES[0];

  const executeRunInsight = async () => {
    if (!activeAiProfile || !aiInput.trim()) return;
    setAiBusy(true);
    try {
      const res = await runTrackedTask(
        `BYO-AI 解析 (${selectedInsightMode.label})`,
        async (setPct) => {
          setPct(40);
          const out = await defaultByoAiClient.runCompletion({
            profile: activeAiProfile,
            systemPrompt: selectedInsightMode.systemPromptDirective,
            userPrompt: aiInput,
            pseudonymizeBeforeSend: true,
            pseudonymRules: mergedPseudonymRules,
          });
          setPct(90);
          return out;
        },
      );
      if (res.ok) {
        setAiOutput(res.value.responseText);
        setMaskedPreview(res.value.maskedPromptSent);
      } else {
        setAiOutput(`エラー: ${res.error.message}`);
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleRunInsight = () => {
    if (!activeAiProfile || !aiInput.trim()) return;
    if (activeAiProfile.kind === 'cloud-openai') {
      const masked = applyCanonicalPseudonyms(aiInput, mergedPseudonymRules);
      setPendingCloudSend({
        maskedText: masked,
        systemPrompt: selectedInsightMode.label,
        onApproved: executeRunInsight,
      });
      return;
    }
    void executeRunInsight();
  };

  const handleCopyMaskedPrompt = async () => {
    const maskedBody = applyCanonicalPseudonyms(aiInput, mergedPseudonymRules);
    const combinedPrompt = `【モード: ${selectedInsightMode.label}】\n${selectedInsightMode.systemPromptDirective}\n\n【仮名化済み対象テキスト】\n${maskedBody}`;
    const res = await safeCopyToClipboard(combinedPrompt);
    setMaskedPreview(combinedPrompt);
    if (!res.ok) {
      setAiOutput(`エラー: ${res.errorMessage}`);
      return;
    }
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const allSavedLaws = [
    ...activeCase.lawRefs.filter((r) => !r.softDeleted),
    ...globalData.lawBookmarks.filter((r) => !r.softDeleted),
  ];

  const selectedTreeArticle =
    inspectedLawDoc?.articles.find((a) => a.articleNum === selectedTreeArticleNum) ??
    inspectedLawDoc?.articles[0] ??
    null;

  const pickedParagraphCitationRes = selectedTreeArticle
    ? egovLawParser.buildParagraphCitation(
        'LAW-001',
        selectedTreeArticle.articleNum,
        selectedTreeParagraphNum,
      )
    : null;
  const pickedParagraphCitation = pickedParagraphCitationRes?.ok
    ? pickedParagraphCitationRes.value
    : null;

  const fulfilledChecklistCount = checklist
    ? checklist.requiredItems.filter((item) => item.fulfilled).length
    : 0;
  const totalChecklistCount = checklist ? checklist.requiredItems.length : 0;

  return (
    <div className="@container space-y-4">
      {/* Compact Attorney Act Art. 72 Compliance Notice */}
      <div className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
        <strong>法的免責（弁護士法72条）：</strong>
        法令参照・チェックリスト・AIチェックは事実整理と一般的情報確認の補助機能であり、個別の法的助言・代理判断を行うものではありません。重要な判断は弁護士・法テラス等へご相談ください。
      </div>

      {/* D-33 Rev.5 Scenario Sub-View Bar (Segmented Track | Modeless Launchers) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="法令・AI補助シナリオ切替"
          className={BUTTON_GROUP_TRACK.navSegment}
        >
          {(
            [
              { id: 'checklist', label: '収集チェックリスト' },
              { id: 'laws', label: 'e-Gov法令・条文' },
              { id: 'ai-audit', label: 'BYO-AI検証' },
            ] as const
          ).map((sv) => {
            const subId = sv.id;
            const active = aiLawSubTab === subId;
            const countText =
              subId === 'checklist' && totalChecklistCount > 0
                ? `${fulfilledChecklistCount}/${totalChecklistCount}`
                : subId === 'laws'
                  ? `${allSavedLaws.length}件`
                  : null;
            return (
              <button
                key={sv.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setAiLawSubTab(subId)}
                className={BUTTON_ROLE_CLASS.navSegmentItem(active)}
              >
                <span>{sv.label}</span>
                {countText && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-brand dark:text-sky-300' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    ({countText})
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              openWindow({
                dedupeKey: 'evi-quick:law-ai',
                kind: 'evidence-quick-ingest',
                title: '原本証跡を登録',
              })
            }
            className={BUTTON_ROLE_CLASS.workbenchLaunch}
          >
            + 原本登録
          </button>
          <button
            type="button"
            onClick={() =>
              openWindow({
                dedupeKey: 'doc-quick:law-ai',
                kind: 'doc-quick-create',
                title: '文書・主張メモを作成',
              })
            }
            className={BUTTON_ROLE_CLASS.workbenchLaunch}
          >
            + 文書作成
          </button>
        </div>
      </div>

      {/* Sub-View 1: Offline Small Claims Actionable Checklist */}
      {aiLawSubTab === 'checklist' && checklist && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold">
                <CheckSquare className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>少額訴訟・証拠収集チェックリスト：{checklist.title}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {checklist.smallClaimsAnnualLimitNote}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500">充足進捗</div>
              <div className="font-mono text-sm font-bold tabular-nums text-brand dark:text-sky-300">
                {fulfilledChecklistCount} / {totalChecklistCount} 項目
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-3 text-xs">
            {checklist.requiredItems.map((item) => (
              <div
                key={item.key}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="font-semibold flex items-center justify-between gap-2">
                    <span>{item.label}</span>
                    <span
                      className={`font-mono text-[10px] shrink-0 ${
                        item.fulfilled
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.fulfilled ? '登録済' : '未登録'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{item.tip}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() =>
                      openWindow({
                        dedupeKey: `evi-quick:chk:${item.key}`,
                        kind: 'evidence-quick-ingest',
                        title: `原本登録（${item.label}）`,
                      })
                    }
                    className="min-h-[44px] px-2.5 rounded-lg bg-brand text-white text-[11px] font-semibold hover:bg-brand-hover"
                  >
                    + 原本登録
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openWindow({
                        dedupeKey: `evt-quick:chk:${item.key}`,
                        kind: 'event-quick-record',
                        title: `出来事を記録（${item.label}）`,
                      })
                    }
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    + 出来事
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openWindow({
                        dedupeKey: `tx-quick:chk:${item.key}`,
                        kind: 'transaction-quick-record',
                        title: `取引を記録（${item.label}）`,
                      })
                    }
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    + 取引
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-View 2: e-Gov API v2 Search, Structure Tree & Saved Laws */}
      {aiLawSubTab === 'laws' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Scale className="w-4 h-4 text-brand dark:text-sky-400" />
              <span>e-Gov法令API v2 条文検索・スナップショット保存（LAW-）</span>
            </div>
            <div
              role="tablist"
              aria-label="e-Gov 検索モード"
              className={BUTTON_GROUP_TRACK.navSegment}
            >
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === 'title'}
                onClick={() => setSearchMode('title')}
                className={BUTTON_ROLE_CLASS.navSegmentItem(searchMode === 'title')}
              >
                法令名検索
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === 'keyword'}
                onClick={() => setSearchMode('keyword')}
                className={BUTTON_ROLE_CLASS.navSegmentItem(searchMode === 'keyword')}
              >
                条文本文キーワード検索
              </button>
            </div>
          </div>
          <form
            onSubmit={handleEgovSearch}
            className="grid grid-cols-1 @[600px]:grid-cols-12 gap-2"
          >
            <input
              type="text"
              required
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={
                searchMode === 'keyword'
                  ? '条文本文キーワード（例：敷金、消滅時効、遅延損害金）'
                  : '法令名（例：民法、借地借家法）'
              }
              className="@[600px]:col-span-5 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              value={articleNum}
              onChange={(e) => setArticleNum(e.target.value)}
              placeholder="条番号（例：587）"
              className="@[600px]:col-span-3 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
            />
            <select
              aria-label="保存先"
              value={lawScope}
              onChange={(e) => setLawScope(parseOneOf(e.target.value, DATA_SCOPE_OPTIONS, 'case'))}
              className="@[600px]:col-span-2 min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              {DATA_SCOPE_SHORT_CATALOG.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={searching}
              className="@[600px]:col-span-2 min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Search className="w-3.5 h-3.5" /> 検索
            </button>
          </form>

          {lawStatus && <p className="text-xs text-brand dark:text-sky-300">{lawStatus}</p>}

          {searchHits.length > 0 && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-52 overflow-y-auto text-xs border border-slate-200 dark:border-slate-800 rounded-lg">
              {searchHits.map((h) => (
                <div
                  key={h.lawId}
                  className="p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{h.lawTitle}</div>
                    <div className="text-[11px] font-mono text-slate-500">{h.lawNum}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={treeBusy}
                      onClick={() => void handleLoadLawTreeAndRevisions(h.lawId, h.lawTitle)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <GitBranch className="w-3.5 h-3.5" /> 構造・改正履歴
                    </button>
                    <button
                      type="button"
                      disabled={searching}
                      onClick={() => void handleFetchAndSaveLaw(h)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      条文取得・保存
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {keywordHits.length > 0 && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs border border-slate-200 dark:border-slate-800 rounded-lg">
              {keywordHits.map((kh) => (
                <div key={kh.lawId} className="p-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate flex items-center gap-2">
                        <span>{kh.lawTitle}</span>
                        {kh.repealStatus && kh.repealStatus !== 'None' && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300">
                            {kh.repealStatus === 'Repeal' ? '廃止済' : kh.repealStatus}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {kh.lawNum} · ID: {kh.lawId}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={treeBusy}
                        onClick={() => void handleLoadLawTreeAndRevisions(kh.lawId, kh.lawTitle)}
                        className="min-h-[44px] px-2.5 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3.5 h-3.5" /> 本文・改正履歴
                      </button>
                      <button
                        type="button"
                        disabled={searching}
                        onClick={() =>
                          void handleFetchAndSaveLaw({
                            lawId: kh.lawId,
                            lawTitle: kh.lawTitle,
                            lawNum: kh.lawNum,
                            promulgationDate: kh.promulgationDateYmd,
                          })
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        条文取得・保存
                      </button>
                    </div>
                  </div>
                  {kh.snippets.slice(0, 3).map((sn) => (
                    <p
                      key={`${kh.lawId}_${sn.position}_${sn.text.slice(0, 16)}`}
                      className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 leading-relaxed"
                    >
                      {sn.text}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* REQ-063: e-Gov Law Structure Tree, Revision History & Exact #artN-pM Paragraph Picker */}
          {inspectedLawDoc && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <div className="min-w-0">
                  <div className="font-bold text-brand dark:text-sky-300 truncate">
                    {inspectedLawDoc.lawTitle}（{inspectedLawDoc.lawNum}）
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    全 {inspectedLawDoc.articles.length} 条
                    {inspectedLawDoc.enforcementDateYmd
                      ? ` · 施行日 ${inspectedLawDoc.enforcementDateYmd}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedLawDoc(null);
                    setInspectedRevisions([]);
                  }}
                  className="min-h-[44px] px-2 text-[11px] text-slate-500 hover:underline"
                >
                  閉じる
                </button>
              </div>

              {/* Collapsible Hierarchy Tree */}
              {inspectedLawDoc.structureTree && inspectedLawDoc.structureTree.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    法令構造ツリー（編・章・節・条をクリックして選択）
                  </div>
                  <div className="max-h-44 overflow-y-auto bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 p-2 space-y-1">
                    {inspectedLawDoc.structureTree.map((rootNode) => (
                      <LawStructureTreeNodeView
                        key={`${rootNode.kind}_${rootNode.num}_${rootNode.title}`}
                        node={rootNode}
                        selectedArticleNum={selectedTreeArticleNum}
                        onSelectArticle={(artNum) => {
                          setSelectedTreeArticleNum(artNum);
                          const art = inspectedLawDoc.articles.find((a) => a.articleNum === artNum);
                          setSelectedTreeParagraphNum(art?.paragraphs[0]?.paragraphNum ?? 1);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Article & Paragraph Picker (#artN-pM) */}
              {selectedTreeArticle && (
                <div className="space-y-2 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 p-2.5">
                  <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2">
                    <select
                      aria-label="条を選択"
                      value={selectedTreeArticle.articleNum}
                      onChange={(e) => {
                        const nextArt = e.target.value;
                        setSelectedTreeArticleNum(nextArt);
                        const art = inspectedLawDoc.articles.find((a) => a.articleNum === nextArt);
                        setSelectedTreeParagraphNum(art?.paragraphs[0]?.paragraphNum ?? 1);
                      }}
                      className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    >
                      {inspectedLawDoc.articles.slice(0, 300).map((art) => (
                        <option key={art.articleNum} value={art.articleNum}>
                          {art.title} {art.caption ? `(${art.caption})` : ''}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="項を選択"
                      value={selectedTreeParagraphNum}
                      onChange={(e) => setSelectedTreeParagraphNum(Number(e.target.value))}
                      className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    >
                      {selectedTreeArticle.paragraphs.map((p) => (
                        <option key={p.paragraphNum} value={p.paragraphNum}>
                          第{p.paragraphNum}項 ({p.anchor})
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-28 overflow-y-auto">
                    {selectedTreeArticle.paragraphs.find(
                      (p) => p.paragraphNum === selectedTreeParagraphNum,
                    )?.text ?? selectedTreeArticle.paragraphs[0]?.text}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {pickedParagraphCitation && (
                      <code className="font-mono text-[11px] text-brand dark:text-sky-300">
                        {pickedParagraphCitation.anchor}
                      </code>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pickedParagraphCitation && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await safeCopyToClipboard(pickedParagraphCitation.anchor);
                            setLawStatus(
                              res.ok
                                ? `条・項アンカー ${pickedParagraphCitation.anchor} をコピーしました。`
                                : res.errorMessage,
                            );
                          }}
                          className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
                        >
                          {pickedParagraphCitation.anchor} コピー
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSavePickedArticleSnapshot()}
                        className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold text-[11px]"
                      >
                        この条を保存 (LAW-)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Revision History */}
              {inspectedRevisions.length > 0 && (
                <details className="bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 p-2.5">
                  <summary className="cursor-pointer font-semibold flex items-center gap-1.5 text-[11px]">
                    <History className="w-3.5 h-3.5" />
                    <span>改正履歴（{inspectedRevisions.length}件）</span>
                  </summary>
                  <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 max-h-36 overflow-y-auto text-[11px]">
                    {inspectedRevisions.slice(0, 20).map((rev) => (
                      <div key={rev.revisionId} className="py-1.5 space-y-0.5">
                        <div className="font-semibold">
                          {rev.amendmentLawTitle || rev.revisionId}{' '}
                          {rev.currentRevisionStatus && (
                            <span className="font-mono text-[10px] text-brand dark:text-sky-300">
                              [{rev.currentRevisionStatus}]
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {rev.amendmentLawNum ? `${rev.amendmentLawNum} · ` : ''}
                          {rev.enforcementDateYmd ? `施行 ${rev.enforcementDateYmd}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
              <div className="text-[10px] text-slate-600 dark:text-slate-400">
                {inspectedLawDoc.officialAttribution}
              </div>
            </div>
          )}

          {/* Saved Laws */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <BookMarked className="w-3.5 h-3.5" /> 保存済み法令スナップショット（
                {allSavedLaws.length}件）
              </div>
              {!hasUsableLlmProfile && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                  <span>条文AI解説にはBYO-AI設定が必要です</span>
                  {onOpenAiSettings && (
                    <button
                      type="button"
                      onClick={onOpenAiSettings}
                      className="min-h-[44px] px-2.5 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
                    >
                      AI設定を開く
                    </button>
                  )}
                </div>
              )}
            </div>
            {allSavedLaws.length === 0 ? (
              <p className="text-xs text-slate-500">まだ保存済み法令はありません。</p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {allSavedLaws.map((rec) => {
                  const isFocused = focusedEntityId === rec.snapshot.lawRefId;
                  const chosenPara = savedParagraphChoice[rec.snapshot.lawRefId] ?? 1;
                  const paraCount = Math.max(1, rec.snapshot.paragraphs.length);
                  const artNormalized =
                    rec.snapshot.articleNum
                      .replace(/^第/, '')
                      .replace(/条$/, '')
                      .replace(/の/g, '_')
                      .trim() || '1';
                  const citeRes = egovLawParser.buildParagraphCitation(
                    rec.snapshot.lawRefId,
                    artNormalized,
                    chosenPara,
                  );
                  const citeLabel = citeRes.ok
                    ? citeRes.value.fullCitation
                    : `[${rec.snapshot.lawRefId}#art${artNormalized}-p${chosenPara}]`;
                  return (
                    <div
                      key={`${rec.scope}_${rec.snapshot.lawRefId}`}
                      data-entity-id={rec.snapshot.lawRefId}
                      className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                        isFocused
                          ? 'border-brand dark:border-sky-400 ring-1 ring-sky-400 bg-sky-50/40 dark:bg-sky-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <HumanFirstEntityTitle
                            title={`${rec.snapshot.lawTitle} ${rec.snapshot.articleNum}`}
                            kindLabel={rec.scope === 'global' ? '共通法令' : '事案法令'}
                            entityId={rec.snapshot.lawRefId}
                            displayMode="inline"
                            showSubtleId={true}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={treeBusy}
                            onClick={() =>
                              void handleLoadLawTreeAndRevisions(
                                rec.snapshot.lawId,
                                rec.snapshot.lawTitle,
                              )
                            }
                            className="min-h-[44px] px-2 text-[11px] text-brand dark:text-sky-400 hover:underline whitespace-nowrap"
                          >
                            構造・改正履歴
                          </button>
                          <select
                            aria-label={`${rec.snapshot.lawRefId} の項番号`}
                            value={chosenPara}
                            onChange={(e) =>
                              setSavedParagraphChoice((prev) => ({
                                ...prev,
                                [rec.snapshot.lawRefId]: Number(e.target.value),
                              }))
                            }
                            className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[10px]"
                          >
                            {Array.from({ length: paraCount }, (_, i) => i + 1).map((pNum) => (
                              <option key={pNum} value={pNum}>
                                第{pNum}項
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await safeCopyToClipboard(citeLabel);
                              if (!res.ok) {
                                setLawStatus(res.errorMessage);
                                return;
                              }
                              setCopiedLawId(rec.snapshot.lawRefId);
                              setTimeout(() => setCopiedLawId(null), 2000);
                            }}
                            className="min-h-[44px] px-2 text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap"
                          >
                            {copiedLawId === rec.snapshot.lawRefId ? '引用コピー済' : citeLabel}
                          </button>
                          <button
                            type="button"
                            disabled={aiBusy || !hasUsableLlmProfile}
                            title={
                              !hasUsableLlmProfile
                                ? '条文AI解説を利用するにはAI設定でプロファイルを有効化してください'
                                : undefined
                            }
                            onClick={() =>
                              handleExplainLaw(
                                rec.scope,
                                rec.snapshot.lawRefId,
                                rec.snapshot.lawTitle,
                                rec.snapshot.paragraphs.join('\n'),
                              )
                            }
                            className="min-h-[44px] px-2 text-[11px] text-brand dark:text-sky-400 hover:underline whitespace-nowrap disabled:opacity-40 disabled:no-underline"
                          >
                            AI解説
                          </button>
                        </div>
                      </div>
                      <details className="text-[11px] text-slate-500">
                        <summary className="cursor-pointer select-none py-1 hover:text-slate-700 dark:hover:text-slate-300">
                          移設・コピー・削除（GLK ⇄ Case Key）
                        </summary>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const direction =
                                rec.scope === 'case' ? 'case-to-global' : 'global-to-case';
                              requestConfirmation({
                                title:
                                  direction === 'case-to-global'
                                    ? `${rec.snapshot.lawRefId} を共通マスタ（GLK）へ移設しますか？`
                                    : `${rec.snapshot.lawRefId} をこの事案専用（Case Key）へ移設しますか？`,
                                description:
                                  'GLK ⇄ Case Key の2フェーズ再暗号化移設を実行します。他事案から参照中の場合は自動で安全ブロックされます。',
                                confirmLabel: '2フェーズ移設を実行',
                                onConfirm: async () => {
                                  const res = await migrateAssetBidirectional({
                                    assetKind: 'law',
                                    direction,
                                    assetId: rec.snapshot.lawRefId,
                                    mode: 'move',
                                  });
                                  setLawStatus(
                                    res.ok
                                      ? `${rec.snapshot.lawRefId} を${direction === 'case-to-global' ? '共通マスタ' : '現事案'}へ移設しました（${res.value.targetAssetId}）。`
                                      : res.error.message,
                                  );
                                },
                              });
                            }}
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>{rec.scope === 'case' ? '共通へ移設' : '事案へ移設'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const direction =
                                rec.scope === 'case' ? 'case-to-global' : 'global-to-case';
                              const res = await migrateAssetBidirectional({
                                assetKind: 'law',
                                direction,
                                assetId: rec.snapshot.lawRefId,
                                mode: 'independent-copy',
                              });
                              setLawStatus(
                                res.ok
                                  ? `${rec.snapshot.lawRefId} を${direction === 'case-to-global' ? '共通マスタ' : '現事案'}へ独立コピーしました（${res.value.targetAssetId}）。`
                                  : res.error.message,
                              );
                            }}
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            独立コピー
                          </button>
                          {rec.scope === 'case' && (
                            <button
                              type="button"
                              aria-label={`${rec.snapshot.lawRefId} をゴミ箱へ移動`}
                              onClick={() =>
                                requestConfirmation({
                                  title: `法令 ${rec.snapshot.lawRefId} をゴミ箱へ移動しますか？`,
                                  description:
                                    '論理削除として統合ゴミ箱へ移動します。いつでも復元できます。',
                                  confirmLabel: 'ゴミ箱へ移動',
                                  onConfirm: async () => {
                                    await transitionEntityTrashState({
                                      entityKind: 'law',
                                      entityId: rec.snapshot.lawRefId,
                                      action: 'move-to-trash',
                                    });
                                  },
                                })
                              }
                              className="min-h-[44px] px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ゴミ箱へ移動</span>
                            </button>
                          )}
                        </div>
                      </details>
                      <p className="text-slate-600 dark:text-slate-400 line-clamp-3 whitespace-pre-wrap">
                        {rec.snapshot.paragraphs.join('\n')}
                      </p>
                      <div className="text-[10px] text-slate-600 dark:text-slate-400">
                        {rec.snapshot.attribution}
                      </div>
                      {rec.aiExplanation && (
                        <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 text-[11px] whitespace-pre-wrap">
                          {maskText(rec.aiExplanation)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Independent Global e-Gov Law Cache Manager (U-10 / O-04 -> B-02) */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <EgovCachedLawsPanel
              items={egovCacheViewItems}
              kindOptions={EGOV_CACHE_KIND_CATALOG}
              selectedKind={egovCacheKindFilter}
              searchQuery={egovCacheSearchQuery}
              isLoading={egovCacheLoading}
              statusMessage={cacheNotice}
              onSelectKind={setEgovCacheKindFilter}
              onSearchQueryChange={setEgovCacheSearchQuery}
              onInspectItem={handleInspectCachedLaw}
              onPinToCaseAsLawNode={handlePinCachedLawToCase}
              onPinSearchHitAsLawNode={handlePinLawIdToCase}
              onRefreshItem={handleRefreshCachedLaw}
              onDeleteItem={handleDeleteCachedLaw}
              onClearAllCache={handleRequestClearPublicLawCache}
            />
          </div>
        </section>
      )}

      {/* Sub-View 3: BYO-AI 7 Insight Modes Engine */}
      {aiLawSubTab === 'ai-audit' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="w-4 h-4 text-brand dark:text-sky-400" />
              <span>BYO-AI 多角検証・気づき分析エンジン & 仮名化プロンプト</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-500">
            現在のAIエンジン：
            <strong className="text-slate-800 dark:text-slate-200">{activeAiProfile?.label}</strong>
            （外部クラウドAI選択時は送信前に仮名化本文の確認モーダルが必須表示されます）
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ai-insight-mode"
              className="block text-[11px] font-medium text-slate-500"
            >
              AI 検証・気づき分析モードを選択（全7モード）
            </label>
            <select
              id="ai-insight-mode"
              value={aiMode}
              onChange={(e) =>
                setAiMode(
                  parseOneOf(e.target.value, AI_INSIGHT_MODE_OPTIONS, 'timeline-contradiction'),
                )
              }
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              {CANONICAL_AI_INSIGHT_MODES.map((m) => (
                <option key={m.mode} value={m.mode}>
                  {m.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {selectedInsightMode.description}
            </p>
          </div>

          {(globalData.templates ?? []).some((t) => t.kind === 'ai-prompt') && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-500">共通AI指示テンプレート読込:</span>
              {(globalData.templates ?? [])
                .filter((t) => t.kind === 'ai-prompt')
                .map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setAiInput((prev) => `${tpl.body}\n\n${prev}`.trim())}
                    className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    + {tpl.title}
                  </button>
                ))}
            </div>
          )}

          <textarea
            rows={6}
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            placeholder="整理したい主張メモ・時系列・相談文を入力してください（送信時は登録済みの仮名辞書で自動マスキングされます）..."
            className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />

          {!hasUsableLlmProfile && (
            <div className="p-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-[11px] text-sky-900 dark:text-sky-200">
              {lawAiGuard?.allowed && lawAiGuard.notice
                ? lawAiGuard.notice
                : 'BYO-AIが未登録のため、ローカル仮名化ルールに基づく簡易プロンプト生成で実行します。AIから直接回答を得るには「設定・金庫 ＞ BYO-AI・仮名辞書」でAIを登録してください。'}
            </div>
          )}
          {lawAiGuard && !lawAiGuard.allowed && aiInput.trim().length === 0 && (
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-600 dark:text-slate-400">
              {lawAiGuard.reason}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={aiBusy || Boolean(lawAiGuard && !lawAiGuard.allowed)}
              onClick={handleRunInsight}
              className="min-h-[44px] px-4 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {aiBusy ? '解析実行中...' : '選択モードでAIチェックを実行'}
            </button>
            <button
              type="button"
              disabled={!aiInput.trim()}
              onClick={() => void handleCopyMaskedPrompt()}
              className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>
                {copiedPrompt ? '仮名化済みコピー完了' : '仮名化プロンプトをコピー（外部AI用）'}
              </span>
            </button>
          </div>

          {maskedPreview && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500">
                送信・コピーされた仮名化テキスト
              </div>
              <p className="text-xs font-mono whitespace-pre-wrap">{maskedPreview}</p>
            </div>
          )}

          {aiOutput && (
            <div className="p-3.5 rounded-lg bg-sky-50/50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 text-xs whitespace-pre-wrap leading-relaxed">
              {maskText(aiOutput)}
            </div>
          )}
        </section>
      )}

      {/* Unified Backlink Inspector for Saved Laws (LAW-) */}
      {(() => {
        const caseSavedLaws = activeCase.lawRefs.filter((l) => !l.softDeleted);
        const globalSavedLaws = globalData.lawBookmarks.filter((l) => !l.softDeleted);
        const targetLawId =
          focusedEntityId && focusedEntityId.startsWith('LAW-')
            ? focusedEntityId
            : (caseSavedLaws[0]?.snapshot.lawRefId ??
              globalSavedLaws[0]?.snapshot.lawRefId ??
              null);
        if (!targetLawId) return null;
        return (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <BacklinkInspectorPanel
              activeCase={activeCase}
              targetEntityId={targetLawId}
              maskText={maskText}
              onJumpToEntity={onJumpToGraph}
            />
          </section>
        );
      })()}

      {/* Mandatory External Cloud AI Pre-Send Confirmation Modal */}
      {pendingCloudSend && (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="外部クラウドAI送信前の仮名化本文確認"
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 shadow-xl text-xs"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold">外部クラウドAIへの送信前最終確認</h3>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  以下の仮名化済みテキストのみを外部API（
                  <code className="font-mono">{activeAiProfile?.baseUrl}</code>
                  ）へ送信します。実名や口座番号が残っていないか必ずご確認ください。
                </p>
              </div>
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              モード: {pendingCloudSend.systemPrompt}
            </div>
            <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] whitespace-pre-wrap max-h-56 overflow-y-auto">
              {pendingCloudSend.maskedText}
            </pre>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingCloudSend(null)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingCloudSend.onApproved;
                  setPendingCloudSend(null);
                  void fn();
                }}
                className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
              >
                確認して外部AIへ送信する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
