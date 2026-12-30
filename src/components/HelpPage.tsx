import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Cloud,
  HelpCircle,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import appCrestImg from '../assets/images/shokoban_app_icon_1796983560510.jpg';
import { aiConsultantToolEngine } from '../domain/ai/aiConsultantToolEngine';
import { SHOKOBAN_HELP_TOPICS } from '../domain/ai/shokobanHelpKnowledgeBase';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import { PwaInstallControl } from './PwaInstallControl';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';

export type CanonicalHelpSectionId = 'guide' | 'security' | 'modes' | 'faq';
export type HelpSectionId = CanonicalHelpSectionId | 'tech-spec' | 'self-host' | 'disclaimer';

function normalizeHelpSection(section?: HelpSectionId): CanonicalHelpSectionId {
  switch (section) {
    case 'security':
    case 'tech-spec':
      return 'security';
    case 'modes':
    case 'self-host':
      return 'modes';
    case 'faq':
    case 'disclaimer':
      return 'faq';
    default:
      return 'guide';
  }
}

const HELP_SECTIONS: readonly {
  readonly id: CanonicalHelpSectionId;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'guide', label: '操作ガイド', icon: BookOpen },
  { id: 'security', label: '暗号・セキュリティ仕様', icon: ShieldCheck },
  { id: 'modes', label: '同期モード・セルフホスト', icon: Cloud },
  { id: 'faq', label: 'FAQ・法的免責', icon: HelpCircle },
];

const FAQ_ENTRIES: readonly { readonly question: string; readonly answer: string }[] = [
  {
    question: 'マスターパスフレーズを忘れてしまいました。運営者に復旧してもらえますか？',
    answer:
      'ゼロ知識暗号化（E2EE）のため、運営者・開発者はパスフレーズや復号鍵を一切保持していません。金庫作成時に控えた24語リカバリーキーを使えば、ご自身でマスター鍵を復元し新しいパスフレーズを設定できます。',
  },
  {
    question: '「画面の一時目隠し」と「金庫の完全ロック」はどう違いますか？',
    answer:
      '画面の一時目隠しは離席・覗き見対策として画面を即座に覆い、再認証有効時間内であればパスフレーズ入力なしで復帰できます。金庫の完全ロックは RAM 上の暗号鍵を即座にゼロ上書き消去し、次回は必ずマスターパスフレーズでの解錠が必要になります。',
  },
  {
    question: '仮名ルールや関係者・書式を別のワークスペースでも使い回せますか？',
    answer:
      '左メニュー「横断管理（共通 ⇔ 事案）」から、全ワークスペース共通マスタと各ワークスペース（および別ワークスペース間）の相互移動・複製・編集を1画面で行えます。',
  },
  {
    question: 'AI相談を使うと、証拠データや実名が外部サーバーへ送信されますか？',
    answer:
      'デフォルトでローカル完結であり、外部AIへ送信する際は必ず送信内容プレビュー（仮名化済みテキスト）の明示承認モーダルを表示します。また、ご自身のローカルLLM（Ollama / LM Studio 等）へ接続すれば端末外へ一切送信せずにAI相談を行えます。',
  },
  {
    question: 'ゴミ箱へ入れた証拠やノードはすぐに消えてしまいますか？',
    answer:
      'いいえ。ゴミ箱へ移動した項目は「ゴミ箱」ビューからいつでもワンクリックで復元できます。完全消去する場合のみ、現物（サムネイル・ファイル名・ハッシュ・内容要約）を目視確認した上でマスターパスフレーズによる本人認証を行います。',
  },
];

export interface HelpPageProps {
  readonly activeSection?: CanonicalHelpSectionId;
  readonly initialSection?: HelpSectionId;
  readonly returnToPage: 'landing' | 'app';
  readonly isUnlocked: boolean;
  readonly hasExistingVault: boolean;
  readonly onReturn: () => void;
  readonly onOpenApp: () => void;
  readonly onOpenLanding: () => void;
  readonly embeddedInUnifiedShell?: boolean;
}

export const HelpPage: React.FC<HelpPageProps> = ({
  activeSection,
  initialSection = 'guide',
  returnToPage,
  isUnlocked,
  hasExistingVault,
  onReturn,
  onOpenApp,
  onOpenLanding,
  embeddedInUnifiedShell = false,
}) => {
  const [standaloneSection, setStandaloneSection] = useState<CanonicalHelpSectionId>(() =>
    normalizeHelpSection(activeSection ?? initialSection),
  );
  const [helpQuery, setHelpQuery] = useState('');

  useEffect(() => {
    if (activeSection) {
      setStandaloneSection(activeSection);
    } else if (initialSection) {
      setStandaloneSection(normalizeHelpSection(initialSection));
    }
  }, [activeSection, initialSection]);

  const currentSection: CanonicalHelpSectionId =
    embeddedInUnifiedShell && activeSection ? activeSection : standaloneSection;

  const filteredTopics = useMemo(() => {
    const trimmed = helpQuery.trim();
    if (!trimmed) return SHOKOBAN_HELP_TOPICS;
    const res = aiConsultantToolEngine.searchShokobanHelpTopics({ query: trimmed, limit: 20 });
    if (!res.ok) return SHOKOBAN_HELP_TOPICS;
    const topicById = new Map(SHOKOBAN_HELP_TOPICS.map((t) => [t.topicId, t]));
    return res.value
      .map((hit) => topicById.get(hit.topicId))
      .filter((t): t is (typeof SHOKOBAN_HELP_TOPICS)[number] => t !== undefined);
  }, [helpQuery]);

  return (
    <div
      className={`${
        embeddedInUnifiedShell ? 'min-h-full' : 'min-h-screen'
      } bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col`}
    >
      {/* Standalone Header only when not embedded in Unified AppShell */}
      {!embeddedInUnifiedShell && (
        <header
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.globalNav }}
          className="sticky top-0 chrome-topbar border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-5">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onOpenLanding}
                className="min-h-[44px] flex items-center gap-2 text-left shrink-0"
              >
                <img
                  src={appCrestImg}
                  alt="証拠番"
                  className="h-7 w-7 rounded-md border border-slate-200 object-cover dark:border-slate-700 shrink-0"
                />
                <span className="text-sm font-bold tracking-tight text-brand dark:text-sky-300 whitespace-nowrap">
                  証拠番
                </span>
              </button>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="hidden sm:block truncate text-xs font-semibold text-slate-600 dark:text-slate-300">
                操作ガイド・技術仕様
              </h1>
            </div>

            <nav
              className="flex items-center gap-1.5 shrink-0"
              aria-label="グローバルナビゲーション"
            >
              <button
                type="button"
                onClick={onOpenLanding}
                className="hidden md:inline-flex min-h-[44px] px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 items-center whitespace-nowrap"
              >
                トップ
              </button>
              <span
                aria-current="page"
                className="hidden md:inline-flex min-h-[44px] items-center gap-1.5 px-3 rounded-lg bg-brand/10 text-xs font-semibold text-brand dark:bg-sky-500/20 dark:text-sky-200 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>ガイド・FAQ</span>
              </span>
              <button
                type="button"
                onClick={onReturn}
                className="min-h-[44px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>
                  {returnToPage === 'app'
                    ? isUnlocked
                      ? 'ワークスペースへ戻る'
                      : '解錠画面へ戻る'
                    : 'トップへ戻る'}
                </span>
              </button>
              {returnToPage !== 'app' && (
                <button
                  type="button"
                  onClick={onOpenApp}
                  className="min-h-[44px] px-3.5 rounded-lg bg-brand text-xs font-semibold text-white hover:bg-brand-hover dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>
                    {isUnlocked
                      ? 'ワークスペースへ'
                      : hasExistingVault
                        ? '金庫を解錠'
                        : '今すぐ始める'}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              )}
            </nav>
          </div>
        </header>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        {/* Flat single-section display when hosted inside the sidebar; section switcher only in standalone mode */}
        {!embeddedInUnifiedShell && (
          <div
            className={`${BUTTON_GROUP_TRACK.navSegment} w-full`}
            role="tablist"
            aria-label="ヘルプカテゴリ"
          >
            {HELP_SECTIONS.map((item) => {
              const Icon = item.icon;
              const active = currentSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStandaloneSection(item.id)}
                  className={BUTTON_ROLE_CLASS.navSegmentItem(active)}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Section 1: Searchable Operations Guide */}
        {currentSection === 'guide' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h2 className="text-base font-bold text-brand dark:text-sky-300">
                  操作ガイド（全{SHOKOBAN_HELP_TOPICS.length}トピック・AI相談と同一ソース）
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  AI相談パネルで操作方法を質問した際にも、この公式ナレッジベースを参照して手順を案内します。
                </p>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  aria-label="操作ヘルプを検索"
                  value={helpQuery}
                  onChange={(e) => setHelpQuery(e.target.value)}
                  placeholder="例：画面の一時目隠し、実名切替、横断管理、ノード削除、ゴミ箱、ローカルLLM..."
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-brand"
                />
              </div>

              {filteredTopics.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  該当するヘルプトピックが見つかりませんでした。別の語句でお試しください。
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredTopics.map((topic) => (
                    <details
                      key={topic.topicId}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 text-xs"
                    >
                      <summary className="cursor-pointer font-semibold text-slate-900 dark:text-slate-100 select-none flex flex-wrap items-center justify-between gap-2">
                        <span>{topic.title}</span>
                        <span className="font-mono text-[10px] text-brand dark:text-sky-400">
                          {topic.screenPath}
                        </span>
                      </summary>
                      <div className="mt-2.5 space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                        <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                          {topic.summary}
                        </p>
                        <ol className="list-decimal pl-5 space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                          {topic.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                        {topic.limitations && topic.limitations.length > 0 && (
                          <div className="rounded border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-2 text-[11px] text-amber-950 dark:text-amber-200 space-y-1">
                            {topic.limitations.map((lim) => (
                              <div key={lim}>※ {lim}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-brand dark:text-sky-300">
                左メニューの構成（4スコープ・フラット直達）
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    1. 現在のワークスペース
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    キャンバス・証拠資料・年表/人物・金額精算・法知識/AI・提出共有・ワークスペース設定・ゴミ箱。
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    2. 横断管理（共通 ⇔ 事案）
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    仮名ルール・人物/団体・法令参照・共通資料/書証・テンプレート/AIプロンプトを共通と各ワークスペース間で相互移動・複製・編集。
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    3. 全ワークスペース共通
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    共通マスタ管理・AI接続/相談履歴・バックアップ/クラウド同期・金庫とセキュリティ設定。
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    4. ガイド・概要
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    製品概要・操作ガイド・暗号仕様・同期モード・FAQ/免責事項へワンクリックで直接移動できます。
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Section 2: Security & Cryptographic Tech Spec */}
        {currentSection === 'security' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-brand dark:text-sky-300">
              暗号・原本保全・データ所有権の技術仕様
            </h2>
            <dl className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">鍵導出（KDF）</dt>
                <dd className="sm:col-span-2 font-mono text-slate-900 dark:text-slate-100">
                  Web Worker 隔離 Argon2id（既定 64 MiB / 4回反復 / 並列1、最大 256 MiB まで調整可）
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">3層鍵階層</dt>
                <dd className="sm:col-span-2 font-mono text-slate-900 dark:text-slate-100">
                  KEK → MVK → GLK（共通マスタ）/ Case Key（事案独立鍵）/ Share Key → レコード別独立
                  DEK
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">暗号化方式</dt>
                <dd className="sm:col-span-2 font-mono text-slate-900 dark:text-slate-100">
                  HKDF-SHA-512 独立2鍵二重カスケード AEAD（AES-256-GCM ×
                  XChaCha20-Poly1305）＋パディング＋コンテキスト結合 AAD
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">
                  メモリ保護（Zeroize）
                </dt>
                <dd className="sm:col-span-2 text-slate-800 dark:text-slate-200">
                  金庫の完全ロック・無操作自動ロック時に RAM
                  上の鍵バイト配列を即座にゼロ上書き消去。24語（256-bit）リカバリーキーによる本人復旧に対応。
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">原本完全性</dt>
                <dd className="sm:col-span-2 font-mono text-slate-900 dark:text-slate-100">
                  SHA-256 + SHA-512
                  二重ハッシュ刻印・原本バイナリ完全不変・黒塗りページ自動ラスタライズ焼き込み
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">
                  ライブ仮名5大漏洩ガード
                </dt>
                <dd className="sm:col-span-2 text-slate-800 dark:text-slate-200">
                  ①タブタイトル中立固定 ②進捗・エラー文言マスク ③未黒塗りサムネイルぼかし保護
                  ④URL/検索結果非含有 ⑤残存PII自動警告バナー
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-3">
                <dt className="font-semibold text-slate-600 dark:text-slate-400">
                  画面の一時目隠しと再認証ポリシー
                </dt>
                <dd className="sm:col-span-2 text-slate-800 dark:text-slate-200">
                  再認証の有効時間（毎回 / 5分 / 15分 / 30分 / 60分 /
                  無期限）は「画面の一時目隠し解除」「仮名から実名表示への切替」「ゴミ箱からの完全消去」に共通適用されます。金庫の完全ロックは常に
                  RAM 上の鍵を破棄します。
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Section 3: Operation Modes, Self-Host & PWA */}
        {currentSection === 'modes' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-brand dark:text-sky-300">
              4つの運用モードと端末インストール（PWA）
            </h2>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              最初はアカウント不要の<strong>Mode A（完全ローカル完結）</strong>
              で即開始し、複数端末での同期や自動クラウド退避が必要になったタイミングで「バックアップ・クラウド同期」からいつでも安全に切り替えられます。
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Mode A · 完全ローカル（推奨・無料）
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  端末内 IndexedDB
                  のみに保存。ログイン不要・完全オフライン。定期的な暗号化JSONバックアップ書き出しを推奨。
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Mode B · BYOクラウド連携
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  暗号化済みデータのみをご自身の Google Drive（drive.file）/ Dropbox / Cloudflare R2
                  へバックアップ・同期。
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Mode C-1 · BYO Firebase（自分専用Spark枠）
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  ご自身の Firebase Web 設定 JSON
                  を設定し、PC・スマホ間でゼロ知識E2EE同期とオンライン限定共有を利用可能。
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Mode C-2 · セルフホストオーナー専用枠
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  リポジトリをデプロイしたオーナーUID本人のみを許可する Firestore
                  ルール保護モード。第三者の書き込みはすべて拒否されます。
                </p>
              </div>
            </div>

            <div className="pt-2">
              <PwaInstallControl variant="welcome" />
            </div>
          </section>
        )}

        {/* Section 4: FAQ & Legal Disclaimer */}
        {currentSection === 'faq' && (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-brand dark:text-sky-300">
                よくある質問（FAQ）
              </h2>
              <div className="space-y-2.5">
                {FAQ_ENTRIES.map((entry) => (
                  <details
                    key={entry.question}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 text-xs"
                  >
                    <summary className="cursor-pointer font-semibold text-slate-900 dark:text-slate-100 select-none">
                      {entry.question}
                    </summary>
                    <p className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 leading-relaxed">
                      {entry.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-amber-300 bg-amber-50/80 p-5 sm:p-6 space-y-3 dark:border-amber-800 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-950 dark:text-amber-200">
                <Scale className="h-5 w-5 shrink-0" />
                <h2>法的免責事項（弁護士法第72条に関する重要なご案内）</h2>
              </div>
              <p className="text-xs leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                本アプリ「証拠番（ShokoBan）」は、利用者ご自身の責任において事実関係・証拠資料・計算表・提出書面ドラフトを整理・保全するための自己管理支援ツールです。
                本アプリおよび連携するAI機能が生成するチェック結果・計算値・条文参照・書面雛形は、
                <strong>
                  弁護士法上の法律相談・法的鑑定・訴訟代理・勝訴可能性の保証を行うものではありません
                </strong>
                。
                個別の法的判断、時効援用の可否、請求額・訴状内容の最終決定、および管轄裁判所の最新書式・手続要件については、必ず弁護士・司法書士または管轄裁判所の窓口へご確認ください。
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-brand dark:text-sky-300">
                データ管理・原本保管に関するご注意
              </h3>
              <ul className="list-disc pl-5 space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>
                  ゼロ知識暗号化設計のため、マスターパスフレーズと24語リカバリーキーの両方を紛失した場合、開発者を含む何人も復号することはできません。
                </li>
                <li>
                  本ツールによるハッシュ刻印・出力物の証拠評価は裁判所の自由心証に委ねられます。紙の契約書・領収書・撮影元端末の一次データは破棄せず大切に保管してください。
                </li>
                <li>
                  Mode
                  A（完全ローカル）利用中は、ブラウザのサイトデータ消去でローカル金庫が消去されます。定期的に「バックアップ・クラウド同期」から暗号化バックアップを書き出してください。
                </li>
              </ul>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
