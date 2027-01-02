# 詳細テスト設計書 v2.6: 既知不具合 3 件修正・画面/PDF/テスト日本語フォント統一・実ブラウザ視覚品質検証スイート全面拡充（`REQ-189〜REQ-193`）

> **位置づけ**: 本書は Phase 2（第 2 回 IF 再監査・全 11 項目 Pass 確定ロック）完了後の正本 IF 定義書（`D-30 Rev.6` / `B-17 Rev.1` / `B-10 Rev.2` / `U-28 Rev.1`）および承認済差分仕様（[`CHANGE-v2.6-visual-verify-and-defect-remediation.md`](../changes/CHANGE-v2.6-visual-verify-and-defect-remediation.md) / [`CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md`](../changes/CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md)）を SSOT とした、v2.6 テスト設計正本である。
> **作成規律**: [`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) §4 の標準テンプレートに従い、**Stage A（Phase 4A: Confirmation）**・**Stage B（Phase 4B: Black-Box Falsification）**・**Stage B-2（Phase 4C: UX/UI 5 層検証＆56 行検収チェックリスト）** を独立したフェーズとして段階追記する。

---

## Stage A（Phase 4A: Confirmation テスト設計）: 仕様準拠の確認

> **担当ペルソナ**: Confirmation 担当（ドメインアナリスト／テストアーキテクト）
> **対象 SSOT**: `docs/SPECIFICATION.md`（読取専用）・`docs/UX_UI_SPEC.md`（読取専用）・承認済 `CHANGE-v2.6`（`REQ-189〜REQ-193`, `AC-01〜AC-08`）・確定ロック済 `D-30 Rev.6` / `B-17 Rev.1` / `B-10 Rev.2` / `U-28 Rev.1`

### 1. Context & Existing Tests Analysis（既存テスト構造と方針）

既存リポジトリのテスト構造・フレームワーク・規約を確認した結果を以下へ記録する。

1. **ユニット／統合テスト基盤**:
   - **テストランナー**: Vitest `5.1.2`（`npm run test` → `vitest run`）。`src/**/__tests__/*.test.ts(x)` に配置。
   - **命名・記述規則**: `describe('...', ...)` 配下に `it('[Confirmation] ...')`・`it('[Falsification #N] ...')` のタグ表記、AAA パターン（Arrange / Act / Assert）、境界・列挙の網羅に `it.each(...)`、1 テスト 1 責務、Fixture 最小化・完全独立性を採用。
   - **UI テスト環境**: `@testing-library/react` + `@testing-library/user-event` + `jsdom`（ファイル先頭 `// @vitest-environment jsdom`）。純粋 UI 部品（`src/components/pure/__tests__/*.test.tsx`）および親コンテナ配線テスト（`src/components/**/__tests__/*.test.tsx`）で実 DOM 操作・`data-testid`・`aria-label`・コールバック発火を検証。
2. **既存関連テストのカバレッジと改修箇所**:
   - `src/domain/config/__tests__/vaultConfigPolicy.test.ts`: `D-30` Rev.1〜Rev.5（Argon2id・自動ロック・バックグラウンド自動ロック・再認証・フォントプリセット `small-14`/`medium-16`/`large-19`・テーマ緩速切替）を網羅済。Rev.6 で追加された `DISPLAY_FONT_SIZE_CATALOG`・`DisplayFontSizeKey` 相互変換・`LocalDisplayPreferences` 厳密 2 項目検証/JSON 解析/シリアライズ/安全フォールバックは未テストのため追加する。
   - `src/adapters/storage/__tests__/browserDisplayPreferenceStore.test.ts`: 新規部品 `B-17` のため新設する（インメモリ `KeyValueStoragePort` 注入によりブラウザグローバル非依存で全境界検証）。
   - `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts`: 既存テストは `B-10` Rev.1 を網羅するが、655 行目がコンテナ固有 OS パス `/usr/share/fonts/truetype/unifont/unifont_sample.ttf` を直接読み込み GitHub Actions（`ubuntu-latest`）で `ENOENT` 失敗（`BUG-03`）。また `createBrowserJapaneseFontProvider()` の既定 URL および同一オリジン相対パス限定ガードは未検証。本 CHANGE で `BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH`（`public/fonts/BIZUDPGothic-Regular.ttf`）参照へ統一し、`B-10` Rev.2 契約テストを追加する。
   - `src/components/pure/__tests__/StandaloneTopBar.test.tsx`: 新規純粋 UI 部品 `U-28` のため新設する。
   - `src/store/__tests__/preUnlockDisplayPreferences.test.tsx`（または既存ストアテスト群拡張）: 未解錠時の `updateGlobalSettings({ darkMode, fontSize })` → `B-17` 同期・DOM 反映・新規金庫作成引継・既存金庫解錠優先整合を検証する。
3. **実ブラウザ視覚・品質検証基盤（Playwright）**:
   - `playwright.config.ts`: `testDir: './e2e'`、`testMatch: '**/*.e2e.ts'`、`workers: 1`、`timeout: 45_000`、`reducedMotion: 'reduce'`、`serviceWorkers: 'block'`、`webServer: vite preview --host 127.0.0.1 --port 4173`。
   - `e2e/visual-smoke.e2e.ts`: 現行は未解錠 `/` の 4 ケースのみ撮影し、同ファイル内 `persistRecordAndRebuildManifest` で `visual-site/index.html` と `visual-site/latest/manifest.json`（`schemaVersion: 1`）を出力。`testMatch: '**/*.e2e.ts'` が有効なため、L1 の `playwright.config.ts` を編集せず `e2e/` 配下へモジュール分割（ヘルパー＋4 カテゴリ 28 シナリオ）し、`@axe-core/playwright`（ユーザー承認済）を組み込んで `schemaVersion: 2` 出力へ拡張できる。

---

### 2. Requirements & Domain Model（要件・契約・ドメインモデル）

| 要件 ID | 対象責務部品 / 資産 | コアドメインモデル・契約要約 | 対応 AC |
| :---: | :--- | :--- | :---: |
| **`REQ-189`** (`BUG-01`) | `D-30 Rev.6`, `B-17 Rev.1`, `vaultStore` / `useSessionSlice` / `useSyncSlice` / `useUiFeedbackSlice`, `App.tsx`, 独立 4 画面 | `DisplayFontSizeKey = 'sm' \| 'md' \| 'lg'`（`FontSizeScale` 同一互換）、`DISPLAY_FONT_SIZE_CATALOG`（14/16/19px）、`DISPLAY_PREFERENCE_STORAGE_KEY = 'shokoban.display_prefs.v1'`、`LocalDisplayPreferences = { darkMode: boolean; fontSize: DisplayFontSizeKey }`（非機密 2 項目厳格限定）。未解錠時も即時状態・DOM（`html.dark` + `--app-font-size`）・`B-17` 同期。起動時同期復元・新規金庫作成引継・既存金庫解錠優先整合。 | `AC-01` |
| **`REQ-190`** (`BUG-02`) | `U-28 Rev.1` (`StandaloneTopBar`), `LandingPage`, `HelpPage`, `VaultGateScreen`, `ShareGuestViewer`, `AppShell` | 全 13 Props 必須の純粋トップバー（`U-17` / `U-18` のみで構成・生タグ 0 件）。狭幅 `< 640px` で `brandTitleCompact` / `compactLabel`、広幅 `>= 640px` で `brandTitleFull` / `label`、決定論 9 種 `data-testid`、`375×812` 横溢れ `0px`・全操作 `>= 44×44px`・固定ヘッダー占有率 `<= 15%`。 | `AC-02` |
| **`REQ-191`** (`BUG-03`) | `B-10 Rev.2`, `public/fonts/BIZUDPGothic-Regular.ttf`, `index.html`, `src/index.css`, `courtPdfExportAdapter.test.ts` | `BIZ_UDP_GOTHIC_FONT_FAMILY = 'BIZ UDPGothic'`、`BIZ_UDP_GOTHIC_PUBLIC_FONT_URL = '/fonts/BIZUDPGothic-Regular.ttf'`、`BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH = 'public/fonts/BIZUDPGothic-Regular.ttf'`。画面・本番オフライン PDF・Vitest PDF テストの 3 者を同一 SIL OFL 1.1 フォントへ統一し、旧 `unifont_jp.ttf` と OS 固有パス参照を全廃。`createBrowserJapaneseFontProvider` は同一オリジン相対パス（先頭 `'/'` かつ `'//'` 除外）のみ許可。 | `AC-03`, `AC-04` |
| **`REQ-192`** | `docs/TEST_DESIGN.md`, `e2e/`, `@axe-core/playwright`, GitHub Pages (`visual-site/`) | 100% 合成デモデータ限定で 4 カテゴリ・28 シナリオ（未解錠 10 / ワークスペース 11 / 開閉 UI 5 / 品質・仮名 2）を自動巡回し、7 大機械指標（`M-01〜M-07`）を正式アサーション化。失敗最上部ピン留め＋4 カテゴリギャラリー＋`manifest.json`（`schemaVersion: 2`）を生成。 | `AC-05`, `AC-06`, `AC-07` |
| **`REQ-193`** | `README.md` | 冒頭ドキュメント導線へ `https://jakenjarvis.github.io/ShokoBan/` 画面イメージギャラリーリンクおよび合成デモデータ自動撮影注記を追記。PNG は一切コミットしない。 | `AC-08` |

---

### 3. State Machine & Decision Table（状態遷移と判定表）

#### 3.1 未解錠 ⇄ 新規作成 ⇄ 既存解錠 ⇄ ロック 表示プリファレンス状態遷移（`REQ-189`）

| 現在状態 | トリガー / 操作 | 状態（`globalData.settings`） | DOM（`html.dark` / `--app-font-size`） | ローカル `B-17`（`shokoban.display_prefs.v1`） | 暗号化金庫（`B-02`） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **初回起動（未保存）** | アプリ起動 | `B-17.loadOrDefault()` → `{ darkMode: false, fontSize: 'md' }` | ライト・`16px` | 未作成 | 変更なし |
| **再読込起動（保存済）** | アプリ起動（`{ darkMode: true, fontSize: 'lg' }` 保存済） | 同期初期化で `{ darkMode: true, fontSize: 'lg' }` 復元 | 即時 `html.dark`・`19px`（チラつきなし） | 既存維持 | 変更なし |
| **未解錠（ロック中/金庫なし）** | `updateGlobalSettings({ darkMode: true })` | 即時 `darkMode: true` 更新 | 即時 `html.dark` + `theme-transitioning` 付与 | `B-17.save({ darkMode: true, fontSize })` 書込 | 書込なし（鍵なし正常） |
| **未解錠（ロック中/金庫なし）** | `updateGlobalSettings({ fontSize: 'lg' })` | 即時 `fontSize: 'lg'` 更新 | 即時 `--app-font-size: 19px` 更新 | `B-17.save({ darkMode, fontSize: 'lg' })` 書込 | 書込なし（鍵なし正常） |
| **未解錠 → 新規金庫作成** | `createNewVault(...)` | 未解錠中の `darkMode` / `fontSize` を新規 `GlobalVaultPayload.settings` 初期値へ継承 | 変更なく継続維持 | 最新値で同期維持 | 暗号化金庫へ初期値保存 |
| **未解錠 → 既存金庫解錠** | `unlockVault(...)`（金庫内 `{ darkMode: false, fontSize: 'sm' }`） | **暗号化金庫内の設定を優先適用**（`false`, `'sm'`） | 即時ライト・`14px` へ反映 | 金庫内設定（`false`, `'sm'`）で `B-17.save` 上書同期 | 復号読取のみ |
| **解錠中** | `updateGlobalSettings({ darkMode, fontSize })` | 即時更新 | 即時反映 | `B-17.save(...)` 同期更新 | 暗号化金庫へ永続保存 |
| **解錠中 → ロック** | `lockVault()` | 鍵・機密データは Zeroize 消去しつつ、表示設定は直前値（または `B-17.loadOrDefault()`）維持 | 画面が白飛び・文字サイズ急変しない | 直前値維持（非機密 2 項目のみ） | ロック済 |

#### 3.2 `B-10` `createBrowserJapaneseFontProvider(fontUrl)` URL 判定表（`REQ-191`）

| `fontUrl` 引数 | 正規化結果 | 許可判定 | 動作 |
| :--- | :--- | :---: | :--- |
| 省略（`undefined`） | `'/fonts/BIZUDPGothic-Regular.ttf'` | 許可 | `fetch('/fonts/BIZUDPGothic-Regular.ttf')` 実行・成功時バイト列キャッシュ返却 |
| `'/fonts/custom.ttf'`（単一先頭 `'/'` かつ `'//'` 以外） | `'/fonts/custom.ttf'` | 許可 | 同一オリジン相対パスとして `fetch` 実行・キャッシュ返却 |
| `'https://...'` / `'http://...'` / `'//...'` / `'data:...'` / `''` / `'   '` | 不正 | 拒否 | **`fetch` を 0 回呼び出し**、決定論的に `null` を返却（キャッシュ） |

#### 3.3 `U-28` `StandaloneTopBar` ポップオーバー・表示判定表（`REQ-189`, `REQ-190`）

| 状態 / Props | 描画・振る舞い |
| :--- | :--- |
| `darkMode === false` / `true` | `${p}-theme-toggle` の `aria-label` が `'ダークモードに切替'` / `'ライトモードに切替'`。クリックで `onToggleDarkMode()` を 1 回呼出。 |
| `fontSizePopoverOpen === false` → `${p}-font-size-trigger` クリック | `true` に遷移し `${p}-font-size-popover` 内に `DISPLAY_FONT_SIZE_CATALOG` 3 選択肢（`sm`/`md`/`lg`）を描画。現在値 `option.key === fontSize` がアクティブ表示。 |
| 選択肢クリック（例：`lg`） | `onChangeFontSize('lg')` を 1 回呼出し、ポップオーバーを即座に閉じる。 |
| `secondaryAction === null` / 非 `null` | `null` 時は `${p}-secondary-action` 非描画。非 `null` 時は `label`（広幅）・`compactLabel`（狭幅）・`ariaLabel` で描画し、クリックで `onClick()` 呼出。 |
| `primaryAction === null` / 非 `null` | `null` 時は `${p}-primary-action` 非描画。非 `null` 時は強調 `UiButton` で描画し、クリックで `onClick()` 呼出。 |
| `onBrandClick === null` / 非 `null` | `null` 時は非クリック見出しラッパ、非 `null` 時は `UiButton` として `${p}-brand` を描画しクリックで `onBrandClick()` 呼出。 |

---

### 4. Confirmation Test Matrix（仕様準拠・AC 1 対 1 テストマトリクス — 全 26 ケース）

#### 4.1 `D-30 Rev.6`（`VaultConfigPolicy` 非機密表示プリファレンス・フォントカタログ — 7 ケース）

| Test ID | 対象契約メソッド / 定数 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`D30-V26-C01`** | `DISPLAY_FONT_SIZE_CATALOG`, `listDisplayFontSizeOptions()` | `listDisplayFontSizeOptions()` を呼び出す | 3 件（`sm`/14px/`small-14`、`md`/16px/`medium-16`、`lg`/19px/`large-19`）を決定論的昇順で返し、全項目の `label`・`shortLabel` が非空かつ内部管理 ID（`REQ-`/`D-`/`U-`）を含まないこと | `AC-01` |
| **`D30-V26-C02`** | `validateDisplayFontSizeKey`, `resolveDisplayFontSizePx` | `it.each([['sm', 14], ['md', 16], ['lg', 19]])` で検証 | `validateDisplayFontSizeKey(k)` が `ok(k)`、`resolveDisplayFontSizePx(k)` が `ok(px)` を返すこと | `AC-01` |
| **`D30-V26-C03`** | `toFontSizePreset`, `fromFontSizePreset` | 全 3 キー（`sm`/`md`/`lg`）について双方向変換を実行 | `fromFontSizePreset(toFontSizePreset(k))` が元の `k` に完全一致し、`FONT_SIZE_PRESET_PX[preset]` が `resolveDisplayFontSizePx(k)` と一致すること | `AC-01` |
| **`D30-V26-C04`** | `validateLocalDisplayPreferences` | 全 6 組合せ（`darkMode: boolean` × `fontSize: 'sm' \| 'md' \| 'lg'`）を入力 | すべて `ok({ darkMode, fontSize })` を返し、戻り値オブジェクトの `Object.keys` が厳密に `['darkMode', 'fontSize']` の 2 キーのみであること | `AC-01` |
| **`D30-V26-C05`** | `serializeLocalDisplayPreferences`, `parseLocalDisplayPreferencesJson` | 全 6 組合せをシリアライズ → パース往復 | シリアライズ結果が最小 JSON（2 キーのみ・長さ `<= 1024`）であり、`parseLocalDisplayPreferencesJson` で完全一致復元されること | `AC-01` |
| **`D30-V26-C06`** | `resolveSafeLocalDisplayPreferences` | ①有効 JSON（`'{"darkMode":true,"fontSize":"lg"}'`）、②`null`、③`undefined` を入力 | ①は `{ darkMode: true, fontSize: 'lg' }`、②③は `DEFAULT_LOCAL_DISPLAY_PREFERENCES`（`{ darkMode: false, fontSize: 'md' }`）の新しいコピー（参照独立）を返すこと | `AC-01` |
| **`D30-V26-C07`** | `DISPLAY_PREFERENCE_STORAGE_KEY`, `DEFAULT_LOCAL_DISPLAY_PREFERENCES`, `LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH` | 契約定数を検証 | `DISPLAY_PREFERENCE_STORAGE_KEY === 'shokoban.display_prefs.v1'`、`DEFAULT_LOCAL_DISPLAY_PREFERENCES` が `{ darkMode: false, fontSize: 'md' }`、`LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH === 1024` であること | `AC-01` |

#### 4.2 `B-17 Rev.1`（`BrowserDisplayPreferenceStore` 同期ローカル境界アダプタ — 5 ケース）

| Test ID | 対象契約メソッド | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`B17-C01`** | `load()`（未保存） | 空のインメモリ `KeyValueStoragePort` で `load()` を呼出 | `ok(null)` を返し、ストレージへの書込を行わないこと | `AC-01` |
| **`B17-C02`** | `save()` → `load()` | `save({ darkMode: true, fontSize: 'lg' })` 後に `load()` を呼出 | 既定キー `DISPLAY_PREFERENCE_STORAGE_KEY`（`'shokoban.display_prefs.v1'`）へ厳密 2 キー JSON が保存され、`load()` が `ok({ darkMode: true, fontSize: 'lg' })` を返すこと | `AC-01` |
| **`B17-C03`** | `loadOrDefault()` | ①未保存時、②`{ darkMode: true, fontSize: 'sm' }` 保存後 にそれぞれ呼出 | ①は `{ darkMode: false, fontSize: 'md' }`（新規コピー）、②は `{ darkMode: true, fontSize: 'sm' }` を例外なしで返すこと | `AC-01` |
| **`B17-C04`** | `clear()` | 保存済状態（他キー `'unrelated.key': 'keep'` も併存）で `clear()` 実行後に `load()` | `clear()` が `ok(undefined)`、`load()` が `ok(null)` となり、無関係キー `'unrelated.key'` は完全保持されること | `AC-01` |
| **`B17-C05`** | カスタム `storageKey` 注入 | `storageKey: 'custom.prefs.test'` を注入して `save()` / `load()` / `clear()` | 指定キーのみへ読み書き・削除され、既定キー `DISPLAY_PREFERENCE_STORAGE_KEY` には一切触れないこと | `AC-01` |

#### 4.3 `B-10 Rev.2`（`CourtPdfExportAdapter` 3 者 `BIZ UDPGothic` フォント統一 — 4 ケース）

| Test ID | 対象契約メソッド / 定数 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`B10-V26-C01`** | `BIZ_UDP_GOTHIC_*` 契約定数 | 公開 3 定数を検証 | `BIZ_UDP_GOTHIC_FONT_FAMILY === 'BIZ UDPGothic'`、`BIZ_UDP_GOTHIC_PUBLIC_FONT_URL === '/fonts/BIZUDPGothic-Regular.ttf'`、`BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH === 'public/fonts/BIZUDPGothic-Regular.ttf'` であること | `AC-03` |
| **`B10-V26-C02`** | `createBrowserJapaneseFontProvider()`（既定引数＆キャッシュ） | グローバル `fetch` をモックし、引数省略で `createBrowserJapaneseFontProvider()` を生成して `loadJapaneseFontBytes()` を 2 回呼出 | 1 回目に `fetch('/fonts/BIZUDPGothic-Regular.ttf')` が呼ばれ非空 `Uint8Array` を返し、2 回目はキャッシュから同一内容を返して `fetch` 総呼出回数が `1` 回であること | `AC-03` |
| **`B10-V26-C03`** | `createBrowserJapaneseFontProvider('/fonts/alt.ttf')` | 同一オリジン相対パス `'/fonts/alt.ttf'` を明示指定して呼出 | `fetch('/fonts/alt.ttf')` が呼ばれて正常バイト列を返すこと | `AC-03` |
| **`B10-V26-C04`** | `generateSubmissionPdf` / `generatePaymentStatementPdf`（実 `BIZUDPGothic-Regular.ttf` 埋込） | リポジトリ相対パス `BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH`（`public/fonts/BIZUDPGothic-Regular.ttf`）から実フォントを読込、`unicodeFontProvider` 経由で日本語証拠説明書・透明 OCR 層付提出 PDF および支払計算書 PDF を生成 | `ok` かつ `%PDF-` 開始、`/FontDescriptor` および `/ToUnicode` ストリームを含み、`toWinAnsiSafe` による `?` 破壊がなく、PDF メタデータ（Author/Title/Subject/Creator/Producer）が全空であること | `AC-03`, `AC-04` |

#### 4.4 `U-28 Rev.1`（`StandaloneTopBar` 純粋 UI 部品 — 5 ケース）

| Test ID | 対象契約要素 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`U28-C01`** | 決定論 9 種 `data-testid` ＆ ブランド表示 | 全 13 必須 Props を渡して描画（`testIdPrefix: 'landing-topbar'`, `sectionLabel: '操作ガイド'`, `onBrandClick: fn`, `secondaryAction`, `primaryAction` 非 `null`） | `${p}`, `${p}-brand`, `${p}-section-label`, `${p}-theme-toggle`, `${p}-font-size-trigger`, `${p}-secondary-action`, `${p}-primary-action` がすべて描画され、`brandTitleFull` と `brandTitleCompact` 双方のテキストが存在すること | `AC-02` |
| **`U28-C02`** | ライト／ダーク 1 クリック切替 | `darkMode: false` で描画 → `${p}-theme-toggle` クリック、さらに `darkMode: true` で再描画 | `darkMode: false` 時の `aria-label` が `'ダークモードに切替'`、`true` 時が `'ライトモードに切替'`、クリックで `onToggleDarkMode` が 1 回呼ばれること | `AC-01`, `AC-02` |
| **`U28-C03`** | 文字サイズ 3 段階ポップオーバー（`D-30` カタログ描画） | `fontSize: 'md'` で描画 → `${p}-font-size-trigger` クリック → `${p}-font-size-option-lg` クリック | ポップオーバー `${p}-font-size-popover` が開き `DISPLAY_FONT_SIZE_CATALOG` の全 3 項目（`sm`/`md`/`lg`）が描画され、`lg` 選択で `onChangeFontSize('lg')` が 1 回呼ばれてポップオーバーが閉じること | `AC-01`, `AC-02` |
| **`U28-C04`** | 副ナビ・主 CTA・クリック可能ブランド | 各アクションボタンをクリック | `onBrandClick`・`secondaryAction.onClick`・`primaryAction.onClick` がそれぞれ 1 回ずつ呼ばれること | `AC-02` |
| **`U28-C05`** | 明示 `null` Props 制御 | `onBrandClick: null`, `sectionLabel: null`, `secondaryAction: null`, `primaryAction: null` を渡して描画 | `${p}-section-label`・`${p}-secondary-action`・`${p}-primary-action` が一切描画されず、`${p}-brand` は非クリック要素として描画され、テーマ切替・文字サイズ操作は正常機能すること | `AC-02` |

#### 4.5 統合・ストア・フロントエンド資産確認（`V26-INT` — 5 ケース）

| Test ID | 対象領域 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`V26-INT-C01`** | 未解錠時 `updateGlobalSettings` 即時反映＋`B-17` 同期 | 金庫未作成・未解錠の `VaultProvider` で `updateGlobalSettings({ darkMode: true })` および `updateGlobalSettings({ fontSize: 'lg' })` を実行 | ストアの `globalData.settings` が `{ darkMode: true, fontSize: 'lg' }` へ即更新され、`document.documentElement.classList.contains('dark') === true`、`--app-font-size === '19px'`、`localStorage[DISPLAY_PREFERENCE_STORAGE_KEY]` へ非機密 2 項目のみ保存されること | `AC-01` |
| **`V26-INT-C02`** | 再起動（再マウント）時の同期復元 | `localStorage[DISPLAY_PREFERENCE_STORAGE_KEY]` に `'{"darkMode":true,"fontSize":"sm"}'` がある状態で新規 `VaultProvider` をマウント | 初回描画時点から `globalData.settings.darkMode === true`・`fontSize === 'sm'`、および DOM の `html.dark === true`・`--app-font-size === '14px'` が復元されること | `AC-01` |
| **`V26-INT-C03`** | 新規金庫作成時の未解錠設定継承 | 未解錠状態で `darkMode: true`・`fontSize: 'lg'` へ切替後に新規金庫作成を実行 | 作成・暗号化保存された `GlobalVaultPayload.settings` が `{ darkMode: true, fontSize: 'lg' }` を初期値として継承し、解錠後も維持されること | `AC-01` |
| **`V26-INT-C04`** | 既存金庫解錠時の暗号化設定優先適用＆ローカル同期 | ローカル `B-17` が `{ darkMode: true, fontSize: 'lg' }` の状態で、金庫内設定が `{ darkMode: false, fontSize: 'sm' }` の既存金庫を解錠し、さらにロック | 解錠直後に暗号化金庫設定（`false`, `'sm'`）が優先適用され `localStorage[DISPLAY_PREFERENCE_STORAGE_KEY]` も `{ darkMode: false, fontSize: 'sm' }` へ同期され、ロック後もその表示設定が維持されること | `AC-01` |
| **`V26-INT-C05`** | 画面フォント・同梱フォント・`README.md` 静的整合 | `index.html`・`src/index.css`・`public/fonts/`・`README.md` を検査 | ①`index.html` と `src/index.css` が `BIZ UDPGothic` および `/fonts/BIZUDPGothic-Regular.ttf` `@font-face` を参照、②`public/fonts/BIZUDPGothic-Regular.ttf` が存在し旧 `public/fonts/unifont_jp.ttf` が不在、③`README.md` に `https://jakenjarvis.github.io/ShokoBan/` リンクと合成デモデータ注記が含まれること | `AC-03`, `AC-08` |

#### 4.6 受け入れ条件（`AC-01〜AC-08`）1 対 1 トレーサビリティ表

| AC ID | 対応要件 | Phase 4A Confirmation カバー Test ID | 備考（Phase 4C / Phase 9 / Phase 10 補完範囲） |
| :---: | :---: | :--- | :--- |
| **`AC-01`** | `REQ-189` | `D30-V26-C01〜C07`, `B17-C01〜C05`, `U28-C02〜C03`, `V26-INT-C01〜C04` | Phase 4C で独立 4 画面全親コンテナ配線＆実ブラウザ再読込維持を検証 |
| **`AC-02`** | `REQ-190` | `U28-C01〜C05` | Phase 4C 層 2・層 5（Playwright `375×812` / `1280×800` 実測 `M-01/M-02`）で全画面実測 |
| **`AC-03`** | `REQ-191` | `B10-V26-C01〜C04`, `V26-INT-C05` | Phase 4C 層 4 `grep` で旧 `unifont` / OS パス 0 件を機械保証 |
| **`AC-04`** | `REQ-191` | `B10-V26-C04` | Phase 9 ローカル 4 ゲート＋GitHub Actions `ShokoBan CI` 全 Pass で確定 |
| **`AC-05`** | `REQ-192` | 本書＋`docs/TEST_DESIGN.md §41` | Phase 4C 層 5 に全 28 シナリオ・7 指標の正式仕様を記載 |
| **`AC-06`** | `REQ-192` | —（UX/UI 実ブラウザ検証専用） | Phase 4C 層 5（28 シナリオ×7 指標 `M-01〜M-07`）＋停止ゲート②-V CI 実測で検証 |
| **`AC-07`** | `REQ-192` | —（公開 Pages ＆ AI 目視専用） | Phase 4C 層 5 `manifest.json` v2 仕様＋Phase 10 AI 実 PNG 目視確認で確定 |
| **`AC-08`** | `REQ-193` | `V26-INT-C05` | Phase 4C 層 4 で `visual-site/` 未コミット確認 |

---

### 5. Missing Requirements（仕様の曖昧さと明示した仮定／差戻要否判定）

Phase 2 再監査 Pass（11/11）済みの確定 SSOT を精査した結果、**ブロッキングとなる仕様未定義・矛盾は 0 件（Phase 0B / Phase 1 への差戻不要）** である。設計上の明示仮定を以下に記録する。

1. **仮定 A-01（`DisplayFontSizeKey` と `FontSizeScale` の互換）**: `D-30 Rev.6` 確定契約どおり `DisplayFontSizeKey = 'sm' | 'md' | 'lg'` は `src/domain/contracts.ts` の `FontSizeScale` と完全同一型であり、ストア・UI 間の変換コストやキャストは不要とする。
2. **仮定 A-02（既存金庫ロック後の表示維持）**: 既存金庫を解錠した際に金庫内設定で `B-17` へ同期済みであるため、その後に `lockVault()` しても `globalData.settings` の表示 2 項目（`darkMode` / `fontSize`）は直前値（＝`B-17` 同期値）を維持し、白画面フラッシュを起こさない（機密データ・暗号鍵のみ Zeroize 消去）。
3. **仮定 A-03（`playwright.config.ts` L1 非改変）**: `playwright.config.ts` は `testMatch: '**/*.e2e.ts'` かつ `workers: 1` のため、`e2e/` 配下の分割ファイルや Argon2id を含む一部テストでの `test.setTimeout(90_000)` 局所指定で要件を満たし、L1 設定ファイルは一切編集しない。

---

## Stage B（Phase 4B: Black-Box Falsification テスト設計）: 契約・仕様の破壊

> **担当ペルソナ**: Black-Box Falsification 担当（Adversarial Tester / シニア QA）
> **思考原則**: 実装コードを見ず・書かず、Phase 2 確定 IF 定義書（`D-30 Rev.6` / `B-17 Rev.1` / `B-10 Rev.2` / `U-28 Rev.1`）および [`security_spec.md`](../../security_spec.md) の契約境界を悪意を持って破る入力・障害・セキュリティ攻撃を網羅設計する。

### 6. Edge Cases & Failure Scenarios（11 項目エッジケースチェックリスト監査 ＆ 外部コンテキスト除外境界）

#### 6.1 11 項目エッジケースチェックリスト（全項目監査）

- [x] **#1 Null / Empty / Blank**: `null` / `undefined` / `''` / `'   '`（`D30-V26-F01`, `D30-V26-F05`, `B17-F01`, `B17-F02`, `B10-V26-F01`, `U28-F01`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH`（`1024` 境界値：`1024` OK / `1025` 拒否）、フォントバイナリ `0` バイトおよび Workbox PWA `8MB` 上限境界（`D30-V26-F05`, `B10-V26-F02`, `B10-V26-F04`）
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**: 破損 JSON・数値/文字列混入 `darkMode: "true"` / `1`・大文字/未知 `fontSize: "LG"` / `"xl"`・XSS ペイロード文字列（`D30-V26-F02`, `D30-V26-F03`, `D30-V26-F05`, `U28-F02`）
- [x] **#4 重複データ / 一意性制約違反**: 同名キー重複・単一ストレージキー隔離（他キー保護）・キャッシュ済みフォント取得の重複 `fetch` 抑止（`B17-F06`, `B10-V26-F01`）
- [x] **#5 競合状態（Race Condition） / 同時更新**: テーマ・文字サイズ高速連打・ポップオーバー連続開閉＆Esc/外側クリック連打（`U28-F03`, `V26-INT-F01`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: `fetch` HTTP 404/500・ネットワーク拒否・空 `ArrayBuffer(0)`・`localStorage` 書込失敗時のメモリ上 UI 動作継続（`B10-V26-F02`, `B17-F03`, `V26-INT-F01`）
- [x] **#7 トランザクションロールバック / 整合性破綻**: `storageKey` 空白時のストレージ無書換・ロック後平文 PII 非残存・破損フォント時のサイレント Helvetica 落下禁止（`B17-F01`, `B10-V26-F03`, `V26-INT-F02`）
- [x] **#8 外部サービス障害 / 遅延**: `storage === null`（SSR/制限環境）・`SecurityError`（Safari プライベート等）・`QuotaExceededError`（容量枯渇）（`B17-F03`, `B17-F04`, `V26-INT-F01`）
- [x] **#9 権限エラー / 期限切れデータ / 論理削除データ**: `security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃（`firestore.rules` 非改変・非回帰保証）および共有ゲスト誤鍵時の独立表示破綻防止（`V26-INT-F03`）
- [x] **#10 大容量データ / メモリ枯渇**: `1025` 文字超巨大 JSON 拒否・`public/fonts/BIZUDPGothic-Regular.ttf` の Workbox `8MB`（`8 * 1024 * 1024` バイト）未満保証（`D30-V26-F05`, `B10-V26-F04`）
- [x] **#11 セキュリティ攻撃ベクトル（XSS / SSRF / プロトタイプ汚染 / PII 漏洩 / Dirty Dozen）**: `JSON.parse` 固有 `__proto__` / `constructor` / `prototype` 汚染拒否、実行時 `as any` 余剰 PII（`passphrase`/`mvk`/`caseTitle`/`realName`）1 バイト非出力、`createBrowserJapaneseFontProvider` の外部 URL（`https://`/`http://`/`//`/`data:`）SSRF・外部通信 0 回遮断、XSS 文字列テキストエスケープ、Dirty Dozen 非回帰（`D30-V26-F04`, `D30-V26-F06`, `B17-F05`, `B10-V26-F01`, `U28-F02`, `V26-INT-F02`, `V26-INT-F03`）

#### 6.2 外部コンテキスト除外境界（IF 定義書 §3.1 準拠）
- `D-30`: 呼び出し画面種別や `prefers-reduced-motion` のブラウザ取得自体は呼び出し元責務のため対象外。
- `B-17`: 暗号化金庫設定とローカル設定の優先順位決定・DOM 適用はストア/UI 層責務のため `B-17` 単体テストの対象外（統合層 `V26-INT` で検証）。
- `B-10`: 仮名置換済テキスト作成（`D-19`）や黒塗り画像化（`B-09`）は呼び出し元事前条件のため対象外。
- `U-28`: 独立表示か `AppShell` 組み込み表示かの切替判定は親コンテナ（4 画面）責務のため `U-28` 単体テストの対象外（Phase 4C 層 2 で全親コンテナ検証）。

---

### 7. Black-Box Falsification Test Matrix（破壊的テストマトリクス — 全 23 ケース）

#### 7.1 `D-30 Rev.6` 破壊テスト（6 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`D30-V26-F01`** | #1 非オブジェクト入力 | `validateLocalDisplayPreferences` へ `null`, `undefined`, `[]`, `'{"darkMode":true}'`, `123`, `true` を `it.each` で投入 | 全件 `err('INVALID_INPUT')` かつ `error.field === 'preferences'` であること |
| **`D30-V26-F02`** | #3 型偽装 `darkMode` | `{ darkMode: 'true', fontSize: 'md' }`, `{ darkMode: 1, fontSize: 'md' }`, `{ fontSize: 'md' }` を投入 | 全件 `err('INVALID_INPUT')` かつ `error.field === 'darkMode'` であること |
| **`D30-V26-F03`** | #3 規定外 `fontSize` | `validateDisplayFontSizeKey` / `resolveDisplayFontSizePx` / `toFontSizePreset` / `fromFontSizePreset` / `validateLocalDisplayPreferences` へ `''`, `'xs'`, `'xl'`, `'LG'`, `'medium-16'`, `16`, `null` を投入 | 全件 `err('INVALID_INPUT')` かつ `error.field === 'fontSize'` であること |
| **`D30-V26-F04`** | #11 プロトタイプ汚染 | `parseLocalDisplayPreferencesJson('{"__proto__":{"polluted":true},"darkMode":true,"fontSize":"md"}')`、`constructor`・`prototype` 固有キー付き JSON、および `Object.defineProperty({}, '__proto__', { enumerable: true, value: {} })` を投入 | 全件 `err('INVALID_INPUT')` かつ `error.field === 'preferences'` で拒否され、`Object.prototype` が汚染されないこと。`resolveSafeLocalDisplayPreferences` は安全既定値へフォールバックすること |
| **`D30-V26-F05`** | #2/#3/#10 長さ上限・破損 JSON | `parseLocalDisplayPreferencesJson` へ `''`・`'   '`・`'{broken'`・長さ `1024`（空白パディング有効 JSON）と長さ `1025`（超過）を投入 | 空/破損/1025 超は `err('INVALID_INPUT')` かつ `error.field === 'rawJson'`、1024 以内有効 JSON は `ok`。`resolveSafeLocalDisplayPreferences` は例外を投げず既定値コピーを返すこと |
| **`D30-V26-F06`** | #11 余剰 PII 混入遮断 | `{ darkMode: true, fontSize: 'lg', caseTitle: '秘密事案', passphrase: 'secret', mvk: 'deadbeef', realName: '架空太郎' } as unknown as LocalDisplayPreferences` を `validateLocalDisplayPreferences` および `serializeLocalDisplayPreferences` へ投入 | ①`validate` 結果の `Object.keys` が `['darkMode', 'fontSize']` のみ、②`serialize` 結果 JSON 文字列に `caseTitle`/`passphrase`/`mvk`/`架空太郎` が 1 文字も含まれないこと |

#### 7.2 `B-17 Rev.1` 破壊テスト（6 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`B17-F01`** | #1/#7 空白 `storageKey` | `storageKey: ''` および `storageKey: '   '` で生成し `load()`, `save(...)`, `clear()`, `loadOrDefault()` を実行 | `load`/`save`/`clear` はすべて `err('INVALID_INPUT')` かつ `error.field === 'storageKey'` を返し `storage` の全メソッド呼出回数 `0` 回。`loadOrDefault()` は例外なく `{ darkMode: false, fontSize: 'md' }` の新規コピーを返すこと |
| **`B17-F02`** | #1/#3 `getItem === ''` 対 `null` | `storage.getItem` が空文字 `''`、空白 `'   '`、破損 JSON `'{bad'`、プロトタイプ汚染 JSON、1025 文字超文字列を返す各ケースで `load()` と `loadOrDefault()` を実行 | `load()` は全件 `err('INVALID_INPUT')`（`ok(null)` へ誤変換しないこと）、`loadOrDefault()` は例外なく安全既定値コピーを返すこと |
| **`B17-F03`** | #8 ストレージ不可 / `SecurityError` | ①`storage: null`、②`getItem`/`setItem`/`removeItem` が `DOMException('blocked', 'SecurityError')` を投げるストレージで `load`/`save`/`clear`/`loadOrDefault` を実行 | `load`/`save`/`clear` は `err('EXTERNAL_IO_ERROR')`（未捕捉例外 0）、`loadOrDefault()` は安全既定値コピーを返すこと |
| **`B17-F04`** | #8 容量超過 `QuotaExceededError` | `storage.setItem` が `DOMException('quota', 'QuotaExceededError')` を投げるケースで `save({ darkMode: true, fontSize: 'md' })` を実行 | `err('QUOTA_EXCEEDED')` を返すこと（未捕捉例外 0・`EXTERNAL_IO_ERROR` へ潰さないこと） |
| **`B17-F05`** | #11 実行時 PII 注入保存 | `save({ darkMode: false, fontSize: 'sm', passphrase: 'top-secret', caseTitle: '架空事案' } as unknown as LocalDisplayPreferences)` および不正型 `save({ darkMode: 'yes', fontSize: 'sm' } as never)` を実行 | ①余剰 PII 付有効入力では `storage.setItem` へ渡された生文字列が厳密に `'{"darkMode":false,"fontSize":"sm"}'` のみ（PII 0 バイト）、②不正型では `err('INVALID_INPUT')` かつ `storage.setItem` 呼出 `0` 回 |
| **`B17-F06`** | #4/#8 単一キー隔離 ＆ `clear` 障害 | 他キー `'other.app.key': 'preserve'` が存在するストレージで `save`/`clear` を実行、さらに `removeItem` が一般 `Error` を投げるケースを検証 | 正常時は他キー無傷、障害時は `err('EXTERNAL_IO_ERROR')` で安全捕捉されること |

#### 7.3 `B-10 Rev.2` 破壊テスト（4 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`B10-V26-F01`** | #1/#4/#11 SSRF・外部 CDN URL 拒否 | `createBrowserJapaneseFontProvider(url)` へ `it.each(['https://evil.example/f.ttf', 'http://localhost/f.ttf', '//cdn.example/f.ttf', 'data:font/ttf;base64,AAAA', '', '   ', 'fonts/relative.ttf'])` を投入し、`loadJapaneseFontBytes()` を 2 回呼出 | 全件で `null` を返し、`fetch` の呼出回数が厳密に `0` 回であること |
| **`B10-V26-F02`** | #6/#8 `fetch` HTTP 失敗・空ボディ・ネットワーク例外 | `fetch` が①HTTP 404、②HTTP 500、③HTTP 200 かつ空 `ArrayBuffer(0)`、④`Promise.reject(new TypeError('network'))` を返す各ケースで `loadJapaneseFontBytes()` を実行 | 全件で未捕捉例外を投げず決定論的に `null` を返すこと |
| **`B10-V26-F03`** | #7 破損・空フォントバイト拒否 | `unicodeFontProvider.loadJapaneseFontBytes` が①`new Uint8Array(0)`、②破損バイト `new Uint8Array([1, 2, 3, 4])` を返す状態で `generateSubmissionPdf` / `generatePaymentStatementPdf` を実行 | 無言で Helvetica へフォールバックせず、`err('EXTERNAL_IO_ERROR')` を明示返却すること |
| **`B10-V26-F04`** | #2/#10/#11 旧フォント/OS パス根絶 ＆ PWA 8MB 上限 | リポジトリ実ファイル検証：①`public/fonts/BIZUDPGothic-Regular.ttf` のバイト長が `> 0` かつ `< 8 * 1024 * 1024`（Workbox 上限内）、②`public/fonts/unifont_jp.ttf` が非存在、③`src/` 配下に `/usr/share/fonts` および `unifont_jp.ttf` 参照が `0` 件 | 全 3 条件を機械的に満たすこと |

#### 7.4 `U-28 Rev.1` 破壊テスト（4 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`U28-F01`** | #1 空白ラベル境界 | `brandTitleCompact: '   '`、`sectionLabel: '   '` で描画 | コンパクト表記が `brandTitleFull` へフォールバックされ、`${p}-section-label` は描画されないこと（例外 0） |
| **`U28-F02`** | #3/#11 XSS 文字列注入 | `brandTitleFull: '<script>window.__xss=1</script>'`, `sectionLabel: '<img src=x onerror=alert(1)>'` で描画 | リテラル文字列としてテキストエスケープ表示され、DOM 内に `<script>` / 不正 `<img>` が生成されないこと |
| **`U28-F03`** | #5 高速連打・Esc/外側クリック | テーマ切替 5 連打、`Aa` トリガー開→Esc 閉鎖、開→外側クリック閉鎖、開→同一サイズ再選択閉鎖を連続実行 | `onToggleDarkMode` が厳密 5 回発火、Esc/外側クリック/選択のすべてで `${p}-font-size-popover` が確実に閉鎖しエラー 0 件であること |
| **`U28-F04`** | #11 純粋性・規約違反スキャン | `src/components/pure/StandaloneTopBar.tsx` ソース静的確認 | 生 `<button>`/`<select>`/`<input>`/`<textarea>`・`rounded-full`・`border-l-4`・生 HEX/rgba・`localStorage`・`window.`・`document.`・内部管理 ID（`REQ-`/`U-`/`D-`）がすべて `0` 件であること |

#### 7.5 統合・プライバシー・非回帰破壊テスト（3 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`V26-INT-F01`** | #5/#6/#8 `localStorage` 完全遮断下の未解錠操作 | `localStorage.getItem` / `setItem` が常に `SecurityError` を投げる環境で `VaultProvider` を起動し、未解錠状態でテーマ切替・文字サイズ切替を連続実行 | クラッシュ・未処理例外 0 件で既定値起動し、メモリ上の `globalData.settings` と DOM（`html.dark` / `--app-font-size`）は正常に切り替わること |
| **`V26-INT-F02`** | #7/#11 ゼロ PII 平文保存監査 | 未解錠変更 → 合成事案名・パスフレーズ・ダミー実名（`架空太郎`）で金庫作成/解錠 → 設定変更 → ロック の全ライフサイクル後、`localStorage` の全キー・全値を検査 | `localStorage[DISPLAY_PREFERENCE_STORAGE_KEY]` の解析キーが厳密に `['darkMode', 'fontSize']` のみであり、`localStorage` 全体からパスフレーズ・事案名・実名・鍵文字列が `0` 件であること |
| **`V26-INT-F03`** | #9/#11 `security_spec.md` 非回帰確認 | 既存 `firestore.rules` 5 大不変条件・Dirty Dozen 12 攻撃テストおよび既存 `courtPdfExportAdapter` 黒塗り下層テキスト混入拒否（`INVARIANT_VIOLATION`）を実行 | すべて既存どおり 100% Pass し、本 CHANGE によるセキュリティ回帰が `0` 件であること |

---

### 8. Risk Assessment（Mutation Testing 観点による設計漏れ自己レビュー）

主要コードに対して想定されるミュータント（欠陥変異）を列挙し、上記 Phase 4A + 4B マトリクスで確実に殺傷できることを検証した。

| # | 想定ミュータント（実装で起こり得る欠陥変異） | 殺傷するテスト ID |
| :-: | :--- | :--- |
| 1 | `D-30` `validateLocalDisplayPreferences` で `Object.keys(raw)` を検査せず、余剰 PII プロパティごと `{ ...raw }` を返却する変異 | `D30-V26-C04`, `D30-V26-F06`, `B17-F05` |
| 2 | `D-30` `parseLocalDisplayPreferencesJson` で `rawJson.length >= 1024`（境界オフバイワン）または `__proto__` 固有プロパティ検査省略（`'__proto__' in parsed` の誤用含む）する変異 | `D30-V26-F04`, `D30-V26-F05` |
| 3 | `B-17` `load()` で `if (!raw) return ok(null)` と書いてしまい、空文字 `""` を破損 JSON ではなく未保存 `ok(null)` と誤認する変異 | `B17-C01`, `B17-F02` |
| 4 | `B-17` `save()` の `catch` で `QuotaExceededError` を判別せず一律 `EXTERNAL_IO_ERROR` へ潰す変異 | `B17-F03`, `B17-F04` |
| 5 | `B-17` で空白 `storageKey` を既定キーへサイレント補正してしまい `INVALID_INPUT`（`field: 'storageKey'`）を返さない変異 | `B17-F01` |
| 6 | `B-10` `createBrowserJapaneseFontProvider` の既定 URL が旧 `'/fonts/unifont_jp.ttf'` のまま残る、または `'//cdn.example/f.ttf'` を `startsWith('/')` のみで誤許可する変異 | `B10-V26-C02`, `B10-V26-F01` |
| 7 | `B-10` で `unicodeFontProvider` が破損バイトを返したときにサイレント Helvetica へフォールバックする変異 | `B10-V26-F03` |
| 8 | `useSyncSlice.ts` `updateGlobalSettings` が未解錠時に `if (!currentHeader) return;` で早期終了したままになる変異（`BUG-01` 再発） | `V26-INT-C01` |
| 9 | 既存金庫解錠時にローカル `B-17` 設定が暗号化金庫設定を上書きしてしまう優先順位逆転変異、または新規金庫作成時に未解錠設定を捨てて既定ライト/16px へリセットする変異 | `V26-INT-C03`, `V26-INT-C04` |
| 10 | `U-28` で文字サイズ選択後にポップオーバーを閉じ忘れる、または空 `brandTitleCompact` 時に空文字を描画してブランドが消える変異 | `U28-C03`, `U28-F01`, `U28-F03` |

---

## Stage B-2（Phase 4C: UX/UI 検証テスト＆チェックリスト設計）: 5 層全画面 UI 網羅＆56 行検収表

> **担当ペルソナ**: UX/UI 品質検証アーキテクト（UX/UI Verification Designer）
> **入力 SSOT**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（読取専用）・承認済 [`CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md`](../changes/CHANGE-v2.6-visual-verify-and-defect-remediation-ux-ui.md)（全 56 コンポーネント影響インベントリ・7 UX ジャーニー・8 状態マトリクス・28 実ブラウザシナリオ・7 大機械指標）・確定ロック済 `U-28 Rev.1` / `D-30 Rev.6` / `B-17 Rev.1` / `B-10 Rev.2`

### 9. Automated UX/UI Test Matrix（Phase 5 Red で全件コード化する 5 層テスト仕様）

#### 9.1 層 1：純粋 UI 部品（`U-28`）単体テスト（全 8 状態網羅）

| Layer ID | 対象部品 | 検証する 8 状態区分 ＆ 契約 | 実装先テストファイル |
| :--- | :--- | :--- | :--- |
| **`UXL1-01`** | `U-28` (`StandaloneTopBar`) | ①通常（デスクトップ/モバイル両表記・決定論 9 種 `data-testid`）、②空/最小（`sectionLabel/secondaryAction/primaryAction/onBrandClick = null`）、③長文（長タイトルの `min-w-0 truncate` 適用・`whitespace-nowrap` 維持）、④異常/境界（空白 `brandTitleCompact` フォールバック・空白 `sectionLabel` 非描画・XSS エスケープ）、⑤操作状態（`Aa` ポップオーバー開閉・選択後即閉鎖・Esc/外側クリック閉鎖・連打耐性）、⑥プライバシー（内部管理 ID・PII・ストア/外部 I/O ゼロ）、⑦ライト/ダーク＆3 段階文字サイズ（`DISPLAY_FONT_SIZE_CATALOG` `.map()` 3 選択肢・現在値アクティブ強調・`aria-label` 切替）、⑧モバイル 44px＆キーボード（`min-w-[44px] min-h-[44px]` クラス・`U-17`/`U-18` のみで構成・`WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav`） | `src/components/pure/__tests__/StandaloneTopBar.test.tsx` |

#### 9.2 層 2：全対象親コンテナ実配線・実描画テスト（全 5 対象コンテナ・代表抜粋禁止）

`Phase 0C` の UI 影響全数インベントリで「v2.6 対象」と分類した **全 5 親コンテナ（`App.tsx` + 独立 4 画面）** を 1 件も欠かさず実描画・実クリック配線テストする。

| Layer ID | 対象親コンテナ | 必須配線検証内容（実 DOM 描画＆クリック到達） | 実装先テストファイル |
| :--- | :--- | :--- | :--- |
| **`UXL2-01`** | `src/App.tsx` | 未解錠ルート（`/`・`/help`・`/app`・共有ゲスト遷移）で `darkMode`・`fontSize`・`onToggleDarkMode`・`onChangeFontSize` が全 4 画面へ配線され、クリック操作が `VaultProvider` の `updateGlobalSettings` → `html.dark` / `--app-font-size` / `B-17` へ貫通すること。解錠後組み込み表示では `embeddedInUnifiedShell={true}` が渡ること。 | `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx` |
| **`UXL2-02`** | `src/components/LandingPage.tsx` | ①`embeddedInUnifiedShell={false}`（独立モード）で `U-28`（`testIdPrefix="landing-topbar"`）が描画され、旧重複 `<header>` が存在せず、テーマ切替・`Aa`（14/16/19px）選択・副ナビ（ヘルプ）・主 CTA（はじめる）が親コールバックへ到達すること。②`embeddedInUnifiedShell={true}`（組込モード）で `U-28` が非描画となり二重ヘッダーが 0 件であること。 | `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx` |
| **`UXL2-03`** | `src/components/HelpPage.tsx` | ①`embeddedInUnifiedShell={false}` で `U-28`（`testIdPrefix="help-topbar"`）が描画され、テーマ切替・`Aa`（14/16/19px）選択・トップ戻り・金庫開くが親コールバックへ到達すること。②`embeddedInUnifiedShell={true}` で `U-28` が非描画（二重ヘッダー 0 件）であること。 | `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx` |
| **`UXL2-04`** | `src/components/VaultGateScreen.tsx` | 独立表示で `U-28`（`testIdPrefix="vault-gate-topbar"`）が描画され、テーマ切替・`Aa`（14/16/19px）選択・トップ戻り・ヘルプ導線が親コールバックへ到達し、4 サブタブ（作成/解錠・リカバリ・復元・破棄）が破綻なく切り替えられること。 | `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx` |
| **`UXL2-05`** | `src/components/ShareGuestViewer.tsx` | ①`embeddedInUnifiedShell={false}` で `U-28`（`testIdPrefix="share-guest-topbar"`）が描画され、テーマ切替・`Aa`（14/16/19px）選択・トップ戻りが親コールバックへ到達すること。②`embeddedInUnifiedShell={true}` で `U-28` が非描画（二重ヘッダー 0 件）であること。 | `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx` |

#### 9.3 層 3：UX ジャーニー貫通テスト（全 7 ジャーニー `UXJ-01〜UXJ-07`）

| Layer ID | 対象ジャーニー | 貫通検証フロー | 検証手段 |
| :--- | :---: | :--- | :--- |
| **`UXL3-01`** | `UXJ-01` | 未解錠 `/` でダーク＆大 `19px` 選択 → `/help`・`/app`・共有ゲスト遷移後も維持 → リロード（再マウント）後も維持 → 新規金庫作成で初期設定へ継承。`localStorage` 障害時は安全フォールバックしつつメモリ上切替継続。 | Vitest 統合（`V26-INT-C01〜C03`, `V26-INT-F01`）＋Playwright `standalone-landing-pc-dark` / `standalone-landing-mobile-dark-lg` / `workspace-empty-graph-pc-light` |
| **`UXL3-02`** | `UXJ-02` | 未解錠一時変更 → 既存金庫解錠で暗号化金庫設定が優先適用＆`B-17` へ同期 → ロック後も表示維持・`localStorage` PII 0 バイト。 | Vitest 統合（`V26-INT-C04`, `V26-INT-F02`） |
| **`UXL3-03`** | `UXJ-03` | `375×812` モバイル幅で独立 4 画面を閲覧し、テーマ切替・`19px` 拡大・ナビ操作を実行 → 横溢れ `0px`・全操作 `>= 44×44px`・固定ヘッダー `<= 15%`・重なり `0`。 | Playwright `standalone-*-mobile-*`（全 5 モバイルケース `M-01/M-02/M-03/M-04`） |
| **`UXL3-04`** | `UXJ-04` | 画面（`index.html` / `src/index.css` `@font-face`）・本番 PDF（`B-10` 既定 `/fonts/BIZUDPGothic-Regular.ttf`）・Vitest PDF テストの 3 者書体完全一致＋実ブラウザ HTTP 200 疎通。 | Vitest（`B10-V26-C01〜C04`, `V26-INT-C05`）＋Playwright `standalone-landing-pc-light`（`M-06` `/fonts/BIZUDPGothic-Regular.ttf` HTTP 200） |
| **`UXL3-05`** | `UXJ-05` | 合成デモデータのみで新規金庫作成 → 空 0 件状態 → 合成長文デモ投入済 11 画面 → 開閉オーバーレイ 5 画面を巡回し、7 大機械指標（`M-01〜M-07`）全 Pass。 | Playwright カテゴリ B（11 件）＋カテゴリ C（5 件）＋カテゴリ D（2 件） |
| **`UXL3-06`** | `UXJ-06` | 合成ダミー実名（`架空太郎` / `架空商事株式会社`）＋仮名ルール登録 → ライブ仮名 ON 切替 → 本文・`document.title`・横断検索結果からダミー実名露出 `0` 件。 | Playwright `quality-live-pseudonym-pc-light`（`M-04/M-05`） |
| **`UXL3-07`** | `UXJ-07` | `README.md` に `https://jakenjarvis.github.io/ShokoBan/` 画面イメージギャラリーリンク＋合成データ注記が存在し、生成 HTML が 4 カテゴリ整理・失敗先頭ピン留め・内部 ID 非露出を満たす。 | Vitest（`V26-INT-C05`）＋`visualReportBuilder` 出力仕様テスト＋Phase 10 実 GitHub Pages 確認 |

#### 9.4 層 4：横断 UI ルール機械スキャン仕様（`grep` / AST / 静的監査 — Phase 6 完了時全数消込み）

| Layer ID | 検査対象 | 正確なスキャン対象 ＆ 正規表現 / 検証ルール | 許可例外基準 |
| :--- | :--- | :--- | :--- |
| **`UXL4-01`** | 旧フォント・OS パス根絶 | `grep -rnE "unifont|/usr/share/fonts" src/ index.html public/` → **0 件** | 例外なし（履歴ドキュメント `docs/changes/`・`docs/interfaces/` 記述のみ対象外） |
| **`UXL4-02`** | 画面フォント統一 | `grep -rnE "Noto Sans JP" index.html src/index.css` → **0 件**、かつ双方に `BIZ UDPGothic` が存在すること | 例外なし |
| **`UXL4-03`** | 独立 4 画面重複 `<header>` 撤廃 | `grep -rn "<header" src/components/LandingPage.tsx src/components/HelpPage.tsx src/components/VaultGateScreen.tsx src/components/ShareGuestViewer.tsx` → **0 件**（全 4 画面が `StandaloneTopBar` を使用） | 例外なし |
| **`UXL4-04`** | `[UI/FOUNDATION-ONLY]` ＆生タグ 0 件 | `src/components/pure/StandaloneTopBar.tsx` にて `<button\|<select\|<input\|<textarea` が **0 件**、かつ `scripts/check-architecture.mjs` の `UI_FOUNDATION_STAGE1_ALLOWLIST` へ新規エントリ追加 **0 件** | 例外なし（`npm run lint` アーキテクチャガードで自動検証） |
| **`UXL4-05`** | ゼロピル・生色・生 Z-index 禁止 | `src/components/pure/StandaloneTopBar.tsx` にて `rounded-full\|border-l-4\|#[0-9a-fA-F]{3,8}\|rgba\(` および生 `z-\[?([1-9][0-9]*)\]?` が **0 件** | 例外なし |
| **`UXL4-06`** | 内部管理 ID 非露出（`REQ-117`） | `src/components/pure/StandaloneTopBar.tsx` および `e2e/` の公開ギャラリー利用者向け表示文字列（タイトル・カテゴリ見出し・説明文）に `REQ-\d+\|U-\d+\|D-\d+\|B-\d+\|Phase\s+\d+` が **0 件** | 技術メタデータ JSON キーおよびコードコメントのみ除外 |
| **`UXL4-07`** | 禁止ブラウザ API / 生 HTML 注入 0 件 | `grep -rnE "window\.(alert\|confirm\|prompt\|open)\|dangerouslySetInnerHTML" src/components/pure/StandaloneTopBar.tsx src/adapters/storage/browserDisplayPreferenceStore.ts` → **0 件** | 例外なし |
| **`UXL4-08`** | 画像未コミット ＆ Workbox 8MB 上限 | ①`git ls-files visual-site/` → **0 件**、②`public/fonts/BIZUDPGothic-Regular.ttf` 存在＆サイズ `< 8,388,608` バイト、③`public/fonts/unifont_jp.ttf` 非存在 | 例外なし |

#### 9.5 層 5：Playwright 実ブラウザ視覚＆DOM 実測検証仕様（`e2e/`・100% 合成データ限定・全 28 シナリオ）

> **公開プライバシー絶対規約**: 以下の全 28 シナリオはスクリプト内定義の **100% 合成デモデータのみ** を投入する（実データ・実名・連絡先・API キー・秘密鍵 0 件）。`visual-site/` 配下は `.gitignore` 維持・Git コミット禁止。

##### (a) 合成デモデータ定義（`e2e/helpers/syntheticDemoSeed.ts`）
- **マスターパスフレーズ（テスト専用）**: `'Synthetic-Demo-Vault-2026!#99'`（非実在固定文字列）
- **事案タイトル**: `'架空・賃貸敷金返還整理サンプル事案（合成デモ）'`
- **仮名化対象ダミー実名（2 件）**:
  - `'架空太郎'` → 仮名 `'当事者A'`
  - `'架空商事株式会社'` → 仮名 `'相手方管理会社B'`
- **60 文字超無空白長文タイトル**: `'原状回復費用の負担区分に関する退去立会い時の合意確認および敷金返還請求書面の送付経緯についての詳細記録テスト項目'`
- **投入エンティティ**: 出来事（暦日あり＋相対時期あり）、前提/背景、自方/相手方主張、期限、人物・組織（上記ダミー実名含む）、合意/契約、入出金取引（整数円）、仮名辞書ルール 2 件。

##### (b) 全ケース共通 7 大機械品質アサーション（`e2e/helpers/qualityMetrics.ts`）

| 指標 ID | 名称 | 厳密合否条件（違反時は該当要素・実測値を `manifest.json` へ記録し FAIL） |
| :---: | :--- | :--- |
| **`M-01`** | 横はみ出し・要素見切れ・重なり | ①`doc.scrollWidth - doc.clientWidth <= 1`、②横スクロール許可コンテナ外にある可視の主要要素（見出し・カード・ボタン・リンク・フォーム部品）の `rect.right <= viewport.width + 1`（違反サンプル上位 10 件記録）、③同一ヘッダー/ツールバー内の可視インタラクティブ要素同士の矩形交差（幅 `> 2px` かつ高さ `> 2px`）が `0` 件 |
| **`M-02`** | モバイル操作性（`375×812` のみ） | ①可視の操作可能ボタン・主要リンクの `min(rect.width, rect.height) >= 44`（小数点丸め誤差 `>= 43.5` 許容・違反サンプル記録）、②画面端固定/スティッキー要素（`position: fixed | sticky`、モーダル/ドロワー展開本体を除く）の合計高さ `<= viewport.height * 0.15`（`121.8px` 以内） |
| **`M-03`** | 外観テーマ ＆ `19px` 最大文字サイズ | ①`theme === 'dark'` 時は `document.documentElement.classList.contains('dark') === true`、`light` 時は `false`、②`fontSize === 'lg'` 時は `parseFloat(getComputedStyle(document.documentElement).fontSize) === 19` かつ `M-01` 違反 `0` 件 |
| **`M-04`** | 実クリック状態遷移 | 各シナリオ定義の実クリック操作（テーマ切替・`Aa` 文字サイズ選択・画面/タブ遷移・モーダル/ドロワー開閉・仮名 ON 切替）後に期待 DOM 変化・リロード維持（代表ケース）を確認 |
| **`M-05`** | ライブ仮名 0 漏洩ガード | `quality-live-pseudonym-pc-light` で、ライブ仮名 ON 後に `document.body.innerText`・`document.title`・横断検索結果から `'架空太郎'` および `'架空商事株式会社'` の出現総数が **`0` 件**（1 件でも出たら箇所抜粋を記録し FAIL） |
| **`M-06`** | アセット・通信・例外・PWA/フォント健全性 | ①`console.error === 0`、②`pageerror === 0`、③同一オリジン（`127.0.0.1:4173`）HTTP `>= 400` が `0` 件、④可視 `<img>` の `complete && naturalWidth > 0`（破損 `0` 件）、⑤代表ケース（`standalone-landing-pc-light`）で `/fonts/BIZUDPGothic-Regular.ttf` および PWA manifest の HTTP `200` 応答を確認 |
| **`M-07`** | アクセシビリティ自動監査（`@axe-core/playwright`） | `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()` で **`impact === 'critical'` および `impact === 'serious'` の違反 `0` 件**（`moderate`/`minor` は件数・ルール ID を `manifest.json` へ記録） |

##### (c) 全 28 実ブラウザ検証シナリオ（`UXL5-01〜UXL5-28` — Phase 0C と 1 対 1 一致）

| Layer ID | Case ID | カテゴリ | 画面 / 操作 | Viewport | Theme / Font | 適用指標 |
| :--- | :--- | :---: | :--- | :---: | :---: | :--- |
| **`UXL5-01`** | `standalone-landing-pc-light` | A: `standalone` | `/`（初期描画・フォント＆PWA 疎通） | `1280×800` | Light / 16px | `M-01, 03, 06, 07` |
| **`UXL5-02`** | `standalone-landing-pc-dark` | A: `standalone` | `/`（実クリックダーク切替＆リロード維持） | `1280×800` | Dark / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-03`** | `standalone-landing-mobile-light` | A: `standalone` | `/`（モバイル横溢れ `0px`・44px・15%） | `375×812` | Light / 16px | `M-01, 02, 03, 06, 07` |
| **`UXL5-04`** | `standalone-landing-mobile-dark-lg` | A: `standalone` | `/`（実クリックダーク＋`Aa` 19px 最厳条件） | `375×812` | Dark / **19px** | `M-01, 02, 03, 04, 06, 07` |
| **`UXL5-05`** | `standalone-help-pc-light` | A: `standalone` | `/help`（セクション切替クリック遷移） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-06`** | `standalone-help-mobile-dark` | A: `standalone` | `/help`（未解錠ダーク実クリック＆44px） | `375×812` | Dark / 16px | `M-01, 02, 03, 04, 06, 07` |
| **`UXL5-07`** | `standalone-gate-create-pc-light` | A: `standalone` | `/app`（作成/リカバリ/復元タブ切替） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-08`** | `standalone-gate-create-mobile-dark` | A: `standalone` | `/app`（未解錠ダーク切替＆タブ操作） | `375×812` | Dark / 16px | `M-01, 02, 03, 04, 06, 07` |
| **`UXL5-09`** | `standalone-guest-share-pc-light` | A: `standalone` | 共有ゲスト（トップ導線遷移） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-10`** | `standalone-guest-share-mobile-dark` | A: `standalone` | 共有ゲスト（独立 `U-28` ダーク＆19px/44px） | `375×812` | Dark / 16px | `M-01, 02, 03, 04, 06, 07` |
| **`UXL5-11`** | `workspace-empty-graph-pc-light` | B: `workspace` | `graph`（新規金庫直後・空 0 件状態） | `1280×800` | Light / 16px | `M-01, 03, 06, 07` |
| **`UXL5-12`** | `workspace-demo-graph-pc-light` | B: `workspace` | `graph`（合成デモ長文ノード配置済） | `1280×800` | Light / 16px | `M-01, 03, 06, 07` |
| **`UXL5-13`** | `workspace-demo-graph-pc-dark-lg` | B: `workspace` | `graph`（合成デモ・ダーク・19px） | `1280×800` | Dark / **19px** | `M-01, 03, 06, 07` |
| **`UXL5-14`** | `workspace-demo-timeline-pc-light` | B: `workspace` | `timeline`（`U-07` 長文クリップ＆切替） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-15`** | `workspace-demo-evidence-pc-light` | B: `workspace` | `evidence`（サブタブ切替） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-16`** | `workspace-demo-payments-pc-light` | B: `workspace` | `payments`（整数円台帳・サブタブ切替） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-17`** | `workspace-demo-law-ai-pc-light` | B: `workspace` | `law-ai`（チェックリスト/法令/BYO-AI タブ） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-18`** | `workspace-demo-output-pc-light` | B: `workspace` | `output`（立場切替・内容証明/提出タブ） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-19`** | `workspace-demo-cross-pseudonyms-pc-light` | B: `workspace` | `cross-pseudonyms`（仮名辞書 2 ペイン） | `1280×800` | Light / 16px | `M-01, 03, 06, 07` |
| **`UXL5-20`** | `workspace-demo-settings-pc-light` | B: `workspace` | `workspace-settings` / `workspace-trash` | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-21`** | `workspace-demo-global-vault-pc-dark` | B: `workspace` | `global-vault`（共通設定ダーク） | `1280×800` | Dark / 16px | `M-01, 03, 06, 07` |
| **`UXL5-22`** | `overlay-ai-consultant-pc-light` | C: `overlay` | 右ドック `AiConsultantPanel` 開閉 | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-23`** | `overlay-global-search-pc-light` | C: `overlay` | 横断検索モーダル（`Ctrl/Cmd+K`・Esc 閉） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-24`** | `overlay-modeless-editor-pc-light` | C: `overlay` | モーダレス編集窓（`ModelessWindowHost`） | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-25`** | `overlay-header-dropdown-pc-light` | C: `overlay` | ヘッダー説明付きメニュー展開＆Esc 閉 | `1280×800` | Light / 16px | `M-01, 03, 04, 06, 07` |
| **`UXL5-26`** | `overlay-mobile-drawer-light` | C: `overlay` | モバイル関係マップ＋サイドドロワー展開 | `375×812` | Light / 16px | `M-01, 02, 03, 04, 06, 07` |
| **`UXL5-27`** | `quality-live-pseudonym-pc-light` | D: `quality` | ライブ仮名 ON（ダミー実名露出 0 件） | `1280×800` | Light / 16px | `M-01, 03, 04, 05, 06, 07` |
| **`UXL5-28`** | `quality-mobile-workspace-dark-lg` | D: `quality` | モバイル・ワークスペース（ダーク・19px 最厳） | `375×812` | Dark / **19px** | `M-01, 02, 03, 06, 07` |

##### (d) 公開 GitHub Pages ギャラリー ＆ `manifest.json`（`schemaVersion: 2`）仕様（`e2e/helpers/visualReportBuilder.ts`）
- `latest/manifest.json`: `schemaVersion: 2`、`commitSha`、`generatedAt`、`summary: { total, passed, failed, allPassed, byCategory }`、`cases[]`（各要素に `id`, `title`, `category`, `route`, `viewport`, `theme`, `fontSize`, `image`, `status`, `errors[]`, `metrics: { horizontalOverflowPx, clippedElementCount, clippedElementSamples, overlappingButtonPairs, undersizedButtonCount, undersizedButtonSamples, fixedHeaderRatioPct, documentHasDarkClass, rootFontSizePx, brokenImageCount, httpErrorCount, consoleErrors, pageErrors, pseudonymLeakCount, pseudonymLeakSamples, axeCriticalCount, axeSeriousCount, axeModerateCount, axeViolationSamples }`）。
- `visual-site/index.html`:
  - ゼロピル規律・中立 60-30-10 配色・内部管理 ID（`REQ-*`/`U-*`/`Phase *`）非露出・**合成デモデータ限定自動撮影注記**をヘッダーおよびフッターへ明記。
  - `failed > 0` 時は最上部「要確認（検出された不具合）」帯へ失敗ケースをピン留め表示し、違反セレクタ・実測値・エラー理由を一覧化。
  - カテゴリジャンプナビ（未解錠画面／ワークスペース／開閉 UI／品質・プライバシー保護状態）＋ 4 セクションカード一覧（`loading="lazy"`・クリック拡大 PNG）。

---

### 10. UX/UI Acceptance Checklist（Phase 7 攻撃＆Phase 10 検収公式採点表 — 全 56 行 1 対 1 対応）

#### 10.1 全 56 コンポーネント 1 対 1 消込みチェックリスト（Phase 0C インベントリ全数一致）

> **Phase 10 検収鉄則**: 全 56 行を 1 行ずつ消込み確認すること（要約合否禁止・実 PNG 目視未確認での Pass 宣言禁止）。

| # | コンポーネント / ID | Phase 0C 判定 | 期待 UI / 変更概要（対象外時は理由） | 自動テスト ID | `grep` / コード監査 | 実ブラウザ撮影・DOM 実測 / AI 目視（Phase 10 記入） |
| :-: | :--- | :---: | :--- | :--- | :--- | :--- |
| **新1** | `U-28` `src/components/pure/StandaloneTopBar.tsx` | **v2.6 新規** | 独立 4 画面共通トップバー。`U-17`/`U-18`＋`D-30` カタログのみ、13 必須 Props、9 種 `data-testid`、`375px` 横溢れ 0・44px・`<=15%` | `U28-C01〜05`, `U28-F01〜04`, `UXL1-01` | `UXL4-04〜07` | `[ ]` `standalone-*` 全 10 枚 PNG 目視・M-01/02/03/07 Pass |
| 0 | `src/App.tsx` | **v2.6 対象** | `handleChangeFontSize` 追加・独立 4 画面へ全 4 表示 Props 配線・組込 `ShareGuestViewer` へ `embeddedInUnifiedShell={true}` | `UXL2-01`, `UXL3-01` | `UXL4-03` | `[ ]` 未解錠 4 画面のテーマ/文字サイズ遷移確認 |
| 1 | `src/components/AppShell.tsx` | **検証対象** | 解錠後統合シェル・設定ポップオーバーの `B-17` 同期・モバイルドロワー・検索モーダル・ヘッダーメニュー検証（実測違反時是正） | `V26-INT-C04`, `UXL5-11〜28` | `npm run lint` | `[ ]` `workspace-*` / `overlay-*` / `quality-*` PNG 目視・M-01〜07 Pass |
| 2 | `src/components/NodeGraphView.tsx` | **検証対象** | 関係マップ（空 0 件・合成長文・19px ダーク・モバイル・ライブ仮名）実ブラウザ検証 | `UXL5-11, 12, 13, 24, 26, 27, 28` | `npm run lint` | `[ ]` `workspace-empty/demo-graph-*`・`quality-*` PNG 目視 |
| 3 | `src/components/EvidenceWorkspaceView.tsx` | **検証対象** | 証跡・文書・連絡タブ実ブラウザ検証 | `UXL5-15` | `npm run lint` | `[ ]` `workspace-demo-evidence-pc-light` PNG 目視 |
| 4 | `src/components/TimelinePersonOrgView.tsx` | **検証対象** | サイドバー時系列・人物・組織ビュー実ブラウザ検証 | `UXL5-14` | `npm run lint` | `[ ]` `workspace-demo-timeline-pc-light` PNG 目視 |
| 5 | `src/components/PaymentsLedgerView.tsx` | **検証対象** | 金銭・契約台帳実ブラウザ検証 | `UXL5-16` | `npm run lint` | `[ ]` `workspace-demo-payments-pc-light` PNG 目視 |
| 6 | `src/components/AiAndLawView.tsx` | **検証対象** | 法令・AI 分析ビュー実ブラウザ検証 | `UXL5-17` | `npm run lint` | `[ ]` `workspace-demo-law-ai-pc-light` PNG 目視 |
| 7 | `src/components/OutputAndShareView.tsx` | **検証対象** | 出力・共有ビュー実ブラウザ検証＋`B-10` 経由 `BIZ UDPGothic` 自動適用 | `B10-V26-C02`, `UXL5-18` | `UXL4-01` | `[ ]` `workspace-demo-output-pc-light` PNG 目視 |
| 8 | `src/components/CrossScopeManagementHub.tsx` | **検証対象** | 横断管理ハブ（仮名辞書）実ブラウザ検証 | `UXL5-19, 27` | `npm run lint` | `[ ]` `workspace-demo-cross-pseudonyms-pc-light` PNG 目視 |
| 9 | `src/components/LibrarySettingsGuideView.tsx` | **検証対象** | 事案設定・ゴミ箱・共通金庫設定実ブラウザ検証 | `UXL5-20, 21` | `npm run lint` | `[ ]` `workspace-demo-settings/global-vault-*` PNG 目視 |
| 10 | `src/components/AiConsultantPanel.tsx` | **検証対象** | 右ドック AI 相談開閉オーバーレイ検証 | `UXL5-22` | `npm run lint` | `[ ]` `overlay-ai-consultant-pc-light` PNG 目視 |
| 11 | `src/components/AiConsultantLogViewer.tsx` | 対象外 | 除外：`global-ai` 内サブ履歴ビュー（構造変更なし） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 12 | `src/components/LandingPage.tsx` | **v2.6 対象** | 独立 `<header>` を `U-28` へ置換・`fontSize`/`onChangeFontSize` 必須 Props 化・`375×812` 横溢れ 0px・組込時非重複 | `UXL2-02`, `UXL5-01〜04` | `UXL4-03` | `[ ]` `standalone-landing-*` 4 枚 PNG 目視・M-01〜07 Pass |
| 13 | `src/components/VaultGateScreen.tsx` | **v2.6 対象** | 独立 `<header>` を `U-28` へ置換・4 表示 Props 必須化・4 タブ `375×812` 0 溢れ/44px | `UXL2-04`, `UXL5-07, 08` | `UXL4-03` | `[ ]` `standalone-gate-create-*` 2 枚 PNG 目視・M-01〜07 Pass |
| 14 | `src/components/ShareGuestViewer.tsx` | **v2.6 対象** | `embeddedInUnifiedShell`＋4 表示 Props 必須化・独立時 `U-28` 描画・組込時非重複 | `UXL2-05`, `UXL5-09, 10` | `UXL4-03` | `[ ]` `standalone-guest-share-*` 2 枚 PNG 目視・M-01〜07 Pass |
| 15 | `src/components/BuiltInUserGuide.tsx` | 対象外 | 除外：`HelpPage` 内蔵（CSS 継承確認のみ） | 既存テスト維持 | 非改変確認 | `[ ]` `standalone-help-*` 内表示目視 |
| 16 | `src/components/HelpPage.tsx` | **v2.6 対象** | 4 表示 Props 必須化・独立 `<header>` を `U-28` へ置換・組込時非重複・モバイル折り返し耐性 | `UXL2-03`, `UXL5-05, 06` | `UXL4-03` | `[ ]` `standalone-help-*` 2 枚 PNG 目視・M-01〜07 Pass |
| 17 | `src/components/TrashPermanentDeleteModal.tsx` | 対象外 | 除外：完全削除確認モーダル（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 18 | `src/components/WorkspaceDeepCopyModal.tsx` | 対象外 | 除外：事案複製モーダル（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 19 | `src/components/BacklinkInspectorPanel.tsx` | 対象外 | 除外：v2.5 基礎部品化済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 20 | `src/components/PwaInstallControl.tsx` | 対象外 | 除外：PWA 導入部品（変更範囲外・画面検証で確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 21 | `src/components/WorkspaceSkeleton.tsx` | 対象外 | 除外：起動中スケルトン（`html.dark` 同期自動継承） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 22 | `src/components/modeless/ModelessWindowForms.tsx` | **検証対象** | モーダレス編集窓の実ブラウザ開閉・表示検証 | `UXL5-24` | `npm run lint` | `[ ]` `overlay-modeless-editor-pc-light` PNG 目視 |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | 対象外 | 除外：窓状態コンテキスト（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 24 | `src/components/modeless/ModelessWindowFrame.tsx` | 対象外 | 除外：v2.5 確定済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 25 | `src/components/modeless/ModelessWindowHost.tsx` | 対象外 | 除外：v2.5 確定済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 26 | `U-01` `CreateWorkspaceModal.tsx` | 対象外 | 除外：v2.5 基礎部品化済（新規作成フロー通過確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 27 | `U-02` `EntityFullEditorForm.tsx` | 対象外 | 除外：v2.5 完了済（`overlay-modeless-editor` で確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 28 | `U-03` `GraphEdgeEditorForm.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 29 | `U-04` `CanvasNodeCardAndOnNodeMenu.tsx` | 対象外 | 除外：v2.5 完了済（合成長文ノードで実測検証） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 30 | `U-05` `MultiEdgeSvgLayer.tsx` | 対象外 | 除外：v2.5 完了済（SVG フォント自動継承） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 31 | `U-06` `CanvasDualFilterBar.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 32 | `U-07` `TimelinePerspectiveView.tsx` | 対象外 | 除外：v2.5 完了済（`workspace-demo-timeline` で確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 33 | `U-08` `ActorRelationPerspectiveView.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 34 | `U-09` `ClaimsMatrixPerspectiveView.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 35 | `U-10` `EgovCachedLawsPanel.tsx` | 対象外 | 除外：e-Gov キャッシュ専用（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 36 | `U-11` `UnifiedModelessWindowFrame.tsx` | 対象外 | 除外：v2.5 完了済（モーダレス撮影で確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 37 | `U-12` `AiProposalBatchQueueView.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 38 | `U-13` `AiComposerSettingsBar.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 39 | `U-14` `UnifiedInteractiveCanvasViewport.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 40 | `U-15` `HumanFirstEntityTitle.tsx` | 対象外 | 除外：v2.5 完了済（長文省略を実測確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 41 | `U-16` `UnifiedTemporalExpressionPicker.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 42 | `U-17` `primitives/UiButton.tsx` | 対象外（利用） | 除外：既存契約で `U-28` を完全充足 | 既存テスト維持 | 非改変確認 | —（`U-28` 経由検証） |
| 43 | `U-18` `primitives/UiDropdownMenu.tsx` | 対象外（利用） | 除外：既存 `UiPopoverPanel` で `U-28` を完全充足 | 既存テスト維持 | 非改変確認 | —（`U-28` 経由検証） |
| 44 | `U-19` `primitives/UiSegmentedTabs.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 45 | `U-20` `primitives/UiCommandBar.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 46 | `U-21` `primitives/UiFormControls.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 47 | `U-22` `primitives/UiOverlayContainers.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 48 | `U-23` `primitives/UiGlobalMessageDock.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 49 | `U-24` `primitives/UiSheetTabBar.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 50 | `U-25` `primitives/UiFeedbackPrimitives.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 51 | `U-26` `primitives/UiSurfaceCard.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 52 | `U-27` `primitives/UiBadgeAndSvgText.tsx` | 対象外 | 除外：v2.5 完了済（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 53 | `src/components/ui/SafeMarkdownContent.tsx` | 対象外 | 除外：安全 Markdown 描画専用（変更範囲外） | 既存テスト維持 | 非改変確認 | —（対象外確認） |
| 54 | `src/components/ui/MaskedSecretInput.tsx` | 対象外 | 除外：秘密入力専用（`VaultGateScreen` 撮影で確認） | 既存テスト維持 | 非改変確認 | —（対象外確認） |

#### 10.2 横断 UX/UI 品質チェック項目（`UXQ-01〜UXQ-10` — Phase 10 必須判定）

- [ ] **`UXQ-01`（未解錠テーマ/文字サイズ完全対称性）**: 独立 4 画面すべてで未解錠ライト/ダーク＆`14/16/19px` が即反映・リロード維持・新規作成継承・既存解錠優先整合すること
- [ ] **`UXQ-02`（モバイル `375×812` 横溢れ 0px ＆ 44px ＆ 15%）**: 独立 4 画面および対象モバイルワークスペースで `M-01`（横溢れ `<= 1px`・重なり `0`）と `M-02`（`>= 44×44px`・固定高 `<= 15%`）が全 Pass すること
- [ ] **`UXQ-03`（3 者 `BIZ UDPGothic` 書体統一）**: 画面・本番オフライン PDF・Vitest PDF テストがすべて `BIZ UDPGothic` を参照し、OS 固有パスと旧 `unifont_jp.ttf` が 0 件であること
- [ ] **`UXQ-04`（ゼロ PII ローカル保存）**: `localStorage[DISPLAY_PREFERENCE_STORAGE_KEY]` が非機密 2 キー（`darkMode`, `fontSize`）のみであり、PII/鍵/事案名が 0 バイトであること
- [ ] **`UXQ-05`（ライブ仮名 0 漏洩）**: 実ブラウザでライブ仮名 ON 中にダミー実名（`架空太郎` / `架空商事株式会社`）が本文・`document.title`・横断検索結果のすべてで `0` 件であること
- [ ] **`UXQ-06`（アクセシビリティ `@axe-core/playwright`）**: 全 28 シナリオで `critical` / `serious` 違反が `0` 件であること
- [ ] **`UXQ-07`（基礎部品規律 ＆ ゼロピル ＆ 禁止 API ゼロ）**: `U-28` が生タグ 0・`UI_FOUNDATION_STAGE1_ALLOWLIST` 追加 0・`rounded-full` 0・禁止ブラウザ API 0・内部管理 ID 露出 0 であること
- [ ] **`UXQ-08`（公開ギャラリー品質 ＆ プライバシー）**: `https://jakenjarvis.github.io/ShokoBan/` が 100% 合成データ限定・4 カテゴリ整理・失敗時先頭ピン留め・内部 ID 非露出・PNG 未コミットであること
- [ ] **`UXQ-09`（AI 実 PNG 目視確認）**: Phase 10 で AI が GitHub Pages の最新コミット実 PNG を直接取得・目視し、見切れ・重なり・配色断絶・文字化け・崩れが 0 件であることを確認したこと
- [ ] **`UXQ-10`（README ギャラリー導線 ＆ 既存 188 要件非回帰）**: `README.md` に公式ギャラリーリンク＆合成データ注記があり、ローカル 4 ゲート＆GitHub Actions `ShokoBan CI`＋`Visual Verify` がオールグリーンであること

---

### 10.3 Phase 5〜6 実装・テスト対象ファイル一覧（規模見積り）

- **新規・更新テストファイル（Phase 5 Red — 計 9 ファイル）**:
  1. `src/domain/config/__tests__/vaultConfigPolicy.test.ts`（拡張：`D30-V26-C01〜07`, `D30-V26-F01〜06`）
  2. `src/adapters/storage/__tests__/browserDisplayPreferenceStore.test.ts`（新規：`B17-C01〜05`, `B17-F01〜06`）
  3. `src/adapters/export/__tests__/courtPdfExportAdapter.test.ts`（改修：`BUG-03` OS パス廃止＋`B10-V26-C01〜04`, `B10-V26-F01〜04`）
  4. `src/components/pure/__tests__/StandaloneTopBar.test.tsx`（新規：`U28-C01〜05`, `U28-F01〜04`, `UXL1-01`）
  5. `src/components/__tests__/v26PreUnlockAndStandaloneWiring.test.tsx`（新規：`V26-INT-C01〜05`, `V26-INT-F01〜03`, `UXL2-01〜05`, `UXL3-01〜02`, `UXL4-01〜08`）
  6. `e2e/helpers/syntheticDemoSeed.ts`（新規：100% 合成デモデータ生成ヘルパー）
  7. `e2e/helpers/qualityMetrics.ts`（新規：`M-01〜M-07`＋`@axe-core/playwright` 計測モジュール）
  8. `e2e/helpers/visualReportBuilder.ts`（新規：`schemaVersion: 2` `manifest.json`＋4 カテゴリ公開ギャラリー HTML 生成＋Vitest 単体テストまたは検証）
  9. `e2e/visual-smoke.e2e.ts`（全面拡充・必要に応じてカテゴリ別 `e2e/visual-*.e2e.ts` へ整理：全 28 シナリオ `UXL5-01〜28`）
- **新規・更新プロダクションコード ＆ 資産（Phase 6 Green — 約 15 ファイル・推定合計約 1,200〜1,600 行）**:
  - `src/domain/config/vaultConfigPolicy.ts`（`D-30 Rev.6`）
  - `src/adapters/storage/browserDisplayPreferenceStore.ts`（新規 `B-17 Rev.1`）
  - `src/adapters/export/courtPdfExportAdapter.ts`（`B-10 Rev.2`）
  - `src/components/pure/StandaloneTopBar.tsx`（新規 `U-28 Rev.1`）
  - `src/store/vaultStore.tsx` / `src/store/slices/useSyncSlice.ts` / `src/store/slices/useSessionSlice.ts`（未解錠表示設定即時反映・`B-17` 同期・新規作成継承・解錠優先整合）
  - `src/App.tsx` / `src/components/LandingPage.tsx` / `src/components/HelpPage.tsx` / `src/components/VaultGateScreen.tsx` / `src/components/ShareGuestViewer.tsx`（`U-28` 統一置換・必須 Props 配線）
  - `index.html` / `src/index.css` / `public/fonts/BIZUDPGothic-Regular.ttf`（新規追加）/ `public/fonts/unifont_jp.ttf`（削除）
  - `package.json`（ユーザー事前承認済 `@axe-core/playwright` devDependency 追加）
  - `README.md`（公開画面イメージギャラリーリンク＋合成デモデータ注記）

---

## Stage D（Phase 7: White-Box Falsification）: 実装精読＆全親コンテナ UI 配線敵対破壊テスト（`WB-V26-01〜WB-V26-11`）

> **原則**: Read White-Box, Assert Black-Box（実装コード・親コンテナ配線・E2E セレクタを精読し、外部契約および公開出力のみで検証）。

| Case ID | 対象ファイル | 攻撃観点（実装死角・競合・モバイル実測不整合） | 初回攻撃結果 | 対処（Phase 6 正規差戻） |
| :--- | :--- | :--- | :---: | :--- |
| **`WB-V26-01`** | `vaultConfigPolicy.test.ts` | `Object.create(null)` 正常受理、非列挙 `__proto__` 固有プロパティ拒否、ボックス化プリミティブ（`Object(true)` / `Object('md')`）拒否、UTF-8 BOM 付 JSON 拒否 | PASS | 防御確認済 |
| **`WB-V26-02`** | `vaultConfigPolicy.test.ts` | `Object.freeze` 入力受理および返却値ミューテーションからの `DEFAULT_LOCAL_DISPLAY_PREFERENCES` 隔離 | PASS | 防御確認済 |
| **`WB-V26-03`** | `browserDisplayPreferenceStore.test.ts` | `storageKey` 前後空白の一貫トリム（`save/load/clear`）および `{ storage: undefined }` 無例外保証 | PASS | 防御確認済 |
| **`WB-V26-04`** | `browserDisplayPreferenceStore.test.ts` | 旧ブラウザ互換 Quota 例外（`code: 22` / `code: 1014` / `NS_ERROR_DOM_QUOTA_REACHED`）→ `QUOTA_EXCEEDED` 正規化、および不正入力時の `setItem` 前 `INVALID_INPUT` 拒否順序 | PASS | 防御確認済 |
| **`WB-V26-05`** | `courtPdfExportAdapter.test.ts` | URL パーサ混乱ペイロード（バックスラッシュ・CRLF・NUL バイト・前空白 `//`・`javascript:`）での `fetch` 0 回抑止と `null` キャッシュ | PASS | 防御確認済 |
| **`WB-V26-06`** | `courtPdfExportAdapter.test.ts` | `generateChartPdf` でも空/破損フォントバイト時にサイレント Helvetica 落下せず `EXTERNAL_IO_ERROR` を返すこと | PASS | 防御確認済 |
| **`WB-V26-07`** | `StandaloneTopBar.test.tsx` | `secondaryAction` / `primaryAction` 短縮 2 文字ラベル（`開始`/`戻る`）＋小文字サイズ `14px` での `min-w-[44px]` 欠落による `44px` 未満化攻撃 | **RED（実欠陥検出）** | **Phase 6 差戻**: `StandaloneTopBar.tsx` 両ボタンへ `min-w-[44px]` 追加 |
| **`WB-V26-08`** | `v26PreUnlockAndStandaloneWiring.test.tsx` | `displayPreferenceLifecycle` 非表示パッチ時の不要書込ゼロ・不正 `fontSize` パッチ保持・破損復号値安全正規化 | PASS | 防御確認済 |
| **`WB-V26-09`** | `v26PreUnlockAndStandaloneWiring.test.tsx` | `useSessionSlice.createNewVault` で `setGlobalData(initGlobal)` 時に `bridge.globalDataRef.current = initGlobal` 同期更新が抜けており、直後設定更新で古い Ref を読む競合 | **RED（実欠陥検出）** | **Phase 6 差戻**: `useSessionSlice.ts` に `bridge.globalDataRef.current = initGlobal;` 追加 |
| **`WB-V26-10`** | `v26PreUnlockAndStandaloneWiring.test.tsx` | `LandingPage.tsx:473`（「暗号・原本保全の技術仕様を読む」ボタン）の `min-h-[36px]` 残存による `375×812` モバイル `M-02`（`>= 44px`）違反検出 | **RED（実欠陥検出）** | **Phase 6 差戻**: `LandingPage.tsx:473` を `min-h-[44px]` へ是正 |
| **`WB-V26-11`** | `v26PreUnlockAndStandaloneWiring.test.tsx` | `AppShell.tsx` `375px` モバイルヘッダーで補助タイマー 2 件（`reauth`/`auto-lock`）が常時露出して横溢れ（`452px > 375px`）し、さらにモバイル折畳み `AI相談`/`設定` ボタンが `min-w-[44px]` 未満（`~38px`）となる実欠陥検出 | **RED（実欠陥検出）** | **Phase 6 差戻**: `reauth`/`auto-lock` を `hidden sm:inline-flex` 化、`AI相談`/`設定` へ `min-w-[44px]` 追加 |

- **E2E セレクタ実 DOM 突合監査（同時是正済）**:
  - `e2e/visual-smoke.e2e.ts`: `HelpPage.tsx` の `role="tab"` に対し `getByRole('button', ...)` となっていた不一致を `getByRole('tab', { name: '暗号・セキュリティ仕様' })` へ是正。
  - `e2e/helpers/syntheticDemoSeed.ts`: 新規金庫作成直後のリカバリーキー確認モーダルで `確認して閉じる` ボタンがチェックボックス未チェック時は `disabled` である実 DOM 仕様に合わせ、チェックボックス確認後に閉じるよう是正し、主張・金銭フォームの `aria-label` セレクタを厳密一致化。

---

### 10.4 Phase 10 検収 NG（`commit 27304fb`）に伴う Phase 4C テスト設計是正（第 2 回差戻）

`commit 27304fb`（`ShokoBan Visual Verify (Pages)` run `52950567211`）の実測 `manifest.json` 精査および実 PNG 目視確認で判明した設計・UI 欠陥を封殺するため、以下の 5 項目を Phase 4C 検証仕様へ追加する。

| 追加テスト ID | 対象層 | 検証内容（期待契約） |
| :--- | :--- | :--- |
| **`E2E-ACC-01`** | 層 5 / `visualReportBuilder` 単体 | `VisualManifestV2` の `summary` に `expectedTotal`（定義全 28 件）・`executed`・`skipped`・`unexecuted`・`unexecutedCaseIds` を必須計上し、`status: 'pass' | 'fail' | 'skipped'` を表現可能にする。`summary.allPassed` は `expectedTotal > 0 && executed === expectedTotal && failed === 0 && skipped === 0 && unexecuted === 0` の全件完走時のみ `true` とする（11/28 のような部分実行で誤って全合格扱い・不在黙殺させない）。 |
| **`E2E-ACC-02`** | 層 5 / `visual-smoke.e2e.ts` | `ensureDemoSeeded()` の失敗時に全 17 テストが毎回 90 秒タイムアウト（計 18 分ハング）して `manifest.json` へ 1 件も書かれず消滅する構造欠陥を廃止する。`ensureDemoSeeded()` は 1 回だけ短タイムアウト・詳細ステップ名付きで試行し、失敗時は `runVisualCaptureCase` の `try/finally` 記録境界内で `status: 'fail'`（エラー原因付き）および後続 `status: 'skipped'` を確実に `manifest.json` へ記録する。 |
| **`A11Y-V26-02`** | 層 2 / 親コンテナ配線 | `AppShell.tsx` 横断検索ボタン（`.max-w-md`）の `ariaLabel` が可視テキスト（`ID・証拠・出来事・金額・人物を横断検索`）を含み、WCAG 2.5.3 `label-content-name-mismatch`（`serious`）が 0 件であること。 |
| **`UI-V26-01`** | 層 2 / 空間非遮蔽 | `AppShell.tsx` にて `UiGlobalMessageDock` 表示時（`effectiveDockMode !== 'hidden' && combinedMessages.length > 0`）にメイン作業領域へ適切な上部余白（`collapsed`: `pt-[52px]` / `expanded` 1 件: `pt-[72px]` / 2 件以上: `pt-[112px]`）を確保し、`NodeGraphView` 上部の `UiCommandBar`（`+ 追加`・フィルター・作業台・ツール）が通知バナーに覆い隠されて操作不能にならないこと（`U-23` の `fixed top-[52px] z=38` 契約は維持）。 |
| **`UI-V26-02` / `LIC-V26-01`** | 層 1・層 4 / 視認性＆ライセンス | ①`StandaloneTopBar.tsx` の `< sm` モバイル狭幅（`375px`×`19px`）でブランド名「証拠番」が「証…」へ 1 文字省略されないよう `shrink-0` ＆モバイル幅配分（余白・ボタン横パディング・アイコンサイズ）を調整しつつ `>= 44×44px`・横溢れ `0px` を維持すること。②`public/fonts/BIZUDPGothic-Regular.ttf` の SIL OFL 1.1 ライセンス全文（`public/fonts/BIZUDPGothic-OFL.txt`）を同梱し、`README.md` へ出典・SIL OFL 1.1 表記を明記すること。 |


