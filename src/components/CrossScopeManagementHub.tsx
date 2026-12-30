import {
  ArrowLeftRight,
  ArrowRight,
  Copy,
  FileText,
  FolderArchive,
  HardDrive,
  Pencil,
  Plus,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type React from 'react';
import { useMemo, useState } from 'react';
import type { PseudonymRule, StorageProviderId } from '../domain/contracts';
import type { ActorKind } from '../store/contracts';
import { useVault } from '../store/vaultStore';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import {
  ACTOR_KIND_OPTIONS as ACTOR_KIND_VALUES,
  DATA_SCOPE_OPTIONS,
  PSEUDONYM_CATEGORY_OPTIONS,
  parseOneOf,
  STORAGE_PROVIDER_OR_EMPTY_OPTIONS,
} from './ui/enumSelectParsers';
import {
  BYO_STORAGE_LOCAL_FIRST_CATALOG,
  DATA_SCOPE_CASE_FIRST_CATALOG,
  DATA_SCOPE_GLOBAL_FIRST_CATALOG,
} from './ui/selectCatalogs';

export type CrossScopeViewId =
  | 'cross-pseudonyms'
  | 'cross-actors'
  | 'cross-laws'
  | 'cross-assets'
  | 'cross-templates';

export interface CrossScopeManagementHubProps {
  readonly activeView: CrossScopeViewId;
}

const PSEUDONYM_CATEGORIES: readonly {
  readonly id: PseudonymRule['category'];
  readonly label: string;
}[] = [
  { id: 'unset', label: '未分類（あとで設定）' },
  { id: 'person', label: '人物名' },
  { id: 'org', label: '法人・団体' },
  { id: 'address', label: '住所・所在地' },
  { id: 'phone', label: '電話番号' },
  { id: 'email', label: 'メールアドレス' },
  { id: 'bank-account', label: '金融機関・口座番号' },
  { id: 'account-id', label: 'SNS・サービスID' },
  { id: 'property-vehicle', label: '物件名・車両ナンバー' },
  { id: 'case-ref', label: '事件番号・管理番号' },
  { id: 'other', label: 'その他' },
];

const ACTOR_KIND_OPTIONS: readonly { readonly id: ActorKind; readonly label: string }[] = [
  { id: 'unset', label: '未分類（あとで設定）' },
  { id: 'person', label: '個人' },
  { id: 'organization', label: '法人・会社・団体' },
  { id: 'department', label: '部署・支店・店舗' },
  { id: 'public-agency', label: '官公庁・裁判所・自治体' },
  { id: 'professional', label: '弁護士・司法書士・専門家' },
  { id: 'account-anonymous', label: 'SNSアカウント・匿名発信者' },
  { id: 'other', label: 'その他' },
];

const STORAGE_PROVIDER_LABELS: Readonly<Record<StorageProviderId, string>> = {
  'indexeddb-local': 'ローカル端末 (IndexedDB)',
  'google-drive': 'Google Drive',
  dropbox: 'Dropbox',
  'r2-s3': 'Cloudflare R2 / S3互換',
};

const TEMPLATE_CATEGORIES: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'certified-mail', label: '内容証明郵便' },
  { id: 'complaint', label: '訴状・申立書' },
  { id: 'answer', label: '答弁書・反論書面' },
  { id: 'brief', label: '準備書面・陳述書' },
  { id: 'evidence-list', label: '証拠説明書' },
  { id: 'other', label: 'その他書式' },
];

export const CrossScopeManagementHub: React.FC<CrossScopeManagementHubProps> = ({ activeView }) => {
  const {
    cases,
    activeCase,
    globalData,
    livePseudonymMode,
    maskText,
    addPseudonymRule,
    updatePseudonymRule,
    deletePseudonymRule,
    migratePseudonymRuleBidirectional,
    addActor,
    updateActor,
    migrateActorBidirectional,
    migrateAssetBidirectional,
    upsertGlobalTemplate,
    deleteGlobalTemplate,
    createDocumentFromGlobalTemplate,
    convertWorkingDocToGlobalTemplate,
    upsertCaseAiPrompt,
    deleteCaseAiPrompt,
    convertCaseAiPromptToGlobalTemplate,
    applyGlobalAiPromptToCase,
    setCasePreferredStorageProvider,
    selectCase,
    requestConfirmation,
  } = useVault();

  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    activeCase?.id ?? cases[0]?.id ?? '',
  );
  const [secondaryCaseId, setSecondaryCaseId] = useState<string>(
    cases.find((c) => c.id !== (activeCase?.id ?? cases[0]?.id))?.id ?? '',
  );
  const [transferMode, setTransferMode] = useState<'copy' | 'move'>('copy');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const migrationApiMode = transferMode === 'copy' ? 'independent-copy' : 'move';

  const primaryCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) ?? activeCase ?? cases[0] ?? null,
    [cases, selectedCaseId, activeCase],
  );
  const otherCases = useMemo(
    () => cases.filter((c) => c.id !== primaryCase?.id),
    [cases, primaryCase],
  );
  const effectiveSecondaryCaseId = useMemo(() => {
    if (otherCases.some((c) => c.id === secondaryCaseId)) return secondaryCaseId;
    return otherCases[0]?.id ?? '';
  }, [otherCases, secondaryCaseId]);

  const caseDisplayLabel = (caseId: string, title: string): string =>
    livePseudonymMode ? `事案 [${caseId}]` : title;

  // --- Pseudonym forms ---
  const [pseudoScope, setPseudoScope] = useState<'global' | 'case'>('global');
  const [pseudoReal, setPseudoReal] = useState('');
  const [pseudoAlias, setPseudoAlias] = useState('');
  const [pseudoCategory, setPseudoCategory] = useState<PseudonymRule['category']>('unset');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editingRuleScope, setEditingRuleScope] = useState<'global' | 'case'>('global');
  const [editReal, setEditReal] = useState('');
  const [editAlias, setEditAlias] = useState('');
  const [editCategory, setEditCategory] = useState<PseudonymRule['category']>('unset');

  // --- Actor forms ---
  const [actorScope, setActorScope] = useState<'global' | 'case'>('global');
  const [actorKind, setActorKind] = useState<ActorKind>('unset');
  const [actorRealName, setActorRealName] = useState('');
  const [actorAliasName, setActorAliasName] = useState('');
  const [actorRoleLabel, setActorRoleLabel] = useState('');
  const [actorBankMemo, setActorBankMemo] = useState('');
  const [editingActorId, setEditingActorId] = useState<string | null>(null);
  const [editingActorScope, setEditingActorScope] = useState<'global' | 'case'>('global');
  const [editActorReal, setEditActorReal] = useState('');
  const [editActorAlias, setEditActorAlias] = useState('');
  const [editActorRole, setEditActorRole] = useState('');
  const [editActorKind, setEditActorKind] = useState<ActorKind>('unset');
  const [editActorBankMemo, setEditActorBankMemo] = useState('');

  // --- Template & AI Prompt forms ---
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState<string>('certified-mail');
  const [tplBody, setTplBody] = useState('');
  const [promptTitle, setPromptTitle] = useState('');
  const [promptBody, setPromptBody] = useState('');
  const [promptScope, setPromptScope] = useState<'global' | 'case'>('case');

  const handleAddPseudonym = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pseudoReal.trim() || !pseudoAlias.trim()) return;
    await addPseudonymRule(
      pseudoScope,
      {
        realValue: pseudoReal.trim(),
        aliasValue: pseudoAlias.trim(),
        category: pseudoCategory,
      },
      pseudoScope === 'case' ? primaryCase?.id : undefined,
    );
    setPseudoReal('');
    setPseudoAlias('');
    setStatusMessage(
      `${pseudoScope === 'global' ? '全ワークスペース共通' : '対象ワークスペース'}へ仮名ルールを追加しました。`,
    );
  };

  const handleSavePseudonymEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRuleId) return;
    const res = await updatePseudonymRule(
      editingRuleScope,
      editingRuleId,
      {
        realValue: editReal.trim(),
        aliasValue: editAlias.trim(),
        category: editCategory,
      },
      editingRuleScope === 'case' ? primaryCase?.id : undefined,
    );
    if (res.ok) {
      setEditingRuleId(null);
      setStatusMessage('仮名ルールを更新しました。');
    }
  };

  const handleAddActor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actorRealName.trim() || !actorAliasName.trim()) return;
    if (actorScope === 'case' && primaryCase && activeCase?.id !== primaryCase.id) {
      selectCase(primaryCase.id);
    }
    const created = await addActor(actorScope, {
      kind: actorKind,
      realName: actorRealName.trim(),
      aliasName: actorAliasName.trim(),
      roleLabel: actorRoleLabel.trim() || '関係者',
      bankAccountMemo: actorBankMemo.trim() || undefined,
      chatAliases: [],
      notes: '',
    });
    if (created) {
      setActorRealName('');
      setActorAliasName('');
      setActorRoleLabel('');
      setActorBankMemo('');
      setActorKind('unset');
      setStatusMessage('人物・法人マスタを登録しました。');
    }
  };

  const handleSaveActorEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActorId) return;
    await updateActor(editingActorScope, editingActorId, {
      realName: editActorReal.trim(),
      aliasName: editActorAlias.trim(),
      roleLabel: editActorRole.trim(),
      kind: editActorKind,
      bankAccountMemo: editActorBankMemo.trim() || undefined,
    });
    setEditingActorId(null);
    setStatusMessage('人物・法人情報を更新しました。');
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return;
    await upsertGlobalTemplate({
      kind: 'document-template',
      title: tplTitle.trim(),
      category: tplCategory,
      body: tplBody,
    });
    setTplTitle('');
    setTplBody('');
    setStatusMessage('共通書式テンプレートを保存しました。');
  };

  const handleAddAiPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptTitle.trim() || !promptBody.trim()) return;
    if (promptScope === 'global') {
      await upsertGlobalTemplate({
        kind: 'ai-prompt',
        title: promptTitle.trim(),
        category: 'ai-prompt',
        body: promptBody,
      });
      setPromptTitle('');
      setPromptBody('');
      setStatusMessage('共通AIプロンプト雛形を保存しました。');
      return;
    }
    await upsertCaseAiPrompt(
      {
        title: promptTitle.trim(),
        category: 'custom',
        body: promptBody,
      },
      primaryCase?.id,
    );
    setPromptTitle('');
    setPromptBody('');
    setStatusMessage('ワークスペース固有AIプロンプトを保存しました。');
  };

  const headerMeta: Readonly<
    Record<
      CrossScopeViewId,
      {
        readonly title: string;
        readonly subtitle: string;
        readonly icon: React.ComponentType<{ className?: string }>;
      }
    >
  > = {
    'cross-pseudonyms': {
      title: '仮名ルール横断管理（全ワークスペース共通 ⇔ 各ワークスペース）',
      subtitle:
        '全ワークスペース共通の仮名辞書と各ワークスペース固有の仮名ルールを2ペインで一覧し、追加・編集・相互複製/移動できます。',
      icon: ShieldCheck,
    },
    'cross-actors': {
      title: '人物・法人・口座情報 横断管理（共通 ⇔ 事案 ⇔ 別事案）',
      subtitle:
        '関係者マスタおよび振込先口座メモを共通マスタと各ワークスペース間で相互コピー・移動・編集できます。',
      icon: Users,
    },
    'cross-laws': {
      title: '法令参照 横断管理（共通ブックマーク ⇔ 各ワークスペース）',
      subtitle:
        'e-Gov 等から保存した法令スナップショットを共通ブックマークとワークスペース間で相互展開します。',
      icon: Scale,
    },
    'cross-assets': {
      title: '共通資料・書証・文書 横断管理（共通 ⇔ 事案 ⇔ 別事案）',
      subtitle:
        '原本証跡や作成文書を共通資料室と各ワークスペース（および別ワークスペース間）で安全に相互変換・移設します。',
      icon: FolderArchive,
    },
    'cross-templates': {
      title: '書式テンプレート・AIプロンプト・事案別クラウド設定 横断管理',
      subtitle:
        '書式テンプレートとAIプロンプト雛形の共通化・事案適用に加え、全ワークスペースの保存先クラウド上書き設定を一覧確認できます。',
      icon: Sparkles,
    },
  };

  const currentMeta = headerMeta[activeView];
  const HeaderIcon = currentMeta.icon;

  return (
    <div className="space-y-5">
      {/* Top Scope & Target Workspace Control Bar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-brand dark:text-sky-300 flex items-center gap-2">
              <HeaderIcon className="w-5 h-5 shrink-0" />
              <span>{currentMeta.title}</span>
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {currentMeta.subtitle}
            </p>
          </div>
        </div>

        {!primaryCase && (
          <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
            事案ワークスペースが未作成です。事案依存の複製・移設や個別編集を行うには、先に事案を作成・選択してください。
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="space-y-1">
            <label
              htmlFor="cross-target-case"
              className="block font-semibold text-slate-700 dark:text-slate-300"
            >
              対象ワークスペース（右ペイン）
            </label>
            <select
              id="cross-target-case"
              value={primaryCase?.id ?? ''}
              disabled={cases.length === 0}
              onChange={(e) => {
                setSelectedCaseId(e.target.value);
                selectCase(e.target.value);
              }}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
            >
              {cases.length === 0 ? (
                <option value="">先に事案を作成・選択してください</option>
              ) : (
                cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {caseDisplayLabel(c.id, c.title)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="cross-secondary-case"
              className="block font-semibold text-slate-700 dark:text-slate-300"
            >
              別ワークスペース間 転送先
            </label>
            <select
              id="cross-secondary-case"
              value={effectiveSecondaryCaseId}
              disabled={otherCases.length === 0}
              onChange={(e) => setSecondaryCaseId(e.target.value)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
            >
              {otherCases.length === 0 ? (
                <option value="">他のワークスペースなし（1件のみ）</option>
              ) : (
                otherCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {caseDisplayLabel(c.id, c.title)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1">
            <span className="block font-semibold text-slate-700 dark:text-slate-300">
              相互変換モード
            </span>
            <div className="grid grid-cols-2 rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setTransferMode('copy')}
                className={`min-h-[44px] px-2 font-semibold flex items-center justify-center gap-1 ${
                  transferMode === 'copy'
                    ? 'bg-brand text-white dark:bg-sky-600'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>複製（コピー）</span>
              </button>
              <button
                type="button"
                onClick={() => setTransferMode('move')}
                className={`min-h-[44px] px-2 font-semibold flex items-center justify-center gap-1 ${
                  transferMode === 'move'
                    ? 'bg-brand text-white dark:bg-sky-600'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>移動（移設）</span>
              </button>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50/80 dark:bg-sky-950/40 px-3 py-2 text-xs text-sky-950 dark:text-sky-100 flex items-center justify-between gap-2">
            <span>{maskText(statusMessage)}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="underline text-[11px] shrink-0"
            >
              閉じる
            </button>
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* VIEW 1: PSEUDONYM RULES CROSS-SCOPE 2-PANE                            */}
      {/* ===================================================================== */}
      {activeView === 'cross-pseudonyms' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddPseudonym}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs items-end"
          >
            <div>
              <label htmlFor="ps-scope" className="block font-medium mb-1">
                登録先スコープ
              </label>
              <select
                id="ps-scope"
                value={pseudoScope}
                onChange={(e) =>
                  setPseudoScope(parseOneOf(e.target.value, DATA_SCOPE_OPTIONS, 'case'))
                }
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {DATA_SCOPE_GLOBAL_FIRST_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ps-cat" className="block font-medium mb-1">
                種別
              </label>
              <select
                id="ps-cat"
                value={pseudoCategory}
                onChange={(e) =>
                  setPseudoCategory(parseOneOf(e.target.value, PSEUDONYM_CATEGORY_OPTIONS, 'other'))
                }
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {PSEUDONYM_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ps-real" className="block font-medium mb-1">
                実名・機微文字列
              </label>
              <input
                id="ps-real"
                type="text"
                required
                value={pseudoReal}
                onChange={(e) => setPseudoReal(e.target.value)}
                placeholder="例：山田太郎 / 090-1234-5678"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="ps-alias" className="block font-medium mb-1">
                置換後の仮名
              </label>
              <input
                id="ps-alias"
                type="text"
                required
                value={pseudoAlias}
                onChange={(e) => setPseudoAlias(e.target.value)}
                placeholder="例：相手方A / [電話番号1]"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>ルール追加</span>
            </button>
          </form>

          {editingRuleId && (
            <form
              onSubmit={handleSavePseudonymEdit}
              className="rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs items-end"
            >
              <label className="block">
                <span className="block font-medium mb-1">実名・機微文字列（編集）</span>
                <input
                  type="text"
                  required
                  value={editReal}
                  onChange={(e) => setEditReal(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block">
                <span className="block font-medium mb-1">仮名（編集）</span>
                <input
                  type="text"
                  required
                  value={editAlias}
                  onChange={(e) => setEditAlias(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block">
                <span className="block font-medium mb-1">種別</span>
                <select
                  value={editCategory}
                  onChange={(e) =>
                    setEditCategory(parseOneOf(e.target.value, PSEUDONYM_CATEGORY_OPTIONS, 'other'))
                  }
                  className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PSEUDONYM_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={() => setEditingRuleId(null)}
                  className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  取消
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left Pane: Global Pseudonym Rules */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-brand dark:text-sky-300">
                  全ワークスペース共通（{globalData.pseudonymRules.length}件）
                </h2>
              </div>
              {globalData.pseudonymRules.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  共通の仮名ルールはまだ登録されていません。
                </p>
              ) : (
                <div className="space-y-2">
                  {globalData.pseudonymRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 font-medium">
                          <span>{livePseudonymMode ? '●●●●（実名非表示）' : rule.realValue}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span className="font-bold text-brand dark:text-sky-300">
                            {rule.aliasValue}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {rule.category}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {primaryCase && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await migratePseudonymRuleBidirectional({
                                ruleId: rule.id,
                                direction: 'global-to-case',
                                mode: migrationApiMode,
                                targetCaseId: primaryCase.id,
                              });
                              if (res.ok) {
                                setStatusMessage(
                                  `共通ルールを「${caseDisplayLabel(primaryCase.id, primaryCase.title)}」へ${transferMode === 'copy' ? '複製' : '移動'}しました。`,
                                );
                              }
                            }}
                            className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                            <span>事案へ{transferMode === 'copy' ? '複製' : '移動'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRuleId(rule.id);
                            setEditingRuleScope('global');
                            setEditReal(rule.realValue);
                            setEditAlias(rule.aliasValue);
                            setEditCategory(rule.category);
                          }}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirmation({
                              title: '共通仮名ルールを削除しますか？',
                              description: `「${rule.aliasValue}」の仮名ルールを削除します。`,
                              confirmLabel: '削除する',
                              tone: 'danger',
                              onConfirm: async () => {
                                await deletePseudonymRule('global', rule.id);
                              },
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Right Pane: Case-Scoped Pseudonym Rules */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h2 className="text-sm font-bold text-brand dark:text-sky-300">
                対象ワークスペース固有（{primaryCase?.pseudonymRules.length ?? 0}件）
              </h2>
              {!primaryCase || primaryCase.pseudonymRules.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  このワークスペース固有の仮名ルールはありません。
                </p>
              ) : (
                <div className="space-y-2">
                  {primaryCase.pseudonymRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 font-medium">
                          <span>{livePseudonymMode ? '●●●●（実名非表示）' : rule.realValue}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span className="font-bold text-brand dark:text-sky-300">
                            {rule.aliasValue}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {rule.category}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await migratePseudonymRuleBidirectional({
                              ruleId: rule.id,
                              direction: 'case-to-global',
                              mode: migrationApiMode,
                              sourceCaseId: primaryCase.id,
                            });
                            if (res.ok) {
                              setStatusMessage(
                                `仮名ルールを全ワークスペース共通へ${transferMode === 'copy' ? '複製' : '昇格移動'}しました。`,
                              );
                            }
                          }}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>共通へ{transferMode === 'copy' ? '複製' : '昇格'}</span>
                        </button>
                        {effectiveSecondaryCaseId && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await migratePseudonymRuleBidirectional({
                                ruleId: rule.id,
                                direction: 'case-to-case',
                                mode: migrationApiMode,
                                sourceCaseId: primaryCase.id,
                                targetCaseId: effectiveSecondaryCaseId,
                              });
                              if (res.ok) {
                                setStatusMessage(
                                  `別ワークスペースへ仮名ルールを${transferMode === 'copy' ? '複製' : '移動'}しました。`,
                                );
                              }
                            }}
                            className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                            <span>別事案へ{transferMode === 'copy' ? '複製' : '移動'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRuleId(rule.id);
                            setEditingRuleScope('case');
                            setEditReal(rule.realValue);
                            setEditAlias(rule.aliasValue);
                            setEditCategory(rule.category);
                          }}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編集</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirmation({
                              title: '事案固有の仮名ルールを削除しますか？',
                              description: `「${rule.aliasValue}」を削除します。`,
                              confirmLabel: '削除する',
                              tone: 'danger',
                              onConfirm: async () => {
                                await deletePseudonymRule('case', rule.id, primaryCase.id);
                              },
                            })
                          }
                          className="min-h-[36px] px-2.5 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>削除</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: ACTORS & BANK ACCOUNT MEMO CROSS-SCOPE 2-PANE                 */}
      {/* ===================================================================== */}
      {activeView === 'cross-actors' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddActor}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
          >
            <label className="block">
              <span className="block font-medium mb-1">登録先スコープ</span>
              <select
                value={actorScope}
                onChange={(e) =>
                  setActorScope(parseOneOf(e.target.value, DATA_SCOPE_OPTIONS, 'case'))
                }
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {DATA_SCOPE_GLOBAL_FIRST_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block font-medium mb-1">区分（未分類も可）</span>
              <select
                value={actorKind}
                onChange={(e) =>
                  setActorKind(parseOneOf(e.target.value, ACTOR_KIND_VALUES, 'unset'))
                }
                className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ACTOR_KIND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block font-medium mb-1">実名・名称</span>
              <input
                type="text"
                required
                value={actorRealName}
                onChange={(e) => setActorRealName(e.target.value)}
                placeholder="例：株式会社サンプル / 山田太郎"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block">
              <span className="block font-medium mb-1">仮名（マスク時表示）</span>
              <input
                type="text"
                required
                value={actorAliasName}
                onChange={(e) => setActorAliasName(e.target.value)}
                placeholder="例：相手方会社A / 甲氏"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block">
              <span className="block font-medium mb-1">役割・立場</span>
              <input
                type="text"
                value={actorRoleLabel}
                onChange={(e) => setActorRoleLabel(e.target.value)}
                placeholder="例：取引先・貸主・代理人"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block">
              <span className="block font-medium mb-1">振込先口座・金融機関メモ（任意）</span>
              <input
                type="text"
                value={actorBankMemo}
                onChange={(e) => setActorBankMemo(e.target.value)}
                placeholder="例：○○銀行 △△支店 普通 1234567"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>人物・法人を登録</span>
              </button>
            </div>
          </form>

          {editingActorId && (
            <form
              onSubmit={handleSaveActorEdit}
              className="rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
            >
              <label className="block">
                <span className="block font-medium mb-1">実名・名称</span>
                <input
                  type="text"
                  required
                  value={editActorReal}
                  onChange={(e) => setEditActorReal(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block">
                <span className="block font-medium mb-1">仮名</span>
                <input
                  type="text"
                  required
                  value={editActorAlias}
                  onChange={(e) => setEditActorAlias(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block">
                <span className="block font-medium mb-1">区分</span>
                <select
                  value={editActorKind}
                  onChange={(e) =>
                    setEditActorKind(parseOneOf(e.target.value, ACTOR_KIND_VALUES, 'unset'))
                  }
                  className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ACTOR_KIND_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block font-medium mb-1">役割</span>
                <input
                  type="text"
                  value={editActorRole}
                  onChange={(e) => setEditActorRole(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="block font-medium mb-1">振込先口座メモ</span>
                <input
                  type="text"
                  value={editActorBankMemo}
                  onChange={(e) => setEditActorBankMemo(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingActorId(null)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
                >
                  変更を保存
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <h2 className="text-sm font-bold text-brand dark:text-sky-300">
                全ワークスペース共通マスタ（{globalData.actors.length}件）
              </h2>
              {globalData.actors.map((act) => (
                <div
                  key={act.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold">
                      <span className="font-mono text-brand dark:text-sky-300 mr-1.5">
                        {act.id}
                      </span>
                      <span>
                        {livePseudonymMode ? act.aliasName : `${act.realName}（${act.aliasName}）`}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">{act.roleLabel}</span>
                  </div>
                  {act.bankAccountMemo && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      口座メモ: {maskText(act.bankAccountMemo)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {primaryCase && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateActorBidirectional({
                            actorId: act.id,
                            direction: 'global-to-case',
                            targetCaseId: primaryCase.id,
                            mode: migrationApiMode,
                          });
                          if (res.ok)
                            setStatusMessage('共通マスタからワークスペースへ反映しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        事案へ{transferMode === 'copy' ? '複製' : '移動'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingActorId(act.id);
                        setEditingActorScope('global');
                        setEditActorReal(act.realName);
                        setEditActorAlias(act.aliasName);
                        setEditActorRole(act.roleLabel);
                        setEditActorKind(act.kind);
                        setEditActorBankMemo(act.bankAccountMemo ?? '');
                      }}
                      className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      編集
                    </button>
                  </div>
                </div>
              ))}
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <h2 className="text-sm font-bold text-brand dark:text-sky-300">
                対象ワークスペース固有（
                {primaryCase?.actors.filter((a) => !a.softDeleted).length ?? 0}件）
              </h2>
              {(primaryCase?.actors ?? [])
                .filter((a) => !a.softDeleted)
                .map((act) => (
                  <div
                    key={act.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold">
                        <span className="font-mono text-brand dark:text-sky-300 mr-1.5">
                          {act.id}
                        </span>
                        <span>
                          {livePseudonymMode
                            ? act.aliasName
                            : `${act.realName}（${act.aliasName}）`}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500">{act.roleLabel}</span>
                    </div>
                    {act.bankAccountMemo && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        口座メモ: {maskText(act.bankAccountMemo)}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateActorBidirectional({
                            actorId: act.id,
                            direction: 'case-to-global',
                            sourceCaseId: primaryCase?.id,
                            mode: migrationApiMode,
                          });
                          if (res.ok)
                            setStatusMessage('ワークスペース人物を共通マスタへ反映しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        共通へ{transferMode === 'copy' ? '複製' : '昇格'}
                      </button>
                      {effectiveSecondaryCaseId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await migrateActorBidirectional({
                              actorId: act.id,
                              direction: 'case-to-case',
                              sourceCaseId: primaryCase?.id,
                              targetCaseId: effectiveSecondaryCaseId,
                              mode: migrationApiMode,
                            });
                            if (res.ok) setStatusMessage('別ワークスペースへ人物を反映しました。');
                          }}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          別事案へ{transferMode === 'copy' ? '複製' : '移動'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingActorId(act.id);
                          setEditingActorScope('case');
                          setEditActorReal(act.realName);
                          setEditActorAlias(act.aliasName);
                          setEditActorRole(act.roleLabel);
                          setEditActorKind(act.kind);
                          setEditActorBankMemo(act.bankAccountMemo ?? '');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        編集
                      </button>
                    </div>
                  </div>
                ))}
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: LAW REFS CROSS-SCOPE 2-PANE                                   */}
      {/* ===================================================================== */}
      {activeView === 'cross-laws' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300">
              共通法令ブックマーク（{globalData.lawBookmarks.length}件）
            </h2>
            {globalData.lawBookmarks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                共通ブックマークされた法令はありません。
              </p>
            ) : (
              globalData.lawBookmarks.map((law) => (
                <div
                  key={law.snapshot.lawRefId}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                >
                  <div className="font-semibold">
                    {law.snapshot.lawTitle} {law.snapshot.articleNum}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                    {law.snapshot.paragraphs.join(' ')}
                  </p>
                  {primaryCase && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await migrateAssetBidirectional({
                          assetKind: 'law',
                          assetId: law.snapshot.lawRefId,
                          direction: 'global-to-case',
                          mode: migrationApiMode,
                          targetCaseId: primaryCase.id,
                        });
                        if (res.ok) setStatusMessage('法令スナップショットを事案へ反映しました。');
                      }}
                      className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      事案へ{transferMode === 'copy' ? '複製' : '移動'}
                    </button>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300">
              対象ワークスペースの根拠法令（
              {primaryCase?.lawRefs.filter((l) => !l.softDeleted).length ?? 0}件）
            </h2>
            {(primaryCase?.lawRefs ?? [])
              .filter((l) => !l.softDeleted)
              .map((law) => (
                <div
                  key={law.snapshot.lawRefId}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                >
                  <div className="font-semibold">
                    {law.snapshot.lawTitle} {law.snapshot.articleNum}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await migrateAssetBidirectional({
                          assetKind: 'law',
                          assetId: law.snapshot.lawRefId,
                          direction: 'case-to-global',
                          mode: migrationApiMode,
                          sourceCaseId: primaryCase?.id,
                        });
                        if (res.ok) setStatusMessage('法令を共通ブックマークへ反映しました。');
                      }}
                      className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      共通へ{transferMode === 'copy' ? '複製' : '昇格'}
                    </button>
                    {effectiveSecondaryCaseId && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateAssetBidirectional({
                            assetKind: 'law',
                            assetId: law.snapshot.lawRefId,
                            direction: 'case-to-case',
                            mode: migrationApiMode,
                            sourceCaseId: primaryCase?.id,
                            targetCaseId: effectiveSecondaryCaseId,
                          });
                          if (res.ok) setStatusMessage('別ワークスペースへ法令を反映しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        別事案へ{transferMode === 'copy' ? '複製' : '移動'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 4: EVIDENCE & WORKING DOCS CROSS-SCOPE 2-PANE                    */}
      {/* ===================================================================== */}
      {activeView === 'cross-assets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300">
              共通資料室（証跡 {(globalData.evidences ?? []).length}件 / 文書{' '}
              {(globalData.documents ?? []).length}件）
            </h2>
            <div className="space-y-2">
              {(globalData.evidences ?? []).map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <HumanFirstEntityTitle
                      title={maskText(ev.title)}
                      kindLabel="共通証跡"
                      entityId={ev.id}
                      displayMode="compact"
                      showSubtleId={true}
                    />
                  </div>
                  {primaryCase && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await migrateAssetBidirectional({
                          assetKind: 'evidence',
                          assetId: ev.id,
                          direction: 'global-to-case',
                          mode: migrationApiMode,
                          targetCaseId: primaryCase.id,
                        });
                        if (res.ok) setStatusMessage('共通証跡をワークスペースへ移設しました。');
                      }}
                      className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      事案へ{transferMode === 'copy' ? '複製' : '移動'}
                    </button>
                  )}
                </div>
              ))}
              {(globalData.documents ?? []).map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <HumanFirstEntityTitle
                      title={maskText(doc.title)}
                      kindLabel="共通文書"
                      entityId={doc.id}
                      displayMode="compact"
                      showSubtleId={true}
                    />
                  </div>
                  {primaryCase && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await migrateAssetBidirectional({
                          assetKind: 'document',
                          assetId: doc.id,
                          direction: 'global-to-case',
                          mode: migrationApiMode,
                          targetCaseId: primaryCase.id,
                        });
                        if (res.ok) setStatusMessage('共通文書をワークスペースへ反映しました。');
                      }}
                      className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      事案へ{transferMode === 'copy' ? '複製' : '移動'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300">
              対象ワークスペース資産（証跡{' '}
              {primaryCase?.evidences.filter((e) => !e.softDeleted).length ?? 0}件 / 文書{' '}
              {primaryCase?.documents.filter((d) => !d.softDeleted).length ?? 0}件）
            </h2>
            <div className="space-y-2">
              {(primaryCase?.evidences ?? [])
                .filter((e) => !e.softDeleted)
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                  >
                    <div className="min-w-0">
                      <HumanFirstEntityTitle
                        title={maskText(ev.title)}
                        kindLabel="事案証跡"
                        entityId={ev.id}
                        displayMode="compact"
                        showSubtleId={true}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateAssetBidirectional({
                            assetKind: 'evidence',
                            assetId: ev.id,
                            direction: 'case-to-global',
                            mode: migrationApiMode,
                            sourceCaseId: primaryCase?.id,
                          });
                          if (res.ok) setStatusMessage('証跡を共通資料室へ反映しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        共通へ{transferMode === 'copy' ? '複製' : '移設'}
                      </button>
                      {effectiveSecondaryCaseId && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await migrateAssetBidirectional({
                              assetKind: 'evidence',
                              assetId: ev.id,
                              direction: 'case-to-case',
                              mode: migrationApiMode,
                              sourceCaseId: primaryCase?.id,
                              targetCaseId: effectiveSecondaryCaseId,
                            });
                            if (res.ok) setStatusMessage('別ワークスペースへ証跡を移設しました。');
                          }}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          別事案へ{transferMode === 'copy' ? '複製' : '移設'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              {(primaryCase?.documents ?? [])
                .filter((d) => !d.softDeleted)
                .map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                  >
                    <div className="min-w-0">
                      <HumanFirstEntityTitle
                        title={maskText(doc.title)}
                        kindLabel="事案文書"
                        entityId={doc.id}
                        displayMode="compact"
                        showSubtleId={true}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateAssetBidirectional({
                            assetKind: 'document',
                            assetId: doc.id,
                            direction: 'case-to-global',
                            mode: migrationApiMode,
                            sourceCaseId: primaryCase?.id,
                          });
                          if (res.ok) setStatusMessage('作成文書を共通資料室へ反映しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        共通へ{transferMode === 'copy' ? '複製' : '移設'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await convertWorkingDocToGlobalTemplate({
                            docId: doc.id,
                            sanitizeWithPseudonyms: true,
                          });
                          if (res.ok)
                            setStatusMessage('作成文書を共通書式テンプレートへ登録しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        書式雛形として登録
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 5: TEMPLATES, AI PROMPTS & CLOUD STORAGE OVERRIDE MATRIX         */}
      {/* ===================================================================== */}
      {activeView === 'cross-templates' && (
        <div className="space-y-5">
          {/* Document Templates */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300 flex items-center gap-1.5">
              <FileText className="w-4 h-4" />
              <span>書式テンプレート（共通 ⇔ 事案文書）</span>
            </h2>
            <form
              onSubmit={handleAddTemplate}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
            >
              <input
                type="text"
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="テンプレート名（例：内容証明 催告書雛形）"
                className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
              >
                共通テンプレートを保存
              </button>
              <textarea
                rows={3}
                required
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="本文テンプレート（Markdown可）"
                className="sm:col-span-3 p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </form>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {(globalData.templates ?? [])
                .filter((t) => t.kind !== 'ai-prompt')
                .map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2"
                  >
                    <div className="font-semibold">{maskText(tpl.title)}</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await createDocumentFromGlobalTemplate({
                            templateId: tpl.id,
                          });
                          if (res.ok) setStatusMessage('テンプレートから事案文書を作成しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        対象事案へ文書生成
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteGlobalTemplate(tpl.id)}
                        className="min-h-[36px] px-2.5 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                      >
                        削除
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>

          {/* AI Prompt Templates (Global <-> Case) */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>AIプロンプト雛形（共通 ⇔ 事案固有）</span>
            </h2>
            <form
              onSubmit={handleAddAiPrompt}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
            >
              <select
                value={promptScope}
                onChange={(e) =>
                  setPromptScope(parseOneOf(e.target.value, DATA_SCOPE_OPTIONS, 'case'))
                }
                className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {DATA_SCOPE_CASE_FIRST_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={promptTitle}
                onChange={(e) => setPromptTitle(e.target.value)}
                placeholder="プロンプト名（例：矛盾点・反論想定チェック）"
                className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
              >
                プロンプト保存
              </button>
              <textarea
                rows={2}
                required
                value={promptBody}
                onChange={(e) => setPromptBody(e.target.value)}
                placeholder="AI相談で再利用する指示文"
                className="sm:col-span-3 p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="space-y-2">
                <div className="font-semibold text-slate-600 dark:text-slate-400">
                  共通AIプロンプト
                </div>
                {(globalData.templates ?? [])
                  .filter((t) => t.kind === 'ai-prompt')
                  .map((tpl) => (
                    <div
                      key={tpl.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                    >
                      <div className="font-semibold">{maskText(tpl.title)}</div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">
                        {maskText(tpl.body)}
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await applyGlobalAiPromptToCase({
                            templateId: tpl.id,
                            targetCaseId: primaryCase?.id,
                          });
                          if (res.ok) setStatusMessage('共通AIプロンプトを事案へ適用しました。');
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        対象事案へ複製適用
                      </button>
                    </div>
                  ))}
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-slate-600 dark:text-slate-400">
                  対象ワークスペース固有AIプロンプト
                </div>
                {(primaryCase?.aiPrompts ?? []).map((pr) => (
                  <div
                    key={pr.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                  >
                    <div className="font-semibold">{maskText(pr.title)}</div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{maskText(pr.body)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await convertCaseAiPromptToGlobalTemplate({
                            promptId: pr.id,
                            sourceCaseId: primaryCase?.id,
                            sanitizeWithPseudonyms: true,
                          });
                          if (res.ok) {
                            setStatusMessage('事案AIプロンプトを共通雛形へ昇格しました。');
                          }
                        }}
                        className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        共通雛形へ昇格
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteCaseAiPrompt(pr.id, primaryCase?.id)}
                        className="min-h-[36px] px-2.5 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                      >
                        削除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Cross-Workspace Cloud Storage Provider Override Overview */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-brand dark:text-sky-300 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4" />
              <span>全ワークスペースのクラウド保存先上書き一覧</span>
            </h2>
            <div className="space-y-2 text-xs">
              {cases.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold">{caseDisplayLabel(c.id, c.title)}</div>
                    <div className="text-[11px] text-slate-500">
                      現在:{' '}
                      {c.preferredStorageProvider
                        ? STORAGE_PROVIDER_LABELS[c.preferredStorageProvider]
                        : '全体設定に従う（既定）'}
                    </div>
                  </div>
                  <select
                    aria-label={`${caseDisplayLabel(c.id, c.title)}の保存先プロバイダ`}
                    value={c.preferredStorageProvider ?? ''}
                    onChange={(e) => {
                      const val = parseOneOf(e.target.value, STORAGE_PROVIDER_OR_EMPTY_OPTIONS, '');
                      void setCasePreferredStorageProvider(c.id, val === '' ? null : val);
                    }}
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">全体設定に従う</option>
                    {BYO_STORAGE_LOCAL_FIRST_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
