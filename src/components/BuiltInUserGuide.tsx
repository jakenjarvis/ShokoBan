import { BookOpen, Check, Copy, Scale, ShieldAlert } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import { safeCopyToClipboard } from './ui/safeClipboard';

const R2_CORS_JSON = `[
  {
    "AllowedOrigins": [
      "https://あなたの公開ドメイン.vercel.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]`;

const OLLAMA_CORS_CMD = `# macOS / Linux
OLLAMA_ORIGINS="https://あなたの公開ドメイン.vercel.app,http://localhost:3000" ollama serve

# Windows (PowerShell)
$env:OLLAMA_ORIGINS="https://あなたの公開ドメイン.vercel.app,http://localhost:3000"; ollama serve`;

type GuideCategory =
  | 'quickstart'
  | 'modes'
  | 'security'
  | 'evidence'
  | 'analysis'
  | 'privacy-court'
  | 'faq';

const GUIDE_TABS: readonly { readonly id: GuideCategory; readonly label: string }[] = [
  { id: 'quickstart', label: '1. はじめに・基本理念' },
  { id: 'modes', label: '2. 4運用モード・クラウド設定' },
  { id: 'security', label: '3. 暗号・24語復旧・バックアップ' },
  { id: 'evidence', label: '4. 原本保全・黒塗り・文書/チャット' },
  { id: 'analysis', label: '5. 金銭・時系列・ノード・法令/AI' },
  { id: 'privacy-court', label: '6. 仮名5大ガード・少額訴訟/mints・共有' },
  { id: 'faq', label: '7. FAQ・免責事項' },
];

export const BuiltInUserGuide: React.FC = () => {
  const [category, setCategory] = useState<GuideCategory>('quickstart');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copySnippet = async (id: string, text: string) => {
    const res = await safeCopyToClipboard(text);
    if (!res.ok) return;
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2500);
  };

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5 text-sm leading-relaxed">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-brand dark:text-sky-400 shrink-0" />
          <h2 className="text-base font-bold">証拠番（ShokoBan）内蔵ユーザーガイド</h2>
        </div>
        <span className="text-xs text-slate-500">
          オフライン完結参照可 · 全機能・裁判実務・BYOS運用マニュアル
        </span>
      </div>

      {/* Category Switcher */}
      <div
        className={`${BUTTON_GROUP_TRACK.navSegment} w-full`}
        role="tablist"
        aria-label="ガイド目次"
      >
        {GUIDE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={category === t.id}
            onClick={() => setCategory(t.id)}
            className={BUTTON_ROLE_CLASS.navSegmentItem(category === t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Quickstart */}
      {category === 'quickstart' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              原本不変・立場ニュートラル・ゼロ知識E2EEの3原則
            </h3>
            <p>
              証拠番（ShokoBan）は、個人間貸借・敷金返還・売掛金未払・未払賃金・交通事故物損などの民事トラブルにおいて、
              <strong>一次証拠を1バイトも改変せず保全</strong>
              し、客観的な時系列・金銭台帳・提出用PDF/mintsパッケージを自分の端末内で組み立てるためのワークスペースです。
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>原本不変（E-番号）</strong>：ファイル登録時にブラウザ内で SHA-256 / SHA-512
                二重ハッシュを刻印し、黒塗り・赤枠・OCR編集を行っても原本バイナリは一切改変されません。
              </li>
              <li>
                <strong>立場ニュートラル収集 → 出力時のみ切替</strong>
                ：記録中は原告・被告に偏らず客観的事実を蓄積し、「出力・提出・共有」画面でワンクリックで「中立（資料番号）」「原告（甲号証）」「被告（乙号証）」を切り替えます。
              </li>
              <li>
                <strong>完全自分所有（BYOS / BYO-AI）</strong>
                ：すべてのデータとAPIキーはブラウザ内で暗号化され、開発者やクラウド事業者が平文を閲覧することは技術的にできません。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              全11種 統一ID体系（どこからでも相互リンク可能）
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                    <th className="py-1.5 pr-3">IDプレフィックス</th>
                    <th className="py-1.5 pr-3">対象</th>
                    <th className="py-1.5">実務上の役割</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">E-001 / E-001-1</td>
                    <td className="py-1.5 pr-3 font-sans">原本証跡（枝番対応）</td>
                    <td className="py-1.5 font-sans">
                      不変原本。提出時に自動で甲第1号証の1等へ連番変換
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">DOC-001</td>
                    <td className="py-1.5 pr-3 font-sans">作成中文書・Canvas・Office</td>
                    <td className="py-1.5 font-sans">
                      下書き・版管理。確定時に1クリックで不変原本(E-)へ昇格可能
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">MSG-YYYYMMDD-0001</td>
                    <td className="py-1.5 pr-3 font-sans">チャット発言ログ</td>
                    <td className="py-1.5 font-sans">
                      LINE/Slack/メール等の差分インポート・重複排除
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">EVT / ACT / ORG</td>
                    <td className="py-1.5 pr-3 font-sans">出来事・人物・組織</td>
                    <td className="py-1.5 font-sans">
                      編集履歴監査付き時系列・人物別ビュー・組織相関図
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">AGR / TX / DDL / LAW</td>
                    <td className="py-1.5 pr-3 font-sans">契約・金銭取引・法的期限・法令</td>
                    <td className="py-1.5 font-sans">
                      約定予定展開・遅延損害金計算・時効カウントダウン・e-Gov条文スナップショット
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold">CLM / CTX</td>
                    <td className="py-1.5 pr-3 font-sans">主張・争点／前提・背景</td>
                    <td className="py-1.5 font-sans">
                      主張と客観証拠の接続監査・事件の前提や背景状況の整理（全11種相互参照）
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">
              詳細アンカー記法：PDFページ <code className="font-mono">#pN</code>、動画/音声{' '}
              <code className="font-mono">@mm:ss-mm:ss</code>、表の行{' '}
              <code className="font-mono">#rowN</code>、見出し{' '}
              <code className="font-mono">#heading</code>、版 <code className="font-mono">vN</code>
              、条項 <code className="font-mono">#clauseN</code>、法令条項{' '}
              <code className="font-mono">#artN-pM</code>
            </p>
          </section>
        </div>
      )}

      {/* 2. 4 Modes & Cloud Setup */}
      {category === 'modes' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              4つの運用モードと後から切り替える手順
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                    <th className="py-1.5 pr-2">モード</th>
                    <th className="py-1.5 pr-2">保存先</th>
                    <th className="py-1.5 pr-2">ログイン</th>
                    <th className="py-1.5">特徴・おすすめ用途</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">Mode A</td>
                    <td className="py-1.5 pr-2">端末 IndexedDB のみ</td>
                    <td className="py-1.5 pr-2">不要</td>
                    <td className="py-1.5">
                      完全オフライン・無料・最速。定期的な{' '}
                      <code className="font-mono">.shokoban-vault</code> 手動バックアップ推奨
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">Mode B</td>
                    <td className="py-1.5 pr-2">自分の Google Drive / Dropbox / R2</td>
                    <td className="py-1.5 pr-2">任意</td>
                    <td className="py-1.5">
                      暗号化済み金庫をご自身のドライブへ退避。Google Drive は最小権限{' '}
                      <code className="font-mono">drive.file</code> スコープのみ要求
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">Mode C-1</td>
                    <td className="py-1.5 pr-2">自分の Firebase Spark 枠（BYO）</td>
                    <td className="py-1.5 pr-2">自分のアカウント</td>
                    <td className="py-1.5">
                      設定タブからご自身の Firebase Web 設定 JSON を貼り付けて複数端末E2EE同期
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">Mode C-2</td>
                    <td className="py-1.5 pr-2">デプロイオーナー専用ホスト Firebase</td>
                    <td className="py-1.5 pr-2">オーナー限定</td>
                    <td className="py-1.5">
                      初回ログインしたオーナーUIDのみ書き込み許可（Firestoreルールで第三者を完全遮断）
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              運用モードは左メニュー「<strong>同期・バックアップ</strong>」上部の
              <strong>運用モード切替パネル</strong>からいつでも安全に切り替えられます。Mode B / Mode
              C では、事案作成・完全コピー・暗号学的シュレッディング・パスフレーズ変更・Argon2id
              調整のたびに、暗号化された鍵ヘッダー（<code className="font-mono">vault-config</code>
              ）も自動でクラウドへ同期されます。他端末でパスフレーズが変更された場合は自動で安全にロックされるため、新しいパスフレーズで再解錠してください。
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              事案分離（独立 Case Key）・ワークスペース完全コピー・双方向移設
            </h3>
            <p>
              事案ごとに独立した暗号鍵（Case Key）が発行されます。人物（ACT）や法令（LAW）は
              「事案専用 ↔ 全事案共通（共通ライブラリ）」の双方向移設が可能です。
              共通マスタから特定の事案へ戻す際、
              <strong>他の事案から参照中の項目がある場合は自動ガード</strong>
              が働き、原本を壊さず安全に複製または警告表示を行います。また、事案全体を新しい独立鍵で複製する「ワークスペースの完全コピー」は、①ヘッダーのワークスペース切替メニュー、②サイドバーの事案セレクタ、③事案設定画面の3箇所から実行できます。
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-brand dark:text-sky-300">
                Cloudflare R2 CORS 設定 JSON（コピペ用）
              </h3>
              <button
                type="button"
                onClick={() => copySnippet('r2-cors', R2_CORS_JSON)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copiedId === 'r2-cors' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> コピー済み
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> JSONをコピー
                  </>
                )}
              </button>
            </div>
            <p>
              Cloudflare R2 ダッシュボードの対象バケット →「Settings」→「CORS Policy」に貼り付け、
              <code className="font-mono">AllowedOrigins</code>{' '}
              をご自身の公開URLへ書き換えてください。
            </p>
            <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-[11px] overflow-x-auto">
              {R2_CORS_JSON}
            </pre>
          </section>
        </div>
      )}

      {/* 3. Encryption, 24-word Recovery, Integrity Audit & Backup */}
      {category === 'security' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              超高強度ゼロ知識E2EE（Web Worker隔離 Argon2id ＋ 二重カスケードAEAD）
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>鍵導出</strong>：Argon2id（標準 64 MiB / PC高メモリ 128 MiB）を専用 Web
                Worker で実行し、UIフリーズを防ぎつつブルートフォース耐性を確保します。
              </li>
              <li>
                <strong>3層鍵階層</strong>：KEK → MVK → GLK（共通マスタ鍵）/ Case Key（事案別鍵）/
                Share Key（限定共有鍵）→ レコードごとの独立DEK。
              </li>
              <li>
                <strong>二重カスケード暗号化</strong>：HKDF-SHA-512 で2つの独立鍵を導出し、
                <code className="font-mono">AES-256-GCM</code> と{' '}
                <code className="font-mono">XChaCha20-Poly1305</code>{' '}
                で二重暗号化＋パディング＋全コンテキスト結合AADにより改ざん・差し替えを検知します。
              </li>
              <li>
                <strong>即時 Zeroize ＆ バックグラウンド自動ロック</strong>
                ：ロック時・無操作タイマー経過時に加え、別タブ切替やバックグラウンド移行時の自動ロックを「無効／即時／1分後／5分後（既定）」の4段階から「金庫・セキュリティ」またはヘッダーのタイマーメニューでパスフレーズ不要切替できます。タブ終了・画面離脱時は設定にかかわらず常に即時ゼロ消去されます。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              24語リカバリーキーでの復旧と定期バックアップ・解錠済み復元
            </h3>
            <p>
              ゼロ知識設計のため、パスフレーズを紛失すると運営者でも復号できません。初回作成時に1度だけ表示される
              <strong>24語リカバリーキー</strong>を必ず紙またはオフライン媒体に控えてください。
              パスフレーズを忘れた場合は、金庫ゲート画面「鍵復旧」タブから24語リカバリーキーを入力して新しいパスフレーズを再設定できます（旧形式{' '}
              <code className="font-mono">SKB-...</code> キーも引き続き互換復旧に対応しています）。
            </p>
            <p>
              また、端末故障・ブラウザキャッシュ消去に備え、定期的に左メニュー「
              <strong>同期・バックアップ</strong>」から暗号化バックアップ（
              <code className="font-mono">.shokoban-vault</code>
              ）を書き出すか、ご自身の Google Drive / Dropbox / R2
              へ保存してください。解錠済みの状態でも同じ「<strong>同期・バックアップ</strong>
              」画面から <code className="font-mono">.shokoban-vault</code>{' '}
              を検証して完全に上書き復元できます（検証失敗時は既存データを一切変更しません）。
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              原本完全性一括監査と暗号学的シュレッディング
            </h3>
            <p>
              左メニュー「<strong>金庫・セキュリティ</strong>」から全原本バイナリの SHA-256 /
              SHA-512 再計算監査を実行でき、1ビットの破損・改ざんも即座に検出します。
              解決済み事案を完全に消去したい場合は、対象事案の Case Key
              自体を破棄する「暗号学的シュレッディング」を実行してください。
            </p>
          </section>
        </div>
      )}

      {/* 4. Evidence, Redaction, Canvas/Office, Chat */}
      {category === 'evidence' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              原本（E-）と枝番管理・作成文書（DOC-）の1クリック昇格
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>枝番グループ</strong>
                ：契約書と覚書、領収書一式など関連する原本に同一グループキーと枝番を付与すると、提出時に「甲第1号証の1」「甲第1号証の2」と自動でまとまります。
              </li>
              <li>
                <strong>作成文書（DOC-）の版管理と昇格</strong>
                ：Markdown Canvas
                で事実経過メモや主張ドラフトを編集し、履歴を保存できます。相手方へ送付した通知書など「この時点の文書を証拠として固定したい」場合は
                <strong>「不変原本（E-）へ昇格」</strong>ボタンで即座にハッシュ刻印された{' '}
                <code className="font-mono">E-</code> 原本を作成できます。
              </li>
              <li>
                <strong>多形式チャット差分インポート</strong>
                ：LINEテキスト書き出し・Slack/Discord・メールスレッドを貼り付けると、日時・発言者・本文へ正規化し、重複発言をハッシュで除外して追加分のみ取り込みます。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              裁判実務における黒塗り（マスキング）の鉄則と焼き込みPDF
            </h3>
            <p>
              原本（<code className="font-mono">E-</code>
              ）は一切書き換えず、黒塗り矩形・赤枠強調・理由メモを「非破壊レシピ」として別保存します。
              裁判所へ提出するPDFを出力する際、
              <strong>黒塗りが指定されたページは自動的に画像ラスタライズ焼き込み処理</strong>
              が行われるため、PDFビューア上で黒塗りの下から文字をコピーして実名や口座番号が復元される事故（データ層漏洩）を確実に防止します。
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              ※
              裁判実務上、過度な黒塗りは証拠の信用性判断に影響するため、各黒塗りには必ず「理由メモ（例：無関係第三者の口座番号・マイナンバー保護）」を記録してください。
            </p>
          </section>
        </div>
      )}

      {/* 5. Analysis, Payments, Timeline, Graph, e-Gov, BYO-AI */}
      {category === 'analysis' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              契約・お金の動き（整数円・遅延損害金・60万円一部請求・Excel/PDF出力）
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>銀行明細（CSV/PDF）優先の原則</strong>
                ：金銭トラブルでは金融機関の入出金明細や振込控えが最も強い証拠になります。まずは明細を証跡登録し、取引記録（TX-）に紐づけてください。
              </li>
              <li>
                <strong>整数円計算と遅延損害金</strong>
                ：浮動小数点誤差を排除した整数（円）計算で、約定利率または法定利率（年3%等）・うるう年方式（固定365日／実日数）を選択して遅延損害金・残債・印紙代目安を算定できます。60万円を超える債権での少額訴訟「一部請求シミュレーション」も利用可能です。
              </li>
              <li>
                <strong>計算書エクスポート</strong>：裁判所提出・交渉確認用に
                Excel（.xlsx）・PDF・Markdown 形式で即座に書き出せます。
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              統合時系列・編集差分監査・法的期限・人物別ビュー・組織相関図・ノード整理
            </h3>
            <p>
              出来事（EVT）に加え、チャット（MSG）・契約（AGR）・取引（TX）・法的期限（DDL）を1本の統合年表で俯瞰できます。
              日時不明の出来事は「出来事Aと出来事Bの間」へ相対順序キーで挿入可能で、出来事の編集内容はすべて変更前後差分と理由付きで監査履歴（
              <code className="font-mono">auditHistory</code>）に残ります。
              「人物別ビュー」では特定の人物（ACT）に紐づく全発言・全取引・全証跡を横断確認でき、「組織図・相関図」では階層ツリーと関係グラフを切り替えて確認できます。
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-brand dark:text-sky-300">
                e-Gov法令API v2 ＆ BYO-AI（多角検証・Ollama CORS設定）
              </h3>
              <button
                type="button"
                onClick={() => copySnippet('ollama-cors', OLLAMA_CORS_CMD)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copiedId === 'ollama-cors' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> コピー済み
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Ollama起動コマンドをコピー
                  </>
                )}
              </button>
            </div>
            <p>
              法令検索では e-Gov 法令API v2 から条文を取得し、引用時点の条文スナップショットを
              <code className="font-mono">LAW-...#artN-pM</code> 形式で保存できます。 BYO-AI
              は①ブラウザ内オフラインルール監査、②自宅PCのローカルLLM（Ollama / LM
              Studio）、③ご自身のクラウドAI APIキーの3層に対応。 外部クラウドAIへ送信する際は
              <strong>必ず仮名化済みの送信本文プレビュー確認モーダル</strong>
              が表示され、承認なしに外部送信されることはありません。
            </p>
            <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-[11px] overflow-x-auto">
              {OLLAMA_CORS_CMD}
            </pre>
          </section>
        </div>
      )}

      {/* 6. Live Pseudonym 5 Guards, Small Claims / mints, Scoped Share */}
      {category === 'privacy-court' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              ライブ仮名モード「5大実名漏洩ガード」
            </h3>
            <p>
              画面右上の<strong>「ライブ仮名 ON」</strong>
              を有効にすると、以下の5つの経路すべてで実名・個人情報漏洩を防ぎます。
            </p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>
                <strong>タブタイトル中立固定</strong>：ブラウザタブ名は常に「証拠番 —
                ワークスペース」に固定され事案名が出ません。
              </li>
              <li>
                <strong>進捗バー・エラー文言マスク</strong>
                ：ファイル名や処理対象の実名をマスク表示します。
              </li>
              <li>
                <strong>未黒塗り画像/PDFサムネイル保護</strong>
                ：黒塗りレシピ未設定の画像・PDFプレビューに自動でぼかし遮蔽シールドをかけ、明示解除時のみ閲覧できます。
              </li>
              <li>
                <strong>URL・検索結果の非含有</strong>
                ：URLパラメータへ実名や事案名を含めず、横断検索結果も仮名表示します。
              </li>
              <li>
                <strong>残存PII自動警告バナー</strong>
                ：仮名辞書に未登録のまま本文中に残っている電話番号・メールアドレス・郵便番号等を検出し警告表示します。
              </li>
            </ol>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">
              少額訴訟・mints（民事裁判書類電子提出システム）提出と限定共有
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>書証PDF・証拠説明書・正本/副本</strong>
                ：立場（甲号証／乙号証／資料番号）と正本/副本を選び、表紙・証拠説明書・黒塗り焼き込みページを含む提出用PDFを生成します。
              </li>
              <li>
                <strong>mints 提出パッケージ（ZIP）</strong>
                ：パスワード付きPDFの自動ブロック、ファイル名正規化、400字/10,000字コピペ欄、複数当事者CSV、PDF/A確認チェックリストをまとめて準備できます。
              </li>
              <li>
                <strong>内容証明フォーマット</strong>
                ：縦書き・横書きの1行字数/行数ルール検証と、使用不可文字（絵文字・機種依存記号等）のハイライト表示を行います。
              </li>
              <li>
                <strong>相手方・弁護士への限定共有</strong>
                ：対象事案の限定データだけを独立 Share
                Key（SK）で暗号化し、オフライン単一HTMLまたは（Mode
                C時）期限・閲覧回数制限付きURLで渡せます。
                <strong>
                  必ず URL／HTML と復号鍵（パスコード）は別経路（メールとSMS等）で送付
                </strong>
                してください。
              </li>
            </ul>
          </section>
        </div>
      )}

      {/* 7. FAQ & Disclaimer */}
      {category === 'faq' && (
        <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <section className="space-y-2.5">
            <h3 className="text-sm font-bold text-brand dark:text-sky-300">よくある質問（FAQ）</h3>
            <div className="space-y-2">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-bold">
                  Q. パスフレーズも24語リカバリーキーも両方なくしました。
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  A.
                  ゼロ知識E2EE設計のため、開発者・サーバー管理者のいずれにも復号手段はありません。必ず紙またはパスワードマネージャーへ24語リカバリーキーを控えてください。
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-bold">
                  Q.
                  作成途中で「訴える側（原告）」から「訴えられた側（被告）」に状況が変わりました。
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  A.
                  データの作り直しは不要です。内部記録は立場中立で保存されているため、「出力・提出・共有」画面で出力立場を「被告（乙号証・答弁書）」に切り替えるだけで即座に対応できます。
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="font-bold">
                  Q. ブラウザキャッシュを消去したらローカルデータは消えますか？
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  A. はい、Mode A（ローカルのみ）ではブラウザのサイトデータ消去で IndexedDB
                  も削除されます。定期的な <code className="font-mono">.shokoban-vault</code>{' '}
                  書き出し、または Mode B / C-1 でのご自身のクラウド退避を強く推奨します。
                </p>
              </div>
            </div>
          </section>

          <section className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-amber-950 dark:text-amber-200 text-sm">
              <Scale className="w-4 h-4 shrink-0" />
              <span>法的免責事項（弁護士法第72条に関する重要なご案内）</span>
            </div>
            <p className="text-amber-950/90 dark:text-amber-100/90">
              本アプリ「証拠番（ShokoBan）」は、利用者ご自身の責任において事実関係・証拠資料・計算表・提出書面ドラフトを整理・保全するための自己管理支援ツールです。
              本アプリおよび連携するAI機能が生成するチェック結果・計算値・条文参照・書面雛形は、
              <strong>
                弁護士法上の法律相談・法的鑑定・訴訟代理・勝訴可能性の保証を行うものではありません
              </strong>
              。
              個別の法的判断、時効援用の可否、請求額・訴状内容の最終決定、および管轄裁判所の最新書式・手続要件については、必ず弁護士・司法書士または管轄裁判所の窓口へご確認ください。
            </p>
          </section>

          <section className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400">
            <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>
              本ツールによる出力物の法的効力およびハッシュ値の証拠評価は裁判所の自由心証に委ねられます。原本（紙の契約書・レシート・撮影元端末の一次データ等）は破棄せず、期日まで大切に保管してください。
            </span>
          </section>
        </div>
      )}
    </article>
  );
};
