import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileUp,
  GitBranch,
  Lock,
  Moon,
  Scale,
  Share2,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import appCrestImg from '../assets/images/shokoban_app_icon_1796983560510.jpg';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { HelpSectionId } from './HelpPage';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';

const FLOW_POLICY = createWorkspaceFlowAndWindowPolicy();

type PreviewPerspective = 'relation' | 'timeline' | 'actor' | 'claims';

const PERSPECTIVE_PREVIEWS: Readonly<
  Record<
    PreviewPerspective,
    {
      readonly label: string;
      readonly icon: React.ComponentType<{ className?: string }>;
      readonly caption: string;
      readonly columns: readonly {
        readonly heading: string;
        readonly items: readonly {
          readonly code: string;
          readonly tag: string;
          readonly title: string;
          readonly accent: string;
        }[];
      }[];
    }
  >
> = {
  relation: {
    label: '関係マップ',
    icon: GitBranch,
    caption:
      '主張・出来事・原本証跡・法令を1枚のキャンバスで結び、ノード上の操作から編集・黒塗り・AI検証をモーダレスで完結します。',
    columns: [
      {
        heading: '主張・争点（CLM-）',
        items: [
          {
            code: 'CLM-001',
            tag: '主張',
            title: '敷金15万円の返還合意が成立している',
            accent: 'border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50',
          },
        ],
      },
      {
        heading: '裏付け証跡・出来事（E- / EVT-）',
        items: [
          {
            code: 'E-001',
            tag: '原本証跡',
            title: '賃貸借契約書（SHA-256/512保全）',
            accent: 'border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/50',
          },
          {
            code: 'EVT-002',
            tag: '出来事',
            title: '2025-03-31 退去立会い・鍵返却完了',
            accent: 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/50',
          },
        ],
      },
      {
        heading: '法的根拠（LAW-）',
        items: [
          {
            code: 'LAW-001',
            tag: '法令',
            title: '民法 第622条の2（敷金の返還時期）',
            accent: 'border-purple-400 bg-purple-50/80 dark:bg-purple-950/50',
          },
        ],
      },
    ],
  },
  timeline: {
    label: '時系列',
    icon: CalendarClock,
    caption:
      '同じノード群をワンクリックで年・月・日軸へ自動整列。日付のない人物・法令ノードを選ぶと関連する出来事だけが浮かび上がります。',
    columns: [
      {
        heading: '2024-04',
        items: [
          {
            code: 'AGR-001',
            tag: '合意',
            title: '賃貸借契約締結・敷金150,000円預託',
            accent: 'border-teal-400 bg-teal-50/80 dark:bg-teal-950/50',
          },
        ],
      },
      {
        heading: '2025-03',
        items: [
          {
            code: 'EVT-002',
            tag: '出来事',
            title: '退去立会い・原状回復費の口頭請求',
            accent: 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/50',
          },
        ],
      },
      {
        heading: '2025-04（要対応）',
        items: [
          {
            code: 'DDL-001',
            tag: '法的期限',
            title: '内容証明による返還請求期限',
            accent: 'border-rose-400 bg-rose-50/80 dark:bg-rose-950/50',
          },
        ],
      },
    ],
  },
  actor: {
    label: '人物・相関',
    icon: Users,
    caption:
      '関係者・法人ごとに紐づく出来事・チャット・入出金を一覧化。ライブ仮名モードをONにすれば、実名を伏せたまま相談できます。',
    columns: [
      {
        heading: '管理会社A（仮名表示中）',
        items: [
          {
            code: 'ACT-002',
            tag: '法人',
            title: '管理会社A（賃貸人代理）',
            accent: 'border-violet-400 bg-violet-50/80 dark:bg-violet-950/50',
          },
          {
            code: 'MSG-014',
            tag: 'チャット',
            title: '「精算書は来週送付します」',
            accent: 'border-cyan-400 bg-cyan-50/80 dark:bg-cyan-950/50',
          },
        ],
      },
      {
        heading: '当方（記録者）',
        items: [
          {
            code: 'ACT-001',
            tag: '個人',
            title: '賃借人（本人）',
            accent: 'border-violet-400 bg-violet-50/80 dark:bg-violet-950/50',
          },
          {
            code: 'TX-001',
            tag: '金銭取引',
            title: '150,000円 敷金振込実績',
            accent: 'border-blue-400 bg-blue-50/80 dark:bg-blue-950/50',
          },
        ],
      },
    ],
  },
  claims: {
    label: '争点・認否',
    icon: Scale,
    caption:
      '主張ノードごとに客観証拠・法令の充足状況を自動監査。裏付けが足りない主張を提出前にひと目で発見できます。',
    columns: [
      {
        heading: '立証準備済（客観裏付けあり）',
        items: [
          {
            code: 'CLM-001',
            tag: '裏付け 2件',
            title: '敷金15万円の預託および明渡し完了',
            accent: 'border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/50',
          },
        ],
      },
      {
        heading: '要補強（裏付け未接続）',
        items: [
          {
            code: 'CLM-002',
            tag: '未接続警告',
            title: '通常損耗を超える汚損は存在しない',
            accent: 'border-rose-400 bg-rose-50/80 dark:bg-rose-950/50',
          },
        ],
      },
    ],
  },
};

export interface LandingPageProps {
  readonly hasExistingVault: boolean;
  readonly isUnlocked: boolean;
  readonly onStartApp: () => void;
  readonly onRestoreBackup: () => void;
  readonly onOpenHelp: (section?: HelpSectionId) => void;
  readonly onOpenGuestShare: () => void;
  readonly embeddedInUnifiedShell?: boolean;
  readonly darkMode?: boolean;
  readonly onToggleDarkMode?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  hasExistingVault,
  isUnlocked,
  onStartApp,
  onRestoreBackup,
  onOpenHelp,
  onOpenGuestShare,
  embeddedInUnifiedShell = false,
  darkMode = false,
  onToggleDarkMode,
}) => {
  const [previewMode, setPreviewMode] = useState<PreviewPerspective>('relation');
  const activePreview = PERSPECTIVE_PREVIEWS[previewMode];

  const presentationResult = FLOW_POLICY.resolveOverviewPresentationMode(
    Boolean(embeddedInUnifiedShell),
  );
  const presentation = presentationResult.ok
    ? presentationResult.value
    : {
        mode: 'standalone-landing-page' as const,
        showMarketingHero: true,
        showPrimaryLandingCta: true,
        showStandaloneFooter: true,
        useCompactDocumentContainer: false,
        maxWidthClass: 'max-w-6xl' as const,
      };

  const primaryCtaLabel = isUnlocked
    ? 'ワークスペースに戻る'
    : hasExistingVault
      ? '金庫を解錠して続ける'
      : '今すぐ始める（無料・アカウント不要）';

  if (presentation.mode === 'embedded-guide-document') {
    return (
      <div
        data-overview-presentation="embedded-guide-document"
        className={`mx-auto ${presentation.maxWidthClass} px-4 sm:px-6 py-6 pb-20 lg:pb-12 space-y-6 text-slate-900 dark:text-slate-100`}
      >
        {/* Compact In-Page Guide Header */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <img
                src={appCrestImg}
                alt="証拠番"
                className="h-10 w-10 rounded-lg border border-slate-200 dark:border-slate-700 object-cover shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  製品概要・始め方
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  証拠番（ShokoBan）は、契約書・明細・チャット履歴の原本保全から関係マップ・時系列・金銭精算・裁判所提出パッケージ・弁護士向けE2EE共有までを端末内で完結できるゼロ知識暗号化ワークスペースです。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  aria-label={
                    darkMode ? 'ライトモードへ緩やかに切替' : 'ダークモードへ緩やかに切替'
                  }
                  className={BUTTON_ROLE_CLASS.quietUtility}
                >
                  {darkMode ? (
                    <Sun className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{darkMode ? 'ライト表示' : 'ダーク表示'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onStartApp}
                className={BUTTON_ROLE_CLASS.primaryCreate}
              >
                <span>{isUnlocked ? 'ノード編集へ戻る' : '金庫を開く'}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onOpenHelp('guide')}
                className={BUTTON_ROLE_CLASS.quietUtility}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span>操作ガイド</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3.5 w-3.5 text-brand dark:text-sky-400" />
              端末内ゼロ知識E2EE
            </span>
            <span className="inline-flex items-center gap-1">
              <FileCheck2 className="h-3.5 w-3.5 text-brand dark:text-sky-400" />
              SHA-256 / SHA-512 二重ハッシュ原本保全
            </span>
            <button
              type="button"
              onClick={onRestoreBackup}
              className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-brand dark:hover:text-sky-300"
            >
              <FileUp className="h-3.5 w-3.5" />
              暗号化バックアップから復元
            </button>
            <button
              type="button"
              onClick={onOpenGuestShare}
              className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-brand dark:hover:text-sky-300"
            >
              <Share2 className="h-3.5 w-3.5" />
              共有パックを復号
            </button>
          </div>
        </section>

        {/* 4-Step Quick Start Guide */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              証拠収集から提出・相談までの4ステップ
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              まずは現在のワークスペースで事実・原本証跡を登録し、4視点から抜け漏れを点検します。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                step: 'STEP 01',
                title: '出来事・証拠をノード化',
                body: '契約書・振込明細・チャット履歴・出来事を登録。ノードからモーダレスで黒塗り・OCR・名寄せまで完了します。',
              },
              {
                step: 'STEP 02',
                title: '4視点で抜け漏れを発見',
                body: '関係マップ・時系列・人物相関・争点認否を切り替え、裏付けの足りない主張や迫る時効期限を点検します。',
              },
              {
                step: 'STEP 03',
                title: '金銭・遅延損害金を精算',
                body: '銀行CSVや約定条件から未回収元本・遅延損害金・印紙代を整数円で算出し、60万円少額訴訟の可否も確認できます。',
              },
              {
                step: 'STEP 04',
                title: '催告・裁判所提出・相談共有',
                body: '内容証明フォーマット、簡易裁判所向けPDF/mints ZIP、弁護士向けE2EE仮名化共有パックを手続順に生成します。',
              },
            ].map((card) => (
              <div
                key={card.step}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="font-mono text-[11px] font-bold text-brand dark:text-sky-400">
                  {card.step}
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">{card.title}</div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {card.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive 4-Perspective Preview */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                ノード編集ワークスペース（4視点の見え方）
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                同じ証拠・出来事・法令ノードをタブ切替で多角的に整理できます。
              </p>
            </div>
            <div
              className={BUTTON_GROUP_TRACK.navSegment}
              role="tablist"
              aria-label="4視点プレビュー"
            >
              {(Object.keys(PERSPECTIVE_PREVIEWS) as PreviewPerspective[]).map((key) => {
                const entry = PERSPECTIVE_PREVIEWS[key];
                const Icon = entry.icon;
                const active = previewMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPreviewMode(key)}
                    className={BUTTON_ROLE_CLASS.navSegmentItem(active)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{entry.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {activePreview.columns.map((col) => (
              <div
                key={col.heading}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 pb-1.5 dark:border-slate-800">
                  {col.heading}
                </div>
                {col.items.map((item) => (
                  <div key={item.code} className={`rounded-md border p-2 text-xs ${item.accent}`}>
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                      <span>{item.code}</span>
                      <span className="font-sans font-semibold">{item.tag}</span>
                    </div>
                    <div className="mt-1 font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {activePreview.caption}
          </p>
        </section>

        {/* 3 Core Guarantees */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              3つの安全設計と関連ガイド
            </h2>
            <button
              type="button"
              onClick={() => onOpenHelp('tech-spec')}
              className="min-h-[36px] text-xs font-semibold text-brand dark:text-sky-300 hover:underline inline-flex items-center gap-1"
            >
              <span>暗号・原本保全の技術仕様を読む</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 dark:border-slate-800 dark:bg-slate-950">
              <ShieldCheck className="h-5 w-5 text-brand dark:text-sky-400" />
              <h3 className="text-xs font-bold">端末内でゼロ知識暗号化</h3>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                すべてのデータをブラウザ内で二重暗号化。ローカル完結で無料利用でき、必要に応じてご自身のクラウドや
                Firebase へ同期できます。
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 dark:border-slate-800 dark:bg-slate-950">
              <FileCheck2 className="h-5 w-5 text-brand dark:text-sky-400" />
              <h3 className="text-xs font-bold">原本不変 ＆ 黒塗り焼き込みPDF</h3>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                登録ファイルに二重ハッシュを刻印し原本を不変保全。黒塗りページは自動で画像焼き込みされ文字層からの漏洩を防ぎます。
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 dark:border-slate-800 dark:bg-slate-950">
              <CheckCircle2 className="h-5 w-5 text-brand dark:text-sky-400" />
              <h3 className="text-xs font-bold">中立記録 → 提出時に立場を切替</h3>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                収集時は立場ニュートラルで整理し、提出時に甲号証・乙号証を切替。弁護士相談時はライブ仮名表示で実名を保護できます。
              </p>
            </div>
          </div>
        </section>

        {/* Compact Disclaimer */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 p-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          ※
          本アプリは利用者ご自身の責任で事実関係・証拠資料・計算表を整理するための自己管理ツールであり、弁護士法第72条に基づく法律相談・法的鑑定・訴訟代理を行うものではありません。個別の法的判断は必ず弁護士・司法書士または管轄裁判所へご確認ください。
        </section>
      </div>
    );
  }

  return (
    <div
      data-overview-presentation="standalone-landing-page"
      className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col"
    >
      {/* Standalone Header only when not hosted inside Unified AppShell */}
      {presentation.showMarketingHero && (
        <header
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.globalNav }}
          className="sticky top-0 chrome-topbar border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-5">
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <img
                src={appCrestImg}
                alt="証拠番紋章"
                className="h-7 w-7 shrink-0 rounded-md border border-slate-200 object-cover dark:border-slate-700"
              />
              <span className="truncate text-sm font-bold tracking-tight text-brand dark:text-sky-300">
                証拠番（ShokoBan）
              </span>
            </div>

            <nav
              className="flex items-center gap-1.5 shrink-0"
              aria-label="グローバルナビゲーション"
            >
              <span
                aria-current="page"
                className="hidden sm:inline-flex min-h-[44px] items-center px-3 rounded-lg bg-brand/10 text-xs font-semibold text-brand dark:bg-sky-500/20 dark:text-sky-200 whitespace-nowrap"
              >
                トップ
              </span>
              <button
                type="button"
                onClick={() => onOpenHelp('guide')}
                className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>ヘルプ</span>
              </button>
              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  aria-label={
                    darkMode ? 'ライトモードへ緩やかに切替' : 'ダークモードへ緩やかに切替'
                  }
                  title={
                    darkMode
                      ? 'ライトモードへ切替（約5秒フェード）'
                      : 'ダークモードへ切替（約5秒フェード）'
                  }
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {darkMode ? (
                    <Sun className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 shrink-0" />
                  )}
                  <span className="hidden lg:inline">{darkMode ? 'ライト' : 'ダーク'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenGuestShare}
                className="hidden md:inline-flex min-h-[44px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>共有パックを開く</span>
              </button>
              <button
                type="button"
                onClick={onStartApp}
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
            </nav>
          </div>
        </header>
      )}

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 border border-slate-200 bg-slate-50 px-3 py-1.5 rounded-md text-xs font-semibold text-brand dark:border-slate-700 dark:bg-slate-950 dark:text-sky-300">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>端末内ゼロ知識暗号化 · 原本1バイトも不変 · 登録不要</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                証拠を原本のまま守り、
                <br />
                事件の全体像をノードで整理する。
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                貸金・敷金・売掛金・未払賃金・交通事故などの民事トラブルで、
                <strong>契約書・明細・チャット履歴の原本保全</strong>から
                <strong>関係マップ・時系列・金銭精算</strong>、さらに
                <strong>内容証明・簡易裁判所（mints）提出・弁護士相談用パック出力</strong>
                までを、自分のブラウザ内だけで完結できます。
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={onStartApp}
                  className="min-h-[48px] px-6 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-hover dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenHelp('guide')}
                  className="min-h-[48px] px-5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors"
                >
                  <BookOpen className="h-4 w-4 shrink-0" />
                  <span>詳しく知る（ヘルプ）</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-600 dark:text-slate-400">
                <button
                  type="button"
                  onClick={onRestoreBackup}
                  className="min-h-[44px] inline-flex items-center gap-1.5 hover:text-brand dark:hover:text-sky-300 underline underline-offset-4"
                >
                  <FileUp className="h-3.5 w-3.5 shrink-0" />
                  <span>暗号化バックアップから復元</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenGuestShare}
                  className="min-h-[44px] inline-flex items-center gap-1.5 hover:text-brand dark:hover:text-sky-300 underline underline-offset-4"
                >
                  <Share2 className="h-3.5 w-3.5 shrink-0" />
                  <span>受け取った共有パックを復号</span>
                </button>
              </div>
            </div>

            {/* Interactive 4-Perspective Node Hub Preview */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-bold text-brand dark:text-sky-300">
                      ノード編集ワークスペース（4視点切替）
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      同じ証拠・出来事・法令ノードを多角的に確認
                    </div>
                  </div>
                  <div
                    className={BUTTON_GROUP_TRACK.navSegment}
                    role="tablist"
                    aria-label="4視点プレビュー"
                  >
                    {(Object.keys(PERSPECTIVE_PREVIEWS) as PreviewPerspective[]).map((key) => {
                      const entry = PERSPECTIVE_PREVIEWS[key];
                      const Icon = entry.icon;
                      const active = previewMode === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPreviewMode(key)}
                          className={BUTTON_ROLE_CLASS.navSegmentItem(active)}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{entry.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {activePreview.columns.map((col) => (
                    <div
                      key={col.heading}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                        {col.heading}
                      </div>
                      {col.items.map((item) => (
                        <div
                          key={item.code}
                          className={`rounded-md border p-2 text-xs ${item.accent}`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                            <span>{item.code}</span>
                            <span className="font-sans font-semibold">{item.tag}</span>
                          </div>
                          <div className="mt-1 font-semibold leading-snug text-slate-900 dark:text-slate-100">
                            {item.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {activePreview.caption}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Core Guarantees */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                大切な証拠を安心して預けられる3つの設計
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                運営者にも中身を見られない構造と、裁判実務に耐える原本保全を標準装備しています。
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenHelp('tech-spec')}
              className="min-h-[44px] self-start sm:self-auto text-xs font-semibold text-brand dark:text-sky-300 hover:underline inline-flex items-center gap-1"
            >
              <span>暗号・原本保全の技術仕様を読む</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
              <ShieldCheck className="h-6 w-6 text-brand dark:text-sky-400" />
              <h3 className="text-sm font-bold">端末内でゼロ知識暗号化</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                すべてのデータはお使いのブラウザ内で暗号化して保存。アカウント登録なし・完全ローカルで無料利用でき、必要に応じてご自身の
                Google Drive / Dropbox / R2 / Firebase へ同期できます。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
              <FileCheck2 className="h-6 w-6 text-brand dark:text-sky-400" />
              <h3 className="text-sm font-bold">原本不変 ＆ 黒塗り焼き込みPDF</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                登録ファイルに SHA-256 / SHA-512
                二重ハッシュを刻印し、原本は1バイトも改変しません。提出時の黒塗りページは自動で画像焼き込みされ、文字層からの情報漏洩を防ぎます。
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
              <CheckCircle2 className="h-6 w-6 text-brand dark:text-sky-400" />
              <h3 className="text-sm font-bold">中立記録 → 提出時に立場を切替</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                収集時は原告・被告に偏らず客観事実を整理し、提出段階で「甲号証（原告）」「乙号証（被告）」「資料番号（中立）」を切替。弁護士相談時はワンボタンで画面全体をライブ仮名化できます。
              </p>
            </div>
          </div>
        </section>

        {/* 4-Step Workflow */}
        <section className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              証拠収集から提出・相談までの4ステップ
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  step: 'STEP 01',
                  title: '出来事・証拠をノード化',
                  body: '契約書・振込明細・チャット履歴・出来事を登録。ノードからモーダレスで黒塗り・OCR・名寄せまで完了します。',
                },
                {
                  step: 'STEP 02',
                  title: '4視点で抜け漏れを発見',
                  body: '関係マップ・時系列・人物相関・争点認否を切り替え、裏付けの足りない主張や迫る時効期限を点検します。',
                },
                {
                  step: 'STEP 03',
                  title: '金銭・遅延損害金を精算',
                  body: '銀行CSVや約定条件から未回収元本・遅延損害金・印紙代を整数円で算出し、60万円少額訴訟の可否も確認できます。',
                },
                {
                  step: 'STEP 04',
                  title: '催告・裁判所提出・相談共有',
                  body: '内容証明フォーマット、簡易裁判所向けPDF/mints ZIP、弁護士向けE2EE仮名化共有パックを手続順に生成します。',
                },
              ].map((card) => (
                <div
                  key={card.step}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="font-mono text-[11px] font-bold text-brand dark:text-sky-400">
                    {card.step}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {card.title}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {card.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer with Attorney Act Art. 72 Disclaimer & Help Links */}
      <footer className="border-t border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              証拠番（ShokoBan）
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenHelp('guide')}
                className="min-h-[44px] hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline"
              >
                使い方ガイド
              </button>
              <button
                type="button"
                onClick={() => onOpenHelp('tech-spec')}
                className="min-h-[44px] hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline"
              >
                セキュリティ・暗号仕様
              </button>
              <button
                type="button"
                onClick={() => onOpenHelp('self-host')}
                className="min-h-[44px] hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline"
              >
                同期モード・セルフホスト・PWA
              </button>
              <button
                type="button"
                onClick={() => onOpenHelp('disclaimer')}
                className="min-h-[44px] hover:text-slate-900 dark:hover:text-white underline-offset-4 hover:underline"
              >
                免責事項（弁護士法72条）
              </button>
            </div>
          </div>
          <p className="border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
            ※
            本アプリは利用者ご自身の責任で事実関係・証拠資料・計算表を整理するための自己管理ツールであり、弁護士法第72条に基づく法律相談・法的鑑定・訴訟代理を行うものではありません。個別の法的判断は必ず弁護士・司法書士または管轄裁判所へご確認ください。
          </p>
        </div>
      </footer>
    </div>
  );
};
