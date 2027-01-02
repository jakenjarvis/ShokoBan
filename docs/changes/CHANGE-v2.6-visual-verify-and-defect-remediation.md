# CHANGE-v2.6: 既知不具合 3 件修正・画面/PDF/テスト日本語フォント統一・実ブラウザ視覚品質検証スイート全面拡充

> **メタ情報**
> - **Change ID**: `CHANGE-v2.6`
> - **ステータス**: `Merged (L0 凍結 — 2027-01-02 Phase 10 検収 Pass［commit 5ef7b6d / Run 53278620928・28/28 Pass・全 PNG 目視確認済］→ Phase 11 原本仕様書統合完了)`
> - **起票日**: `2026-12-31`
> - **新設要件 ID**: `REQ-189` / `REQ-190` / `REQ-191` / `REQ-192` / `REQ-193`
> - **対象原本仕様（Phase 0A〜10 読取専用・Phase 11 で統合）**:
>   - `docs/SPECIFICATION.md`（§2.1 未解錠導線・§7 出力/提出 PDF 日本語フォント・§11 品質/CI 検証）
>   - `docs/UX_UI_SPEC.md`（§1.1 UX-03/04/05/06・§2 未解錠独立 4 画面・§7 視覚検証/テスト基準）
>   - `docs/REQUIREMENTS_CHECKLIST.md`（`REQ-189〜REQ-193` 追記）
>   - `README.md`（画面イメージギャラリーリンク追記・Phase 6 で反映）
> - **対象外（非変更）**: E2EE 暗号アルゴリズム・`.shokoban-vault 1.0.0` バイナリフォーマット（`docs/DATA_FORMAT_SPEC.md`）・Firestore ルール（`firestore.rules`）・既存 188 要件の削除

---

## 1. Phase 0A: ヒアリング確定要件（認識合わせ完了）

### 1.1 確定方針（2026-12-31 ユーザー合意）
1. **進め方**: 案 A（1 サイクル統合）— 既知不具合 3 件の修正＋フォント統一＋実ブラウザ視覚品質検証スイート全面拡充＋README 画面ギャラリー導線を 1 つの `CHANGE-v2.6` として通常 16 フェーズワークフローで進める。初回 CI 実行で既存画面に新規の崩れや違反が見つかった場合も、同サイクルで対処（大量時は優先度整理して相談）。
2. **開発依存パッケージ**: `@axe-core/playwright` の `devDependencies` 追加を承認済。
3. **日本語フォント方針**: 画面と本番 PDF とテストで異なるフォント（旧 GNU Unifont ビットマップ調や OS 固有パス）を使うのではなく、**見栄えが良く読みやすい Google Fonts 系統の日本語フォントを「画面・本番 PDF 出力・テスト」の 3 者で完全統一**する。
4. **公開画面イメージギャラリー**: `https://jakenjarvis.github.io/ShokoBan/` を `README.md` から画面イメージギャラリーとして案内できるよう、見やすくクリーンなレポート構成へ整える。

### 1.2 既知不具合 3 件（Phase 0A 確定一覧）
- **BUG-01（未解錠時テーマ／文字サイズ無反応）**: `updateGlobalSettings` → `commitGlobalData` が未解錠時（`!currentHeader`）に早期リターンするため、金庫未作成・ロック中のトップ画面等でダークモード切替・文字サイズ変更が一切反応しない。
- **BUG-02（モバイル幅 `375×812` トップ画面ヘッダー横はみ出し）**: `LandingPage` 独立ヘッダーのロゴ＋名称（`shrink-0`）と右側ナビ群（`shrink-0`）の合計幅が `454px` となり、`375px` 端末で `+79px` 横はみ出しが発生。
- **BUG-03（CI 環境での PDF テストフォント `ENOENT` ＆ 画面/PDF フォント不一致）**: `courtPdfExportAdapter.test.ts:655` がコンテナ固有の `/usr/share/fonts/truetype/unifont/unifont_sample.ttf` を直接読み込み、GitHub Actions（`ubuntu-latest`）で失敗。加えて本番 PDF も旧 `unifont_jp.ttf`（ビットマップ調）を参照しており、画面表示フォントと乖離していた。

---

## 2. Phase 0B: CHANGE 機能差分仕様（Before / After・受け入れ条件）

### 2.1 要件差分一覧（Before / After）

#### `REQ-189`: 未解錠状態での外観テーマ（ライト／ダーク）＆文字サイズ（14/16/19px）即時反映・安全整合（BUG-01 修正）
| 項目 | Before（現行実装） | After（変更後仕様） |
| :--- | :--- | :--- |
| 未解錠時の外観・文字サイズ切替 | `commitGlobalData` が `if (!currentHeader) return;` で早期終了するため、トップ（`/`）・ヘルプ（`/help`）・金庫ゲート（`/app`）・共有ゲスト画面でライト／ダーク切替や文字サイズ変更を押しても状態・DOM ともに一切変化しない。 | 未解錠時（`!isUnlocked` / `!header`）であっても、UI 表示設定（`darkMode`・`fontSize`）は即座にストア状態と DOM（`html.dark`・5 秒緩やかフェード `theme-transitioning`・`--app-font-size`）へ反映される。 |
| 非機密 UI 設定の保持と金庫設定との整合 | 未解錠時の変更は破棄され、再読込や新規金庫作成時に引き継がれない。 | 非機密の画面表示プリファレンス（`darkMode`・`fontSize` の 2 項目のみ。事案名・PII・鍵情報は一切含めない）を端末ローカルの専用定数キーへ安全保持し、①未解錠中のリロード後も表示を維持、②新規金庫作成時は未解錠中に選択していた `darkMode`・`fontSize` を初期設定として暗号化金庫へ引き継ぎ、③既存金庫解錠時は暗号化金庫内の設定を優先適用（およびローカル表示プリファレンスへ同期）する。 |
| 対象画面 | 未解錠の独立 4 画面すべてで未動作（または反映不能）。 | 独立 4 画面（`LandingPage` / `HelpPage` / `VaultGateScreen` / `ShareGuestViewer`）および解錠後 `AppShell` すべてで一貫動作する。 |

#### `REQ-190`: モバイル狭幅（`375×812`）を含む全独立画面・統合シェルの横はみ出し 0px ＆ 44px タップ領域保証（BUG-02 修正）
| 項目 | Before（現行実装） | After（変更後仕様） |
| :--- | :--- | :--- |
| `LandingPage` 独立ヘッダー（`375×812`） | ロゴ＋`証拠番（ShokoBan）`（`shrink-0`）と右側ナビ（`ヘルプ`＋テーマ切替＋`今すぐ始める`、`shrink-0`）が横並び `454px` になり、`+79px` 横はみ出し。 | モバイル幅（`< 640px`）ではブランド表記を簡潔化／縮小耐性（`min-w-0 truncate`・狭幅では「証拠番」短縮表示または適切折り返し回避）し、ナビ余白・ラベルを最適化することで **`375×812` 横はみ出し `0px`（`scrollWidth <= clientWidth`）**、**全操作ボタン最小 `44×44px`**、**固定ヘッダー占有率 `15%` 以内** を満たす。 |
| その他独立画面・解錠後シェル | 実ブラウザ `375×812` での横はみ出し・要素見切れ・44px 未満の網羅検証が未実施。 | `HelpPage`・`VaultGateScreen`・`ShareGuestViewer` および解錠後主要画面すべてについて実ブラウザ検証（`REQ-192`）で横はみ出し `0px`・重大な見切れ/重なりゼロ・モバイル 44px 基準を満たすよう是正する。 |

#### `REQ-191`: 画面・本番 PDF 出力・テストの日本語フォント完全統一（Google Fonts `BIZ UDPGothic` 採用・BUG-03 修正）
| 項目 | Before（現行実装） | After（変更後仕様） |
| :--- | :--- | :--- |
| 画面表示フォント | `index.html` / `src/index.css` は `Noto Sans JP` を Google Fonts から読込（オフライン時は OS フォントへフォールバック）。 | 画面表示の日本語フォントを Google Fonts 公式ユニバーサルデザイン日本語ゴシック **`BIZ UDPGothic`（Regular 400 / Bold 700、SIL OFL 1.1）** へ統一する（`index.html` の Google Fonts 読込＋`@font-face` でローカル同梱 `/fonts/BIZUDPGothic-Regular.ttf` をフォールバック登録し、オフライン PWA でも同一書体を維持）。 |
| 本番 PDF 出力フォント | `createBrowserJapaneseFontProvider('/fonts/unifont_jp.ttf')` がビットマップ調の GNU Unifont（2.8MB）を参照しており、画面フォントと別書体で見栄えが劣る。 | 同梱フォントを **`public/fonts/BIZUDPGothic-Regular.ttf`（Google Fonts 公式・静的 TrueType・約 4.45MB・SIL OFL 1.1・裁判所提出書面/公文書向け高視認性 UD 書体）** へ置換し、`createBrowserJapaneseFontProvider('/fonts/BIZUDPGothic-Regular.ttf')`（既定パス定数一元化）として本番 PDF 出力へ適用する。外部ネットワーク通信ゼロ（Mode A 完全オフライン対応・Workbox 8MB 上限内）を維持し、旧 `public/fonts/unifont_jp.ttf` は削除する。 |
| PDF 自動テストフォント | `courtPdfExportAdapter.test.ts:655` がコンテナ固有 OS パス `/usr/share/fonts/truetype/unifont/unifont_sample.ttf` を直読みし、GitHub Actions（`ubuntu-latest`）で `ENOENT` 失敗。 | テストも本番と **完全同一の `public/fonts/BIZUDPGothic-Regular.ttf`** をリポジトリ相対パスから読み込み、`@pdf-lib/fontkit` による日本語 Unicode 埋込・透明 OCR 層・メタデータ全空検証を行う。OS 固有パスへの依存を完全廃止し、ローカル・CI・任意端末すべてで 100% 同一フォントで再現通過する。 |

> **フォント選定の技術根拠（なぜ `Noto Sans JP` ではなく `BIZ UDPGothic` を提案するか）**:
> - `Noto Sans JP` は Google Fonts 上で静的 `.ttf` 配布が終了しており、Variable Font（`NotoSansJP[wght].ttf`：`@pdf-lib/fontkit` でのサブセット埋込不安定リスク）か、静的 `.otf`（`NotoSansCJKjp-Regular.otf`：**約 16.5MB** で Workbox PWA 8MB 制限および配信容量を大幅超過）しか存在しない。
> - **`BIZ UDPGothic`（モリサワ設計・Google Fonts 公式・SIL OFL 1.1）** は、①静的 TrueType（`.ttf`）で `@pdf-lib/fontkit` 完全互換、②サイズ **4.45MB** と軽量でオフライン PWA 同梱可能、③文字の判別性・数字の明瞭さに優れたユニバーサルデザイン書体であり、証拠説明書・支払計算書・裁判所提出 PDF とアプリ画面の双方に最適。

#### `REQ-192`: 実ブラウザ視覚・品質検証スイート全面拡充 ＆ テスト仕様書（`docs/TEST_DESIGN.md`）正式管理
| 項目 | Before（現行実装） | After（変更後仕様） |
| :--- | :--- | :--- |
| 対象画面カバレッジ | 未解錠トップ画面（`/`）の 4 パターン（PC/モバイル × 明暗）のみ。 | 合成デモデータ限定（実データ・PII・機密ゼロ）で以下を自動巡回・撮影・検証する：<br>① **未解錠・独立 4 画面**: トップ（`/`）、ヘルプ（`/help`）、金庫ゲート（作成・解錠・リカバリ・復元）、共有ゲスト画面<br>② **解錠後ワークスペース（空 0 件状態 ＆ 合成デモデータ投入済・長文含む状態）**: 関係マップ、時系列・人物・組織、証跡・文書・連絡、金銭・契約、法令・AI 分析、出力・共有、事案設定、ゴミ箱、横断管理（仮名辞書・マスタ等）、共通設定<br>③ **開閉・オーバーレイ系 UI**: 右ドック AI 相談パネル、横断検索モーダル（`Ctrl/Cmd+K`）、モーダレス編集窓、ヘッダー説明付きドロップダウン、モバイルスライドサイドバー |
| 機械検出メトリクス（全 7 領域） | ページ全体横溢れ・コンソール/ページエラー・`html.dark` 確認のみ（44px 未満はログのみ）。 | テスト仕様書（`docs/TEST_DESIGN.md`）および `e2e/**/*.e2e.ts` で以下 7 領域を正式アサーション化：<br>1. ページ全体および要素単位の右側見切れ・横はみ出し・要素重なり検知<br>2. モバイル幅（`375×812`）での操作ボタン `44×44px` 基準＆固定ヘッダー占有率 `15%` 以内<br>3. 最大文字サイズ（`19px`）およびライト／ダーク切替時の崩れ・視認性検証<br>4. 実クリックによる状態遷移検証（死んだボタン・無反応 UI `0` 件）<br>5. ライブ仮名モード ON 中のダミー実名漏洩ガード検証（本文・タブタイトル・検索結果で露出 `0` 件）<br>6. 画像読込失敗（`naturalWidth === 0`）・HTTP 404・コンソールエラー・未処理例外・PWA マニフェスト検証<br>7. `@axe-core/playwright` によるアクセシビリティ自動監査（critical / serious 違反 0 件、その他は明確なルール管理） |
| 公開 GitHub Pages レポート（`visual-site/index.html` ＆ `manifest.json`） | 全ケースをフラット並列表示する最小 PoC ページ。 | ① 画面イメージギャラリーとして初見の利用者にも分かりやすいクリーンなデザイン（合成デモデータによる自動撮影である旨の明記）、② 失敗ケースの先頭強調表示・カテゴリ別グルーピング（未解錠画面／ワークスペース／開閉 UI／品質状態）、③ 具体的な違反要素名・セレクタ・実測値（はみ出し px・44px 未満ボタン・axe ルール ID 等）のカード＆`manifest.json` 出力を実装する。 |

#### `REQ-193`: `README.md` への画面イメージギャラリーリンク追加
| 項目 | Before（現行実装） | After（変更後仕様） |
| :--- | :--- | :--- |
| `README.md` の視覚案内 | テキスト説明のみで、インストール前にアプリの画面イメージを確認する公式導線がない。 | `README.md` の冒頭付近（概要またはドキュメント導線）へ、公開 GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/`）への「画面イメージギャラリー（最新コミットから合成デモデータで自動撮影）」リンクと注記を追加する。 |

---

### 2.2 画面・操作・用語・セキュリティ不変条件
1. **ゼロ知識・プライバシー不変条件の厳守**:
   - `REQ-189` で未解錠時の表示設定をローカル保持する場合、保存対象は **`darkMode`（boolean）と `fontSize`（`'sm' | 'md' | 'lg'`）の非機密 2 項目のみ** に厳格限定し、事案名・パスフレーズ・鍵・実名 PII は一切保存しない。ストレージキー名は定数へ一元化する（ハードコーディング禁止）。
   - `REQ-191` の日本語フォント同梱はローカル配信（`/fonts/BIZUDPGothic-Regular.ttf`）で完結し、PDF 出力時に外部サーバーへ利用者の文書内容やリクエストを送信しない。
   - `REQ-192` の Playwright 撮影および GitHub Pages 公開には **100% 合成デモデータのみ** を使用し、実データ・実名・秘密鍵・API キーを一切含めない。またスクリーンショット画像はリポジトリへコミットしない（`.gitignore` の `visual-site/` 維持）。
2. **内部管理 ID 非露出（`REQ-117`）**: UI および GitHub Pages の利用者向け表示ラベルには内部管理 ID（`REQ-*` / `D-*` / `U-*` / `Phase *` 等）を露出しない（技術メタデータの `manifest.json` フィールドを除く）。
3. **既存 188 要件の非削除確認**:
   - 既存の解錠フロー、金庫暗号化・復号、全 12 種マルチシート、全 22 ビュー、モーダレス窓 4 配置、右ドック AI 相談、出力センター（PDF / mints ZIP / 内容証明 / Excel / E2EE 共有）、ライブ仮名 5 大ガード、Firestore Dirty Dozen 防御のいずれも削除・到達不能化しない。

---

### 2.3 受け入れ条件（Acceptance Criteria / AC — Phase 4A・Phase 10 で 1 対 1 検証）

| AC ID | 対応要件 | 検証可能な完了条件 |
| :--- | :---: | :--- |
| **AC-01** | `REQ-189` | 未解錠状態（金庫未作成・ロック中）で独立 4 画面（トップ・ヘルプ・金庫ゲート・共有ゲスト）からライト／ダーク切替および文字サイズ切替（14/16/19px）を実行すると、即座に `html.dark` と `--app-font-size` が切り替わり、リロード後も維持され、新規金庫作成時に初期設定として引き継がれる。解錠時は暗号化金庫設定と整合する。 |
| **AC-02** | `REQ-190` | モバイル幅（`375×812`）およびデスクトップ幅（`1280×800`）で、独立 4 画面（特にトップ画面ヘッダー）および対象ワークスペース画面の横はみ出しが `0px`（`scrollWidth <= clientWidth`）、固定ヘッダー占有率が `15%` 以内、モバイル操作ボタンが `44×44px` 以上を満たす。 |
| **AC-03** | `REQ-191` | `public/fonts/BIZUDPGothic-Regular.ttf`（SIL OFL 1.1）が同梱され、旧 `public/fonts/unifont_jp.ttf` が廃止されている。画面（`index.html` / `src/index.css`）・本番 PDF 出力（`createBrowserJapaneseFontProvider`）・Vitest PDF テスト（`courtPdfExportAdapter.test.ts`）の 3 者がすべて `BIZ UDPGothic` を参照し、OS 固有パス参照が `0` 件であること。 |
| **AC-04** | `REQ-191` | ローカルおよび GitHub Actions（`ubuntu-latest`）の `ShokoBan CI`（`format:check` / `lint` / `test` / `build`）が全件 Pass（オールグリーン）すること。 |
| **AC-05** | `REQ-192` | `docs/TEST_DESIGN.md` に実ブラウザ視覚・品質検証（全巡回画面・7 大機械メトリクス・空/デモデータ状態・`@axe-core/playwright` 監査・レポート要件）が正式仕様として記載され、`e2e/` の Playwright スイートと 1 対 1 で対応していること。 |
| **AC-06** | `REQ-192` | 合成デモデータのみで未解錠 4 画面＋解錠後主要ワークスペース（空状態＆データあり長文状態）＋開閉 UI（AI 相談・横断検索・モーダレス窓・ドロップダウン・モバイルドロワー）を実ブラウザで自動巡回・撮影し、7 大メトリクス（見切れ/重なり・44px/15%・19px/ダーク・実クリック遷移・ライブ仮名実名露出 0 件・アセット/404/例外 0 件・axe 重大違反 0 件）がすべて Pass すること。 |
| **AC-07** | `REQ-192` | 公開 GitHub Pages（`https://jakenjarvis.github.io/ShokoBan/` および `latest/manifest.json`）がカテゴリ整理・失敗先頭表示・具体違反要素詳細・合成データ明記のギャラリー形式で生成・公開され、Phase 10 で AI が実 PNG 画像を目視確認して崩れ 0 件を確認すること。 |
| **AC-08** | `REQ-193` | `README.md` に `https://jakenjarvis.github.io/ShokoBan/` への画面イメージギャラリーリンクおよび合成デモデータ注記が記載され、リポジトリ内にスクリーンショット画像がコミットされていないこと。 |

---

## 3. Phase 0C: UX/UI 設計仕様・全画面インベントリ・撮影対象リスト（ユーザー承認済）
- 詳細正本: [`CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md`](./CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md)
  - 改修前ベースライン参照（GitHub Pages `c1a524b` 実測 `1/4 Pass`）
  - 7 大 UX ジャーニー（`UXJ-01〜UXJ-07`）
  - 全画面 UI 影響全数インベントリ（既存 55 コンポーネント＋新規純粋 UI 部品候補 `U-28`＝全 56 件）
  - 導線対称性マトリクス・全 8 状態マトリクス・新規純粋部品候補（`U-28` `StandaloneTopBar`）
  - 実ブラウザ撮影対象リスト（合成デモデータ限定・4 カテゴリ全 28 シナリオ・7 大機械品質アサーション＋`@axe-core/playwright`・公開ギャラリー設計）
