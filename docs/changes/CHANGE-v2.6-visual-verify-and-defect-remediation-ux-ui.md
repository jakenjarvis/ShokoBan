# CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui: Phase 0C UX/UI 設計仕様・全 56 コンポーネント影響全数インベントリ・実ブラウザ撮影対象リスト

> **位置づけ**: 本書は承認済機能差分仕様 [`CHANGE-v2.6-visual-verify-and-defect-remediation.md`](./CHANGE-v2.6-visual-verify-and-defect-remediation.md)（`REQ-189〜REQ-193`）に基づく **Phase 0C（UX/UI 設計仕様正本）** である。
> **ステータス**: `Merged (L0 凍結 — 2027-01-02 Phase 10 検収 Pass［commit 5ef7b6d / Run 53278620928・28/28 Pass・全 PNG 目視確認済］→ Phase 11 原本仕様書統合完了)`
> **基準原本（Phase 0A〜10 読取専用・Phase 11 で統合）**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（`v2.2`）・[`docs/SPECIFICATION.md`](../SPECIFICATION.md)（`v2.5`）
> **作成日**: `2026-12-31`

---

## 0. 改修前ベースライン（GitHub Pages 最新実ブラウザ撮影結果の参照）

- **参照元**: `https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`（`commitSha: c1a524b`, `runId: 52931812037`）
- **改修前実測結果（`1/4 Pass`）**:
  1. `landing-desktop-light`（`1280×800` / ライト）: **PASS**（`horizontalOverflowPx: 0`, `consoleErrors: 0`, `pageErrors: 0`）
  2. `landing-desktop-dark`（`1280×800` / ダーク）: **FAIL** — ダークモード切替ボタン押下後も `html.dark` が付与されず（`BUG-01` / `REQ-189`）
  3. `landing-mobile-light`（`375×812` / ライト）: **FAIL** — `scrollWidth: 454 > clientWidth: 375`（`+79px` 横はみ出し、`BUG-02` / `REQ-190`）
  4. `landing-mobile-dark`（`375×812` / ダーク）: **FAIL** — `+79px` 横はみ出し ＋ `html.dark` 未反映の複合不具合（`BUG-01` + `BUG-02`）
- **追加調査で確認した設計欠落**:
  - `HelpPage.tsx`・`ShareGuestViewer.tsx` は独立表示時に `darkMode` / `fontSize` / 切替操作自体を未装備。
  - `LandingPage.tsx`・`VaultGateScreen.tsx` も 3 段階文字サイズ（`14 / 16 / 19px`）操作を未装備。
  - 全 4 独立画面がそれぞれ独自 `<header>` を重複直書きしており、画面ごとの表記・高さ・折り返し耐性が不揃い。

---

## 1. UX ジャーニー ＆ 情報優先順位（`UXJ-01` 〜 `UXJ-07`）

### 1.1 情報優先順位・ビジュアル文法（本 CHANGE の適用規約）
1. **未解錠独立トップバー（新純粋部品候補 `U-28`）の 1 行・3 ゾーン構成**:
   - **左ゾーン（ブランド）**: アプリアイコン（`28×28px`）＋アプリ名（`>= 640px` では「証拠番（ShokoBan）」、`< 640px` モバイル幅では「証拠番」へ簡潔化し `min-w-0 truncate` を適用）。余計なバッジ・タグライン・状態ドットをヘッダーへ置かない（ゼロピル規律）。
   - **右ゾーン（表示設定＋最小ナビ＋主 CTA）**:
     - **外観テーマ 1 クリック切替**（`UiIconButton`、`44×44px`、`aria-label="ダークモードに切替"` / `"ライトモードに切替"`、押下即 4.8 秒緩やかフェード遷移）。
     - **文字サイズ 3 段階ポップオーバー（`Aa`）**（`UiPopoverPanel`、`44×44px` トリガー → `小 14px` / `標準 16px` / `大 19px` 選択ボタン各 `min-h-[44px]`、Esc / 外側クリック閉鎖）。
     - **副ナビ 1 点**（トップ画面では「ヘルプ」、ヘルプ／金庫ゲート／共有画面では「トップ」または「戻る」の簡潔な単一行ラベル、`whitespace-nowrap`、`min-h-[44px]`）。
     - **主 CTA 1 点**（トップ画面「はじめる」／「金庫を開く」、ヘルプ画面「金庫を開く」等。`375px` かつ `19px` 最大文字サイズ時でも合計幅 `<= 351px` に収まり、横はみ出し `0px` かつ 2 行折り返しゼロを保証）。
   - **固定ヘッダー高さ**: `.chrome-topbar`（`clamp(50px, 3.35rem, 58px)`）を維持し、`375×812` モバイル画面占有率を **最大 `7.1%`（上限 `15%` に対し十分な余裕）** に収める。
2. **画面・PDF・テストの 3 者書体統一（`BIZ UDPGothic`）**:
   - 画面表示（`index.html` Google Fonts `BIZ UDPGothic:wght@400;700` ＋ `src/index.css` `@font-face` ローカル `/fonts/BIZUDPGothic-Regular.ttf` フォールバック）、本番オフライン PDF 出力、Vitest PDF テストの 3 者を同一のユニバーサルデザイン日本語ゴシック `BIZ UDPGothic` へ統一し、視認性・数字判別性（`tabular-nums` 併用）・画面と提出書面の完全一致を実現する。
3. **公開 GitHub Pages 画面イメージギャラリー（`visual-site/index.html`）の情報設計**:
   - 初見の利用者（`README.md` 経由の訪問者）と品質検収担当者の双方にとって見やすいクリーンな 60-30-10 中立配色（ゼロピル規律・余計な装飾ドットなし・合成デモデータ自動撮影の明示注記）。
   - **失敗ケース最優先配置**: 失敗（FAIL）が 1 件でもあればページ最上部の「要確認（失敗ケース）」帯へ先頭表示し、具体的な違反要素名・セレクタ・実測値（横はみ出し px・44px 未満ボタン一覧・axe ルール ID・実名漏洩詳細）を即判別可能にする。全件 Pass 時は落ち着いた成功サマリー＋4 カテゴリ（未解錠画面／ワークスペース／開閉 UI／品質状態）ギャラリーとして一覧閲覧できる。
   - **内部管理 ID 非露出（`REQ-117`）**: 利用者向けの画面ラベル・見出し・説明文には `REQ-*` / `U-*` / `Phase *` 等の内部 ID を一切露出しない。

### 1.2 7 大 UX ジャーニー（`UXJ-01` 〜 `UXJ-07`）

| ID | 関連 REQ | エンドツーエンド UX フロー | 異常・空・仮名時の回復導線 |
| :--- | :---: | :--- | :--- |
| **UXJ-01** | `REQ-189` | **未解錠状態での外観テーマ＆文字サイズ即時切替と永続・引継**: 初回訪問のトップ（`/`）でダークモード切替・文字サイズ「大 19px」を選択 → 即座に `html.dark` と `--app-font-size: 19px` が反映 → ヘルプ（`/help`）・金庫ゲート（`/app`）・共有ゲスト画面へ移動しても維持 → ブラウザ再読込後も維持 → 新規金庫を作成して解錠すると、選択していたダーク＆19px が暗号化金庫の初期設定として自動継承される。 | ローカル記憶領域（`localStorage`）が利用不可・破損値・シークレットモード制限下でも例外で画面を落とさず、既定値（ライト・16px）へ安全フォールバックしつつメモリ上のセッション切替は正常動作する。 |
| **UXJ-02** | `REQ-189` | **既存金庫解錠時の暗号化設定優先整合**: 未解錠状態で一時的にテーマを切り替えた後、既存金庫を解錠 → 暗号化金庫内に保存された利用者設定（`darkMode` / `fontSize`）が優先適用され、ローカル非機密表示プリファレンスへも同期される。ロック後はその表示設定が維持される。 | 保存対象は非機密 2 項目（`darkMode`・`fontSize`）のみに厳格限定。事案名・パスフレーズ・鍵・PII は 1 バイトも平文保存しない。 |
| **UXJ-03** | `REQ-190` | **モバイル狭幅（`375×812`）での未解錠 4 画面快適操作**: スマホ幅でトップ・ヘルプ・金庫ゲート・共有ゲスト画面を閲覧し、テーマ切替・文字サイズ変更（19px 拡大含む）・ナビ遷移をタップ → 横スクロール発生 `0px`、全ボタン `44×44px` 以上、ヘッダー高さ `15%` 以内、要素見切れ・重なりゼロ。 | 19px 最大文字サイズ時でもトップバーのラベルが 2 行崩れやはみ出しを起こさないよう、`U-28` で狭幅用簡潔ラベルと `min-w-0 truncate` を強制する。 |
| **UXJ-04** | `REQ-191` | **画面と提出 PDF の書体完全一致（`BIZ UDPGothic`・完全オフライン対応）**: 画面で証拠・時系列・支払台帳を確認（`BIZ UDPGothic` 描画）→ 出力・共有画面から提出用 PDF をオフライン生成 → 生成 PDF も同一の `BIZ UDPGothic` で明瞭に文字・数字・透明 OCR 層が埋め込まれる（外部通信ゼロ）。 | オンライン時は Google Fonts で Regular/Bold を描画し、完全オフライン PWA 時もローカル同梱 `/fonts/BIZUDPGothic-Regular.ttf` の `@font-face` によりシステムフォントへの劣化なく同一書体を維持する。 |
| **UXJ-05** | `REQ-192` | **合成デモ金庫による全画面・空/長文・開閉 UI 自動巡回と 7 大品質ゲート**: CI の Playwright スイートが未解錠 4 画面を検証した後、合成デモデータのみで新規金庫を作成・解錠し、①空 0 件状態、②長文タイトル・複数事案・人物・証跡・金銭・主張投入済状態、③開閉 UI（右 AI 相談・横断検索・モーダレス窓・ヘッダードロップダウン・モバイルドロワー）を自動巡回し、7 大機械指標（見切れ/重なり・44px/15%・19px/ダーク・実クリック遷移・ライブ仮名 0 漏洩・404/例外 0・axe 重大違反 0）を検証する。 | いずれか 1 項目でも失敗した場合は該当画面の PNG スクリーンショット・違反要素セレクタ・実測値を `manifest.json` と HTML レポート最上部へ必ず出力したうえでテストを Fail させ、原因特定を即可能にする。 |
| **UXJ-06** | `REQ-192` | **ライブ仮名モード実ブラウザ 0 漏洩検証**: 合成ダミー実名（例：`架空太郎` / `架空商事株式会社`）と仮名ルールを登録し、ヘッダーの「仮名表示」メニューからライブ仮名モードを ON に切替 → 関係マップ・時系列・横断検索・ブラウザタブタイトル（`document.title`）のいずれからもダミー実名文字列が `0` 件であることを実ブラウザ DOM で検証する。 | 実名文字列が 1 箇所でも DOM に残存した場合は該当テキスト抜粋と要素ロケータを記録して即 Fail させる。 |
| **UXJ-07** | `REQ-192`, `REQ-193` | **README からの公開画面イメージギャラリー閲覧**: 利用者が `README.md` のリンクから `https://jakenjarvis.github.io/ShokoBan/` を開く → 合成デモデータで最新コミットから自動撮影されたカテゴリ別画面一覧（PC・スマホ・ライト・ダーク）を閲覧し、インストール前にアプリの操作感と安全設計を確認できる。 | 画像クリックでフルサイズ PNG を確認可能。合成デモデータによる自動生成であり実データ・個人情報を一切含まない旨をヘッダーおよびフッターへ明記する。 |

---

## 2. 全画面 UI 影響全数インベントリ（既存 55 ファイル ＋ 新規候補 `U-28` ＝ 全 56 件・代表抜粋禁止）

> **監査規則**: リポジトリ内の全 UI コンポーネント 55 件（`src/App.tsx` ＋ `src/components/*.tsx` 21 件 ＋ `src/components/modeless/*.tsx` 4 件 ＋ `src/components/pure/*.tsx` 16 件 ＋ `src/components/primitives/*.tsx` 11 件 ＋ `src/components/ui/*.tsx` 2 件）および新規純粋部品候補 `U-28` の **全 56 件** を 1 件残らず掲載する。`Phase 4C` 検収チェックリストおよび `Phase 10` 最終検収で全 56 行を 1 対 1 で消込み確認する。
> ※実ブラウザ検証（`REQ-192`）の初回 CI 実行で「対象外（視覚検証対象）」と記載した既存画面に横はみ出し・44px 未満・axe 違反が実測検出された場合は、同サイクルで `Phase 0C` 差戻または該当修正として対象化する。

### 2.1 新規純粋 UI コンポーネント候補（`src/components/pure/` — 1 件：`U-28`）

| # | 部品 ID | ファイルパス | 判定 | 関連 REQ | 意味的最小責務 ＆ 基礎部品構成 |
| :-: | :---: | :--- | :---: | :---: | :--- |
| **新1** | `U-28` | `src/components/pure/StandaloneTopBar.tsx` | **v2.6 新規候補** | `REQ-189`, `REQ-190` | 未解錠・独立 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）で共通使用するレスポンシブ 1 行トップバー。**`U-17`（`UiButton` / `UiIconButton`）と `U-18`（`UiPopoverPanel`）のみで構成（生タグ 0 件）**。ライト／ダーク 1 クリック切替＋文字サイズ 3 段階（`14 / 16 / 19px`）ポップオーバー＋狭幅簡潔ブランド表示＋副ナビ/主 CTA を必須 Props で統一し、`375×812` 横はみ出し `0px`・全操作 `44×44px`・固定高 `<= 15%` を全 4 画面へ一括保証する。 |

### 2.2 ルート ＆ シェル・トップレベル画面・専用ビュー・モーダル（`src/App.tsx` ＋ `src/components/*.tsx` — 22 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容（対象時）または除外理由（対象外時） | 利用する `U-xx` |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 0 | `src/App.tsx` | **v2.6 対象** | `REQ-189` | ① `handleChangeFontSize`（`updateGlobalSettings({ fontSize })`）を追加。② 未解錠独立 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）すべてへ `darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize` を漏れなく配線。③ 解錠後組み込み `ShareGuestViewer` へ `embeddedInUnifiedShell={true}` を明示渡し。 | —（ルート調停） |
| 1 | `src/components/AppShell.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-190`, `REQ-192` | 既存の解錠後シェル。設定ポップオーバーのテーマ・文字サイズ切替がローカル非機密プリファレンスとも整合することを確認し、Playwright 実ブラウザ検証（PC/モバイル・19px・ヘッダーメニュー・検索モーダル・モバイルドロワー・axe）で 0 違反を確認（検出時は `44px` / `<= 15%` / コントラストを是正）。 | `U-01`, `U-11`, `U-15`, `U-17〜U-26` |
| 2 | `src/components/NodeGraphView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 解錠後主画面（関係マップ・時系列・人物組織・争点シート）。空 0 件状態・合成デモ長文データ状態・ライブ仮名 ON 状態を Playwright で実撮影・7 大メトリクス検証（実測違反が出た場合のみ是正）。 | `U-04〜U-09`, `U-11`, `U-14`, `U-15`, `U-17〜U-26` |
| 3 | `src/components/EvidenceWorkspaceView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 証跡・文書・連絡タブ。空 0 件＆合成デモ投入状態を Playwright で実撮影・7 大メトリクス検証（機能仕様変更なし・実測違反が出た場合のみ是正）。 | `U-15` |
| 4 | `src/components/TimelinePersonOrgView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | サイドバー専用時系列・人物・組織ビュー。Playwright 実撮影・検証対象（機能変更なし）。 | `U-07`, `U-08`, `U-15`, `U-17〜U-26` |
| 5 | `src/components/PaymentsLedgerView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 金銭・契約ビュー。合成デモ取引・契約投入状態で Playwright 実撮影・7 大メトリクス検証（機能変更なし・実測違反時のみ是正）。 | `U-15` |
| 6 | `src/components/AiAndLawView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 法令・AI 分析ビュー。チェックリスト／法令／BYO-AI 9 種分析画面を Playwright 実撮影・検証対象（機能変更なし）。 | `U-10`, `U-15` |
| 7 | `src/components/OutputAndShareView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-191`, `REQ-192` | 出力・共有ビュー。Playwright 実撮影・検証対象（PDF 日本語フォントは `B-10` 経由で自動 `BIZ UDPGothic` 化）。 | `U-15` |
| 8 | `src/components/CrossScopeManagementHub.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 共通 ⇄ 事案 横断管理ハブ（仮名辞書等）。合成仮名ルール登録・検証経路として Playwright 実撮影・検証対象（機能変更なし）。 | `U-15` |
| 9 | `src/components/LibrarySettingsGuideView.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 事案設定・ゴミ箱・共通設定（AI・同期・金庫）。Playwright 実撮影・検証対象（機能変更なし）。 | `U-10`, `U-15` |
| 10 | `src/components/AiConsultantPanel.tsx` | **v2.6 検証対象（必要時是正）** | `REQ-192` | 右ドック AI 相談パネル。開閉オーバーレイとして Playwright 実撮影・7 大メトリクス検証対象（機能変更なし）。 | `U-12`, `U-13`, `U-17〜U-26` |
| 11 | `src/components/AiConsultantLogViewer.tsx` | **対象外** | — | 除外理由：`global-ai` 内のサブ履歴ビューであり、本 CHANGE の 3 不具合・フォント・独立画面対象外（`global-ai` 画面検証内で崩れゼロを確認）。 | — |
| 12 | `src/components/LandingPage.tsx` | **v2.6 対象** | `REQ-189`, `REQ-190`, `REQ-192` | ① 独立モードの独自 `<header>`（`BUG-02` `+79px` 溢れ原因）を **`U-28`（`StandaloneTopBar`）** へ置換し、`375×812` 横はみ出し `0px`・全操作 `44×44px`・3 段階文字サイズ対応を実現。② `fontSize` / `onChangeFontSize` を必須 Props 化。③ モバイル幅本文・カード・プレビュー枠の横はみ出し・コントラスト・axe 違反を点検是正。 | **`U-28`**（新規） |
| 13 | `src/components/VaultGateScreen.tsx` | **v2.6 対象** | `REQ-189`, `REQ-190`, `REQ-192` | ① 独立モードの独自 `<header>` を **`U-28`（`StandaloneTopBar`）** へ置換し、`darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize` を必須 Props 化。② 新規作成／解錠／リカバリ／復元／破棄タブの `375×812` 横はみ出し `0px`・`44×44px`・axe 準拠を確保。 | `U-01`, **`U-28`**（新規） |
| 14 | `src/components/ShareGuestViewer.tsx` | **v2.6 対象** | `REQ-189`, `REQ-190`, `REQ-192` | ① `embeddedInUnifiedShell`・`darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize` を必須 Props として追加。② 独立表示時（`!embeddedInUnifiedShell`）は **`U-28`（`StandaloneTopBar`）** を描画し、ライト／ダーク・文字サイズ切替と `375×812` 横はみ出し `0px`・`44×44px` を保証。③ 組み込み時は重複ヘッダーを非表示化。 | `U-15`, **`U-28`**（新規） |
| 15 | `src/components/BuiltInUserGuide.tsx` | **対象外** | — | 除外理由：`HelpPage` 内蔵コンテンツであり、グローバル CSS（`BIZ UDPGothic` / `--app-font-size` / `.dark`）を自動継承するため構造改修不要（`HelpPage` 実撮影で表示確認）。 | — |
| 16 | `src/components/HelpPage.tsx` | **v2.6 対象** | `REQ-189`, `REQ-190`, `REQ-192` | ① `darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize` を必須 Props として追加。② 独立モードの独自 `<header>` を **`U-28`（`StandaloneTopBar`）** へ置換し、`375×812` 横はみ出し `0px`・`44×44px`・テーマ/文字サイズ切替を完全対応。③ セクションタブ・検索欄のモバイル折り返し耐性を確保。 | **`U-28`**（新規） |
| 17 | `src/components/TrashPermanentDeleteModal.tsx` | **対象外** | — | 除外理由：完全削除確認モーダルであり、本 CHANGE の不具合 3 件および対象画面変更の範囲外（グローバルフォント・テーマ自動継承）。 | — |
| 18 | `src/components/WorkspaceDeepCopyModal.tsx` | **対象外** | — | 除外理由：事案複製モーダルであり、本 CHANGE の変更対象外（グローバルフォント・テーマ自動継承）。 | — |
| 19 | `src/components/BacklinkInspectorPanel.tsx` | **対象外** | — | 除外理由：v2.5 で基礎部品移行＆44px 是正済であり、本 CHANGE での仕様変更なし（グローバルフォント・テーマ自動継承）。 | `U-15`, `U-17`, `U-25`, `U-26` |
| 20 | `src/components/PwaInstallControl.tsx` | **対象外** | — | 除外理由：PWA 導入ボタン/ガイド部品であり機能変更なし（`HelpPage` / `AppShell` 設定ポップオーバー経由で視覚検証）。 | — |
| 21 | `src/components/WorkspaceSkeleton.tsx` | **対象外** | — | 除外理由：起動中スケルトン表示専用であり操作部品を持たないため対象外（`html.dark` 反映により未解錠ダーク時のチラつきも自然解消）。 | — |

### 2.3 モーダレス窓フレームワーク（`src/components/modeless/*.tsx` — 4 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容または除外理由 | 利用する `U-xx` |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 22 | `src/components/modeless/ModelessWindowForms.tsx` | **v2.6 検証対象** | `REQ-192` | モーダレス編集窓の開閉・入力表示を Playwright で実撮影・検証対象（v2.5 移行済のため仕様変更なし・実測違反時のみ是正）。 | `U-02`, `U-03`, `U-15`, `U-16`, `U-17`, `U-21`, `U-25`, `U-26` |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | **対象外** | — | 除外理由：モーダレス窓状態管理コンテキストであり、本 CHANGE での仕様変更なし。 | — |
| 24 | `src/components/modeless/ModelessWindowFrame.tsx` | **対象外** | — | 除外理由：v2.5 で Z-Index・レイアウト確定済であり、本 CHANGE での仕様変更なし。 | `U-11` |
| 25 | `src/components/modeless/ModelessWindowHost.tsx` | **対象外** | — | 除外理由：v2.5 で確定済であり、本 CHANGE での仕様変更なし。 | `U-11`, `U-17` |

### 2.4 既存純粋 UI コンポーネント層（`src/components/pure/*.tsx` — 16 ファイル：`U-01〜U-16`）

| # | 部品 ID | ファイルパス | 判定 | 関連 REQ | 具体的変更内容または除外理由 |
| :-: | :---: | :--- | :---: | :---: | :--- |
| 26 | `U-01` | `src/components/pure/CreateWorkspaceModal.tsx` | **対象外** | — | 除外理由：v2.5 で基礎部品化完了済。新規事案作成時の視覚は Playwright 巡回で確認。 |
| 27 | `U-02` | `src/components/pure/EntityFullEditorForm.tsx` | **対象外** | — | 除外理由：v2.5 完了済。モーダレス編集窓撮影で確認。 |
| 28 | `U-03` | `src/components/pure/GraphEdgeEditorForm.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 29 | `U-04` | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` | **対象外** | — | 除外理由：v2.5 で長文折り返し＆基礎部品化完了済。合成長文ノードで Playwright 実測検証。 |
| 30 | `U-05` | `src/components/pure/MultiEdgeSvgLayer.tsx` | **対象外** | — | 除外理由：v2.5 完了済。SVG フォントはグローバル CSS 継承で `BIZ UDPGothic` 化。 |
| 31 | `U-06` | `src/components/pure/CanvasDualFilterBar.tsx` | **対象外** | — | 除外理由：v2.5 でポップオーバー化完了済。本 CHANGE での仕様変更なし。 |
| 32 | `U-07` | `src/components/pure/TimelinePerspectiveView.tsx` | **対象外** | — | 除外理由：v2.5 で `U-27` クリップ保護完了済。合成デモデータで Playwright 実撮影検証。 |
| 33 | `U-08` | `src/components/pure/ActorRelationPerspectiveView.tsx` | **対象外** | — | 除外理由：v2.5 完了済。合成デモデータで Playwright 実撮影検証。 |
| 34 | `U-09` | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` | **対象外** | — | 除外理由：v2.5 完了済。合成デモデータで Playwright 実撮影検証。 |
| 35 | `U-10` | `src/components/pure/EgovCachedLawsPanel.tsx` | **対象外** | — | 除外理由：e-Gov キャッシュ一覧専用部品であり本 CHANGE の変更対象外。 |
| 36 | `U-11` | `src/components/pure/UnifiedModelessWindowFrame.tsx` | **対象外** | — | 除外理由：v2.5 完了済。モーダレス窓実撮影で確認。 |
| 37 | `U-12` | `src/components/pure/AiProposalBatchQueueView.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 38 | `U-13` | `src/components/pure/AiComposerSettingsBar.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 39 | `U-14` | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 40 | `U-15` | `src/components/pure/HumanFirstEntityTitle.tsx` | **対象外** | — | 除外理由：v2.5 完了済。長文タイトル省略動作を Playwright で実測検証。 |
| 41 | `U-16` | `src/components/pure/UnifiedTemporalExpressionPicker.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |

### 2.5 基礎 UI コンポーネント層（`src/components/primitives/*.tsx` — 11 ファイル：`U-17〜U-27`）

| # | 部品 ID | ファイルパス | 判定 | 関連 REQ | 具体的変更内容または除外理由 |
| :-: | :---: | :--- | :---: | :---: | :--- |
| 42 | `U-17` | `src/components/primitives/UiButton.tsx` | **対象外（`U-28` で利用）** | `REQ-189`, `REQ-190` | 除外理由：既存 `UiButton` / `UiIconButton` の契約で `44×44px`・役割 5 種を完全充足するため改変不要。`U-28` が直接利用。 |
| 43 | `U-18` | `src/components/primitives/UiDropdownMenu.tsx` | **対象外（`U-28` で利用）** | `REQ-189`, `REQ-190` | 除外理由：既存 `UiPopoverPanel` の契約（Esc/外クリック閉じ・Z-Index）で文字サイズ選択ポップオーバーを充足するため改変不要。`U-28` が直接利用。 |
| 44 | `U-19` | `src/components/primitives/UiSegmentedTabs.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 45 | `U-20` | `src/components/primitives/UiCommandBar.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 46 | `U-21` | `src/components/primitives/UiFormControls.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 47 | `U-22` | `src/components/primitives/UiOverlayContainers.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 48 | `U-23` | `src/components/primitives/UiGlobalMessageDock.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 49 | `U-24` | `src/components/primitives/UiSheetTabBar.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 50 | `U-25` | `src/components/primitives/UiFeedbackPrimitives.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 51 | `U-26` | `src/components/primitives/UiSurfaceCard.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |
| 52 | `U-27` | `src/components/primitives/UiBadgeAndSvgText.tsx` | **対象外** | — | 除外理由：v2.5 完了済。本 CHANGE での仕様変更なし。 |

### 2.6 共通 UI ヘルパー（`src/components/ui/*.tsx` — 2 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容または除外理由 |
| :-: | :--- | :---: | :---: | :--- |
| 53 | `src/components/ui/SafeMarkdownContent.tsx` | **対象外** | — | 除外理由：安全な Markdown 描画専用であり本 CHANGE の仕様変更なし。 |
| 54 | `src/components/ui/MaskedSecretInput.tsx` | **対象外** | — | 除外理由：秘密入力専用ヘルパーであり本 CHANGE の仕様変更なし（`VaultGateScreen` のモバイル撮影で表示確認）。 |

### 2.7 付録：UI コンポーネント外の関連フロントエンド・フォント・視覚検証・文書資産

| 対象パス | 関連 REQ | 変更内容 |
| :--- | :---: | :--- |
| `index.html` | `REQ-191` | Google Fonts 読込を `Noto Sans JP` から **`BIZ UDPGothic:wght@400;700`** へ変更（英字・等幅の `Plus Jakarta Sans` / `Public Sans` / `IBM Plex Mono` は維持）。 |
| `src/index.css` | `REQ-191` | `@font-face` でローカル同梱 `/fonts/BIZUDPGothic-Regular.ttf`（`font-display: swap`）を `BIZ UDPGothic` フォールバック登録し、`--font-sans` の日本語最優先書体を `"BIZ UDPGothic"` へ統一。 |
| `public/fonts/BIZUDPGothic-Regular.ttf`（新規）＆ `public/fonts/unifont_jp.ttf`（削除） | `REQ-191` | Google Fonts 公式 SIL OFL 1.1 の静的 TrueType フォント（約 4.45MB・Workbox 8MB 上限内）へ置換し旧 GNU Unifont を削除。 |
| `src/adapters/export/courtPdfExportAdapter.ts` ＆ `courtPdfExportAdapter.test.ts` | `REQ-191` | 既定フォント URL 定数 `/fonts/BIZUDPGothic-Regular.ttf` を一元化し、本番 PDF と Vitest PDF テストの双方で同一フォントファイルを使用（OS 固有 `/usr/share/fonts/...` 参照を全廃）。 |
| `src/store/vaultStore.tsx` / `src/store/slices/useSyncSlice.ts` / `src/store/slices/useSessionSlice.ts` / 専用非機密表示設定モジュール | `REQ-189` | 未解錠時でも `darkMode` / `fontSize` を即時ストア反映＋非機密 2 項目のみ端末ローカル保存・起動時復元・新規金庫作成時引継・既存金庫解錠時同期。 |
| `e2e/`（Playwright 視覚・品質検証スイート＋レポート生成） | `REQ-192` | 合成デモデータ巡回・7 大機械アサーション・`@axe-core/playwright`・カテゴリ別公開 GitHub Pages ギャラリー＆`manifest.json` 出力。 |
| `README.md` | `REQ-193` | 冒頭ドキュメント導線へ公開 GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/`）画面イメージギャラリーリンクと合成デモデータ注記を追加。 |

---

## 3. 導線対称性マトリクス（未解錠 4 画面 ⇄ 解錠後シェル ⇄ PDF 出力）

| 入口区分 | 主な該当ファイル | 本 CHANGE で担保する完全対称性 |
| :--- | :--- | :--- |
| **1. 未解錠・独立 4 画面のトップバー操作** | `LandingPage.tsx`, `HelpPage.tsx`, `VaultGateScreen.tsx`, `ShareGuestViewer.tsx`, **`U-28`（`StandaloneTopBar`）** | 全 4 画面で同一の `U-28` を使用し、**ライト／ダーク 1 クリック切替**・**3 段階文字サイズ（14/16/19px）ポップオーバー**・**ブランド表記**・**主/副ナビ**・**`375×812` 横溢れ `0px`**・**`44×44px` タップ領域**・**`<= 15%` ヘッダー占有率** を 100% 対称実装する。 |
| **2. 未解錠 ⇄ 新規金庫作成 ⇄ 解錠 ⇄ ロックの表示設定整合** | `App.tsx`, `vaultStore.tsx`, `useSyncSlice.ts`, `useSessionSlice.ts`, `useUiFeedbackSlice.ts` | 未解錠 4 画面のどこでテーマ／文字サイズを変えても即反映＆リロード維持。新規金庫作成時は未解錠設定を初期値継承。既存金庫解錠時は暗号化金庫設定を優先適用＆ローカル同期。ロック後も表示が急変しない。 |
| **3. 独立表示 ⇄ `AppShell` 組み込み表示の切替** | `LandingPage.tsx`, `HelpPage.tsx`, `ShareGuestViewer.tsx`, `AppShell.tsx` | 独立表示（`embeddedInUnifiedShell={false}`）では `U-28` トップバーを表示。解錠後 `AppShell` 組み込み表示（`embeddedInUnifiedShell={true}`）では `U-28` を非表示にして二重ヘッダーを防止し、`AppShell` 設定ポップオーバーと完全同期。 |
| **4. 画面表示 ⇄ 本番オフライン PDF ⇄ Vitest PDF テストの書体統一** | `index.html`, `src/index.css`, `courtPdfExportAdapter.ts`, `courtPdfExportAdapter.test.ts`, `public/fonts/BIZUDPGothic-Regular.ttf` | 3 者すべてが **`BIZ UDPGothic`**（同一 SIL OFL 1.1 フォント資産）を参照し、画面と提出書面とテストの書体・文字幅・視認性の乖離をゼロ化。 |
| **5. 解錠後ワークスペースの空状態 ⇄ 合成データ投入状態** | `AppShell.tsx`, `NodeGraphView.tsx`, 全専門画面, `e2e/` | 空 0 件状態で空白放置・エラー発生がないこと、および合成デモデータ（長文タイトル・仮名ルール・全種別）投入状態で横はみ出し・実名漏洩・死んだボタンがゼロであることを同一スイートで対称検証。 |

---

## 4. 標準 UI 状態マトリクス（全 8 状態区分 × 本 CHANGE 対象領域）

| 状態区分 | 未解錠独立 4 画面 ＆ `U-28`（`StandaloneTopBar`） | 解錠後ワークスペース ＆ 開閉 UI（実ブラウザ検証） | 3 者 `BIZ UDPGothic` 書体統一 | 公開 GitHub Pages ギャラリー（`visual-site/index.html`） |
| :--- | :--- | :--- | :--- | :--- |
| **通常状態（Normal）** | `U-28` が 1 行で簡潔に表示。ライト／ダーク切替と `Aa`（14/16/19px）が即座に動作しリロード後も維持。 | 全対象ビュー・右 AI 相談・横断検索・モーダレス窓が 0 エラー・0 横溢れで描画・操作可能。 | 画面（Google Fonts＋ローカル `@font-face`）・PDF・テストすべて `BIZ UDPGothic` で明瞭描画。 | 4 カテゴリ整理（未解錠／ワークスペース／開閉 UI／品質状態）、合成データ注記明示、クリックでフルサイズ PNG 拡大。 |
| **空状態（Empty / Zero）** | 金庫未作成時は `LandingPage`「今すぐ始める」→ `VaultGateScreen`「新しい金庫を作成」へ自然に誘導。共有ゲストはファイル/鍵入力案内を表示。 | 新規作成直後の 0 件ワークスペース（関係マップ・証跡・金銭・出力・ゴミ箱）が `UiEmptyState` 等で破綻なく表示され、コンソールエラー 0 件。 | PDF 出力対象 0 件でも既存事前ガードが維持されクラッシュしない。 | ケース 0 件の異常生成時は `allPassed: false` として「検証結果がありません」と明示。 |
| **大量・長文状態（Large / Overflow）** | `LandingPage` / `HelpPage` の長文見出し・表・FAQ カードが `375px` でも枠内折り返し（`overflow-wrap: anywhere` / `overflow-x-auto` テーブル保護）。 | 60 文字超の無空白日本語タイトルを含む合成デモノード・時系列・証跡・取引で、ページ全体および個別要素の右側見切れ・重なり 0 件。 | 長文日本語＋数字混在 PDF が `BIZ UDPGothic` で折り返し・埋込破綻せず生成。 | 30 件前後のスクリーンショットカードを `loading="lazy"` ＆ レスポンシブグリッドで高速表示。 |
| **エラー・バリデーション状態（Error）** | `localStorage` 読み書き不可／不正 JSON 時は例外を飲み込まず安全フォールバック（既定ライト・16px）。共有ゲスト誤鍵時はインライン日本語エラー。 | コンソールエラー・`pageerror`・HTTP 404・画像 `naturalWidth === 0` を 1 件でも検知したら即 Fail ＆ 詳細出力。 | フォントファイル読込失敗時は明確な `Result` エラー（`CRYPTO_ERROR` / `STORAGE_ERROR` 系契約準拠）を返却。 | **失敗ケース（FAIL）が 1 件以上あれば最上部「要確認」セクションへ自動ピン留め**し、違反セレクタ・実測値を赤枠表示。 |
| **実行前無効・ローディング（Disabled / Loading）** | テーマ切替時の 4.8 秒フェード中も操作ブロックせず即再切替可能（タイマー安全クリア）。金庫作成/解錠中は進捗表示＆二重送信防止。 | Argon2id 解錠待機や非同期画面描画完了を Playwright が確定的セレクタ待機で捕捉（フレーキー待機禁止）。 | Web フォント読込中も `font-display: swap`＋ローカルフォールバックで FOIT（透明文字）ゼロ。 | —（静的生成 HTML のため即時表示） |
| **ライブ仮名モード（Pseudonym ON）** | 未解錠ローカル表示設定は `darkMode`・`fontSize` の 2 項目のみ（PII・事案名一切ゼロ）。 | ライブ仮名 ON 状態でダミー実名（例：`架空太郎` / `架空商事株式会社`）が画面本文・`document.title`・横断検索結果のすべてで **0 件露出**。 | 仮名モード PDF 出力時も仮名化テキストを `BIZ UDPGothic` で正常埋込。 | 全スクリーンショットが 100% 合成デモデータ限定（実名・個人情報・API キー・秘密鍵 0 件）。 |
| **ライト／ダーク ＆ フォントサイズ（14 / 16 / 19px）** | 全 4 独立画面でライト／ダークおよび `14 / 16 / 19px` の全 6 組合せが破綻ゼロ（`html.dark` ＆ `--app-font-size` 即時反映）。 | `19px`（最大文字サイズ）＋ダークモードの最も厳しい組合せでも横はみ出し `0px`・ボタン重なり 0 件・axe コントラスト重大違反 0 件。 | 14/16/19px いずれのルートサイズでも `BIZ UDPGothic` の字間・行高（`1.65`）が明瞭。 | ライト／ダーク双方の撮影カードを並べて見比べ可能（テーマラベル明記）。 |
| **モバイル狭幅（`375×812`）＆ キーボード操作** | `U-28` の全ボタン `>= 44×44px`・固定ヘッダー高 `<= 15%`（約 6〜7%）・`375px` 横溢れ `0px`。`Aa` ポップオーバーは Tab / Enter / Esc で完結操作。 | モバイル下部タブバー＋ドロワー＋全対象画面で `scrollWidth <= clientWidth`・操作ボタン `44×44px` 基準・固定 UI 合計 `<= 15%` を実ブラウザ計測。 | モバイル画面でもローカル/Web `BIZ UDPGothic` が正常適用。 | スマホ幅でも 1 カラムで横溢れなく閲覧可能。 |

---

## 5. 純粋 UI 部品（`U-xx`）抽出候補リスト ＆ Phase 1 設計引継事項

### 5.1 新規純粋 UI 部品候補

| 候補 ID | 部品名（ファイルパス） | 抽出根拠（`UX_UI_SPEC.md §7.4` 基準） | 必須 Props 方針（非オプショナル原則） |
| :---: | :--- | :--- | :--- |
| **`U-28`** | **`StandaloneTopBar`**<br>(`src/components/pure/StandaloneTopBar.tsx`) | ① **4 画面**（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）で共通出現する独立ヘッダー＋テーマ切替＋3 段階文字サイズ制御を 1 部品へ統一。<br>② `U-17`（`UiButton` / `UiIconButton`）＋`U-18`（`UiPopoverPanel`）のみで構築し、生タグ 0 件・`UI_FOUNDATION_STAGE1_ALLOWLIST` 追加ゼロを厳守。<br>③ `375×812`（16px / 19px 双方）の横はみ出し `0px`・`44×44px` タップ領域・`<= 15%` 固定高を一箇所で完全保証し単体テスト可能化。 | `darkMode: boolean`、`fontSize: 'sm' \| 'md' \| 'lg'`、`onToggleDarkMode: () => void`、`onChangeFontSize: (next: 'sm' \| 'md' \| 'lg') => void`、`brandTitleFull: string`、`brandTitleCompact: string`、`onBrandClick: (() => void) \| null`、`sectionLabel: string \| null`、`secondaryAction: StandaloneTopBarAction \| null`、`primaryAction: StandaloneTopBarAction \| null` を **すべて必須（`?` 禁止）** とし、4 親画面の渡し漏れを `tsc --noEmit` で機械封殺する。 |

### 5.2 Phase 1 で併せて IF 設計すべき非 UI 部品候補（参考引継）
1. **非機密表示プリファレンス記憶ヘルパー（`B-xx` または `D-xx`＋adapter 境界）**:
   - 定数キー（例：`SHOKOBAN_DISPLAY_PREFS_STORAGE_KEY = 'shokoban.display_prefs.v1'`）へ一元化し、`{ darkMode: boolean; fontSize: 'sm' | 'md' | 'lg' }` の 2 項目のみを厳格バリデーション付きで読み書き（余計なフィールドは保存前・読込後ともに自動破棄し、機密混入を型＋実行時で二重遮断）。
2. **日本語フォント共通資産定数（`B-10` `courtPdfExportAdapter.contract.ts` 拡張）**:
   - `BIZ_UDP_GOTHIC_PUBLIC_FONT_URL = '/fonts/BIZUDPGothic-Regular.ttf'` および `BIZ_UDP_GOTHIC_FONT_FAMILY = 'BIZ UDPGothic'` を契約定数として一元化し、本番 PDF アダプタ・テスト双方から参照する（ハードコーディング禁止）。

---

## 6. 実ブラウザ撮影対象リスト（合成データ限定・実データ/PII/秘密情報絶対禁止）

> **公開プライバシー絶対原則（厳守）**:
> - 本リストの Playwright 実行（`e2e/`）および GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/`）へ掲載する全画面は、**100% スクリプト内で生成する架空の合成デモデータのみ** を使用する。
> - 実在の氏名・住所・電話番号・メールアドレス・案件内容・認証トークン・API キー・秘密鍵は一切使用しない。
> - 生成される PNG / HTML / JSON（`visual-site/`）は `.gitignore` 対象を維持し、Git リポジトリへコミットしない。

### 6.1 全ケース共通の 7 大機械品質アサーション（`docs/TEST_DESIGN.md` へ正式仕様化）

| 指標 # | 検証項目 | 自動合否基準（違反時は具体要素・実測値を記録して FAIL） |
| :---: | :--- | :--- |
| **M-01** | **ページ全体＆要素単位の横はみ出し・見切れ・重なり** | ① `doc.scrollWidth - doc.clientWidth <= 1px`<br>② 可視インタラクティブ要素・カード・見出しの `rect.right <= viewport.width + 1px`（横スクロールコンテナ内を除く）<br>③ 同一ツールバー／ヘッダー内の隣接ボタン同士の矩形重なり（面積重複 `> 2px`）が `0` 件 |
| **M-02** | **モバイル操作性（`375×812`）** | ① 可視の操作可能ボタン・主要リンクの `min(width, height) >= 44px`（微小装飾・明示例外を除く違反 `0` 件）<br>② 固定/スティッキー要素（上部ヘッダー＋下部固定ナビ）の合計高さが `viewport.height × 15%`（`121.8px`）以内 |
| **M-03** | **外観テーマ＆最大文字サイズ（`19px`）整合** | ① `theme === 'dark'` 時に `html.dark === true`、`light` 時に `false`<br>② `fontSize === 'lg'` 指定時に `getComputedStyle(html).fontSize === '19px'` かつ `M-01` 違反 `0` 件 |
| **M-04** | **実クリック状態遷移（死んだボタンゼロ）** | テーマ切替・文字サイズ切替・画面遷移・モーダル開閉・ドロワー開閉・仮名切替など各ケース固有のクリック操作後に期待する DOM / 状態変化が発生すること |
| **M-05** | **ライブ仮名モード実名 0 漏洩ガード** | ライブ仮名 ON ケースで、合成ダミー実名（`架空太郎` / `架空商事株式会社`）が `document.body.innerText`・`document.title`・横断検索結果のすべてで **0 件** |
| **M-06** | **アセット・通信・例外・PWA 健全性** | ① `console.error === 0` ＆ `pageerror === 0`<br>② アプリ内リソース（自ホスト `/...`）の HTTP `>= 400` 応答 `0` 件<br>③ 可視 `<img>` の `complete && naturalWidth > 0`（破損画像 `0` 件）<br>④ PWA `manifest.webmanifest`（または `<link rel="manifest">`）および `/fonts/BIZUDPGothic-Regular.ttf` の HTTP 200 疎通確認（代表ケースで検証） |
| **M-07** | **アクセシビリティ自動監査（`@axe-core/playwright`）** | `AxeBuilder`（WCAG 2.0/2.1 A/AA タグ）で **`impact: 'critical'` および `'serious'` の違反 `0` 件**（`moderate` / `minor` は件数とルール ID を `manifest.json` へ記録し回帰監視） |

### 6.2 撮影・検証ケース全一覧（4 カテゴリ・全 28 シナリオ）

> 実行時間見積り：Chromium 単一ブラウザ＋ローカル `vite preview` で合計約 **60〜120 秒**（GitHub Actions タイムアウトに対し十分高速）。

#### カテゴリ A：未解錠・独立 4 画面（10 シナリオ）

| Case ID | 公開ギャラリー表示名（内部 ID 非露出） | 画面 / ルート | ビューポート | テーマ / 文字 | 操作・確認内容 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `standalone-landing-pc-light` | トップ画面（PC・ライト） | `/`（`LandingPage`） | `1280×800` | Light / 16px | 初期描画・`BIZ UDPGothic` 適用・PWA/フォント疎通・M-01/03/06/07 |
| `standalone-landing-pc-dark` | トップ画面（PC・ダーク） | `/`（`LandingPage`） | `1280×800` | Dark / 16px | 実クリックでダーク切替 → `html.dark` 反映＆リロード維持確認（M-04） |
| `standalone-landing-mobile-light` | トップ画面（スマホ・ライト） | `/`（`LandingPage`） | `375×812` | Light / 16px | 横溢れ `0px`・44px タップ・固定ヘッダー `<= 15%`・M-01/02/06/07 |
| `standalone-landing-mobile-dark-lg` | トップ画面（スマホ・ダーク・文字大 19px） | `/`（`LandingPage`） | `375×812` | Dark / **19px** | 実クリックでダーク＋`Aa`→「大 19px」切替、最厳条件で横溢れ `0px`・44px・重なり `0`（M-01/02/03/04） |
| `standalone-help-pc-light` | ヘルプ・セキュリティ仕様（PC・ライト） | `/help`（`HelpPage`） | `1280×800` | Light / 16px | セクション切替クリック遷移・M-01/04/06/07 |
| `standalone-help-mobile-dark` | ヘルプ・セキュリティ仕様（スマホ・ダーク） | `/help`（`HelpPage`） | `375×812` | Dark / 16px | 未解錠ダーク切替実クリック・横溢れ `0px`・44px（M-01/02/03/04/07） |
| `standalone-gate-create-pc-light` | 金庫作成・解錠ゲート（PC・ライト） | `/app`（`VaultGateScreen`） | `1280×800` | Light / 16px | 作成／リカバリ／復元サブタブ切替クリック検証・M-01/04/06/07 |
| `standalone-gate-create-mobile-dark` | 金庫作成・解錠ゲート（スマホ・ダーク） | `/app`（`VaultGateScreen`） | `375×812` | Dark / 16px | 未解錠ダーク切替＆タブ操作・横溢れ `0px`・44px（M-01/02/03/04/07） |
| `standalone-guest-share-pc-light` | 限定共有ビューア（PC・ライト） | 共有ゲスト（`ShareGuestViewer`） | `1280×800` | Light / 16px | トップから「共有リンク」導線遷移・M-01/04/06/07 |
| `standalone-guest-share-mobile-dark` | 限定共有ビューア（スマホ・ダーク） | 共有ゲスト（`ShareGuestViewer`） | `375×812` | Dark / 16px | 独立トップバーでのダーク＆文字サイズ切替・横溢れ `0px`・44px（M-01/02/03/04/07） |

#### カテゴリ B：解錠後ワークスペース — 空 0 件状態 ＆ 合成デモデータ投入済状態（11 シナリオ）

> **合成デモデータ仕様（100% 架空）**:
> - 事案名：`架空・賃貸敷金返還整理サンプル事案（合成デモ）`
> - 仮名対象ダミー実名：`架空太郎` → 仮名 `当事者A`、`架空商事株式会社` → 仮名 `相手方管理会社B`
> - 長文ノードタイトル（60 文字超無空白）：`原状回復費用の負担区分に関する退去立会い時の合意確認および敷金返還請求書面の送付経緯についての詳細記録テスト項目`
> - 投入エンティティ：出来事（暦日あり＋相対時期あり）、前提/背景、主張（双方）、期限、人物・組織、合意/契約、入出金取引、仮名辞書ルール

| Case ID | 公開ギャラリー表示名 | 対象画面 | ビューポート | 状態・テーマ | 確認内容 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `workspace-empty-graph-pc-light` | 関係マップ（初期 0 件状態・PC・ライト） | `graph`（`NodeGraphView`） | `1280×800` | 空 0 件・Light | 新規金庫作成直後（未解錠設定引継確認含む）・空状態表示・M-01/06/07 |
| `workspace-demo-graph-pc-light` | 関係マップ（合成デモ・PC・ライト） | `graph`（`relation-map`） | `1280×800` | 合成デモ長文・Light | 長文タイトルカード見切れ/重なりゼロ・シートタブ・M-01/06/07 |
| `workspace-demo-graph-pc-dark-lg` | 関係マップ（合成デモ・PC・ダーク・文字大 19px） | `graph`（`relation-map`） | `1280×800` | 合成デモ・Dark / **19px** | 19px 最大文字＋ダーク時のコマンドバー＆カード整合・M-01/03/06/07 |
| `workspace-demo-timeline-pc-light` | 時系列スイムレーン（合成デモ・PC・ライト） | `timeline`（`U-07`） | `1280×800` | 合成デモ長文・Light | SVG 長文クリップ保護・シート切替クリック・M-01/04/06/07 |
| `workspace-demo-evidence-pc-light` | 証跡・文書・連絡（合成デモ・PC・ライト） | `evidence` | `1280×800` | 合成デモ・Light | サブタブ切替・ページタブ表示・M-01/04/06/07 |
| `workspace-demo-payments-pc-light` | 金銭・契約台帳（合成デモ・PC・ライト） | `payments` | `1280×800` | 合成デモ・Light | 整数円表示・サブタブ切替・M-01/04/06/07 |
| `workspace-demo-law-ai-pc-light` | 法令・AI 分析（合成デモ・PC・ライト） | `law-ai` | `1280×800` | 合成デモ・Light | チェックリスト／法令／BYO-AI 9 種タブ・M-01/04/06/07 |
| `workspace-demo-output-pc-light` | 出力・共有センター（合成デモ・PC・ライト） | `output` | `1280×800` | 合成デモ・Light | 立場切替・内容証明/提出パッケージタブ・M-01/04/06/07 |
| `workspace-demo-cross-pseudonyms-pc-light` | 横断管理・仮名辞書（合成デモ・PC・ライト） | `cross-pseudonyms` | `1280×800` | 合成デモ・Light | 2 ペイン表示・合成仮名ルール一覧・M-01/06/07 |
| `workspace-demo-settings-pc-light` | 事案設定・ゴミ箱（合成デモ・PC・ライト） | `workspace-settings` / `workspace-trash` | `1280×800` | 合成デモ・Light | 設定表示＆ゴミ箱画面切替・M-01/04/06/07 |
| `workspace-demo-global-vault-pc-dark` | 金庫・セキュリティ設定（PC・ダーク） | `global-vault` | `1280×800` | 合成デモ・Dark | 共通設定ダークコントラスト・M-01/03/06/07 |

#### カテゴリ C：開閉・オーバーレイ系 UI（5 シナリオ）

| Case ID | 公開ギャラリー表示名 | 対象 UI | ビューポート | テーマ | 操作・確認内容 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `overlay-ai-consultant-pc-light` | 右ドック AI 相談パネル（PC・ライト） | `AiConsultantPanel` | `1280×800` | Light | ヘッダー「AI相談」クリック展開 → 3 層非重なり＆閉じる動作・M-01/04/06/07 |
| `overlay-global-search-pc-light` | 横断検索モーダル（PC・ライト） | `AppShell` 検索（`Ctrl/Cmd+K`） | `1280×800` | Light | `Control+k` 起動 → 検索入力 → 候補タイトル優先表示＆Esc 閉鎖・M-01/04/06/07 |
| `overlay-modeless-editor-pc-light` | モーダレス編集窓（PC・ライト） | `ModelessWindowHost`＋`U-02` | `1280×800` | Light | `＋追加` から新規出来事/編集窓を起動 → 中間レイヤー描画・最前面非被り・M-01/04/06/07 |
| `overlay-header-dropdown-pc-light` | ヘッダー説明付きメニュー（PC・ライト） | `AppShell` 左メニュー / 設定ポップオーバー | `1280×800` | Light | 説明付きドロップダウン展開 → 画面端はみ出しゼロ＆Esc 閉鎖・M-01/04/06/07 |
| `overlay-mobile-drawer-light` | モバイル・ワークスペース＆サイドドロワー（スマホ） | `AppShell` モバイル＋ドロワー | `375×812` | Light | モバイル関係マップ→下部「メニュー」タップでドロワー展開、横溢れ `0px`・44px・固定 UI `<= 15%`（M-01/02/04/06/07） |

#### カテゴリ D：品質・プライバシー保護状態（2 シナリオ）

| Case ID | 公開ギャラリー表示名 | 対象機能 | ビューポート | 状態・テーマ | 確認内容 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `quality-live-pseudonym-pc-light` | ライブ仮名モード実名保護（PC・ライト） | ライブ仮名 5 大ガード | `1280×800` | ライブ仮名 ON・Light | ヘッダー「仮名表示」→ ON 切替 → 本文・`document.title`・横断検索結果からダミー実名（`架空太郎` / `架空商事株式会社`）が **0 件露出**（M-04/05/06/07） |
| `quality-mobile-workspace-dark-lg` | モバイル・ワークスペース（スマホ・ダーク・文字大 19px） | `AppShell`＋`NodeGraphView` | `375×812` | 合成デモ・Dark / **19px** | 解錠後最厳条件（スマホ＋ダーク＋19px）で横溢れ `0px`・44px・固定 UI `<= 15%`・axe 重大違反 0（M-01/02/03/06/07） |

---

## 7. 公開 GitHub Pages レポート（`visual-site/index.html` ＆ `manifest.json`）設計仕様

1. **`latest/manifest.json`（`schemaVersion: 2`）拡張構造**:
   - 各ケースに `category`（`'standalone' | 'workspace' | 'overlay' | 'quality'`）、`fontSize`（`'sm' | 'md' | 'lg'`）、`metrics`（`horizontalOverflowPx` / `clippedElementSamples` / `overlappingButtonPairs` / `undersizedButtonCount` / `undersizedButtonSamples` / `fixedHeaderRatioPct` / `documentHasDarkClass` / `rootFontSizePx` / `brokenImageCount` / `httpErrorCount` / `pseudonymLeakCount` / `pseudonymLeakSamples` / `axeCriticalCount` / `axeSeriousCount` / `axeViolationSamples`）を構造化出力する。
2. **`visual-site/index.html` のクリーンなギャラリー UI 構成**:
   - **ヘッダー**: 「証拠番（ShokoBan）画面イメージギャラリー ＆ 自動品質レポート」、対象コミット・生成日時・全件合否サマリー・`latest/manifest.json` リンク・**「本ページの画面はすべて合成デモデータを用いて自動撮影されており、実データや個人情報は一切含みません」** 注記。
   - **失敗優先セクション**: `failed > 0` の場合のみページ最上部へ「要確認（検出された不具合）」セクションを表示し、各失敗ケースの違反要素・実測値・エラー理由を一覧化。
   - **4 カテゴリ別ギャラリー**: カテゴリジャンプナビ（アンカーリンク）＋ 4 セクション（未解錠画面／ワークスペース／開閉 UI／品質・プライバシー保護状態）で、各カードにスクリーンショット・画面名・解像度・テーマ/文字サイズ・実測要約（テキスト区切り `·`、ゼロピル）を表示。
