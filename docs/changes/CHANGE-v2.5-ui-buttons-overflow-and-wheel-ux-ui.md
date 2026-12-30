# CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui: Phase 0C UX/UI 設計仕様 ＆ 全 43 コンポーネント＋新基礎 11 部品 影響全数インベントリ

> **位置づけ**: 本書は承認済機能差分仕様 [`CHANGE-v2.5-ui-buttons-overflow-and-wheel.md`](./CHANGE-v2.5-ui-buttons-overflow-and-wheel.md)（`REQ-181〜REQ-188`・案 2 採用・L1 改定許可済）に基づく **Phase 0C（UX/UI 設計仕様正本）** である。
> **ステータス**: `Merged（L0 凍結 — 2026-12-30 Phase 10 全 55 行検収 Pass / Phase 11 docs/UX_UI_SPEC.md v2.2 統合完了）`
> **基準正本（統合完了）**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（`v2.2`）・[`docs/SPECIFICATION.md`](../SPECIFICATION.md)（`v2.5`）
> **作成日**: `2026-12-29`（統合完了日: `2026-12-30`）

---

## 1. 基礎空間アーキテクチャ・視覚設計規約 ＆ 10 大 UX ジャーニー

### 1.1 3 層空間シェル ＆ 厳密 Z-Index 契約（`REQ-182`）

```
[最前面レイヤー z=35..50]
  ├─ 最上部グローバルメニュー (height: 52px, z=40, ポップオーバー z=45)
  ├─ 左サイドメニュー (展開 256px / 収納 56px, top: 52px..bottom: 0, z=35)
  ├─ メッセージ表示エリア UiGlobalMessageDock (top: 52px, left: sidebarWidth..right: 0, z=38)
  │    ・サイドメニューと絶対に被らない（開閉に追従して左端・幅が即時リサイズ）
  │    ・1行〜最大3行 / 展開・折りたたみ(1行サマリ)・非表示の3状態制御
  └─ 最優先確認/ロック/プライバシーカバーモーダル (z=50)

[中間レイヤー z=20..28]  ※サイドメニュー右端〜画面右端・グローバルメニュー下〜画面下端の空間内に収容
  ├─ 上部スリム 1 行コマンドバー UiCommandBar (z=20)
  ├─ 最下部シートタブバー UiSheetTabBar (height: 44px, z=20)
  ├─ 右下ミニズーム/フィット操作群＋「?」ヒントポップオーバー、選択中ミニ操作バー (z=20)
  ├─ キャンバス上モーダレス窓・画面固定/ドック窓・右 AI 相談ドロワー・補助ドロワー (z=25)
  └─ コマンドバー・絞り込み・シート追加・シート操作のポップオーバー/ドロップダウン (z=28)

[最背面レイヤー z=10]  ※外側縦スクロール完全廃止（h-dvh overflow-hidden）
  └─ アクティブシートのフルビューポート・キャンバスステージ (z=10)
       ※通常 Web ページタブ表示中のみ、同一ワークスペース領域内に独立縦スクロール（overscroll-contain）のページコンテナを表示
```

### 1.2 最前面メッセージ表示エリア（`UiGlobalMessageDock` / `U-23`）の詳細視覚・操作仕様

- **配置**: グローバルメニュー（`52px`）直下に配置し、デスクトップでは **左サイドメニュー右端（展開時 `256px` / 収納時 `56px`）から画面右端まで** を占有する（サイドメニューと一切重ならない・開閉に即座に追従リサイズ）。モバイルでは全幅。
- **3 状態切替**:
  1. **`expanded`（展開・1〜3 行表示）**: 最大 3 行相当の高さ（`max-h-[108px] overflow-y-auto overscroll-contain`）でメッセージ一覧（トーン別色枠：error / warn / info / success、仮名マスク済本文、任意の解決アクションボタン、個別閉じるボタン）を表示。ヘッダー/右端に「折りたたみ」「非表示」アイコンボタン（`min-h-[44px]`）。
  2. **`collapsed`（折りたたみ・1 行サマリ）**: 1 行コンパクト帯（最新メッセージ 1 行省略＋`全 N 件` バッジ＋「展開」「非表示」ボタン）に圧縮。
  3. **`hidden`（非表示）**: メッセージエリア自体を DOM 上で高さ `0`（非表示）とし、最上部グローバルメニュー右端の **メッセージインジケータボタン（未読/アクティブ件数バッジ付）** から 1 クリックで再展開可能。重大エラー（同期競合・保存失敗等）の新規発生時は自動的に `collapsed` または `expanded` へ復帰通知できる。
- **個別画面上部バナーの全面廃止**: `AppShell` 旧 Row 2 全幅バナー、`NodeGraphView` の `filterNoticeBanner` / `normalizeBanner` / `legacyActorEdgeCount` 警告帯、`TimelinePerspectiveView` の `日付未確定…` 帯、`UnifiedInteractiveCanvasViewport` の `top-bar` 説明文はすべて撤去し、状態通知は `UiGlobalMessageDock`、操作ヒントは `UiHelpPopover`（`?`）へ一元化する。

### 1.3 最下部シートタブバー（`UiSheetTabBar` / `U-24`）2 系統タブの視覚的差異 ＆ 操作仕様（`REQ-183`・`REQ-184`）

| 比較項目 | 左ゾーン：永続ワークスペースシート（12 種・キャンバス/レンズ） | 右ゾーン：一時専門ページタブ（左サイドメニューの通常 Web ページ） |
| :--- | :--- | :--- |
| **配置・境界** | タブバー左側から並び、末尾に **`＋`（シート追加メニュー）** ボタンを配置 | `＋` ボタンの右側に **明確な縦区切り線 `│`（セパレータ）** を挟んで配置 |
| **視覚スタイル（明確な差別化）** | ・**ソリッド・カード型タブ**（白/スレート濃背景＋実線枠）<br>・**上辺 2px カテゴリ色アクセント帯**（関係＝インディゴ、時系列＝エメラルド、人物組織＝アンバー、争点＝ローズ）<br>・**12 種別の固有アイコン**＋任意名（最大 180px 省略＋ホバー全文）＋選択時に `⋯` 操作トリガー | ・**破線枠・淡色ドキュメント型タブ**（`border-dashed`＋微淡色スレート背景＋斜線またはページ系アイコン）<br>・上辺色帯は持たず、選択時は **下辺 2px スレート下線** で表現<br>・**タブ右端に `×`（完全に閉じる）ボタンを常設** |
| **並び替え** | ドラッグ＆ドロップ（Pointer/HTML5 DnD＋ドロップ位置インジケータ線）およびメニュー（左へ/右へ移動）で自由に並び替え | 右ゾーン内でドラッグ＆ドロップ並び替え可能（永続シートゾーンへは混在させない） |
| **名称変更・複製・閉鎖** | ダブルクリックまたは `⋯` メニューで **任意名変更**・**複製（条件/座標引継）**・**削除（最後 1 枚は削除不可・保護）** | 名称は画面名固定。**`×` ボタンで完全に閉じられる**（閉じるだけで直前のアクティブシートへ復帰・セッション一時保持）。同一画面を左サイドメニューから再選択した場合は重複生成せず既存タブへフォーカス。 |
| **永続化** | `CaseRecord.workspaceSheets` へ暗号化保存（初回デフォルトは `関係マップ` 1 枚・同種複数枚制限なし） | 非永続（セッション一時状態・閉じれば完全破棄） |

### 1.4 関係マップ（`relation-map`）シート別「Notion 型レンズ／テーマ別ボード」操作仕様（案 2 確定）

- 各 `relation-map` シートは独立した以下設定を保持し、`UiCommandBar` 内の **`シート表示範囲`** ポップオーバーから 1 クリック切替できる：
  1. **`all-filtered`（全件・フィルタ連動モード／初回デフォルト）**: 事案内の全ノードをフィルタ条件（種別 11 種・関係線 12 種・検索・人物ノード表示）で絞り込んで表示。座標はシート固有 `nodePositionsById[nodeId]` があれば優先、なければ `GraphNode.x / y` を継承（100% 後方互換）。
  2. **`selected-only`（選択ノードのみ・テーマ別ボードモード）**: このシートへ明示的に追加・選択した `includedNodeIds` のみ表示（検索付きノードピッカーでワンクリック追加/除外・全追加/全解除可）。このシート上でノードをドラッグ移動すると `nodePositionsById[nodeId]` のみ更新され、他シートの配置を一切壊さない一方、ノード内容（タイトル・日時・説明等）を編集すれば全シートへ即座に同期される。
- **モーダレス窓の配置ルール**:
  - `placement: 'canvas'` の窓は **`originSheetId`** を保持し、その `relation-map` シートがアクティブな間のみキャンバス上に描画される。
  - `relation-map` 以外の全 11 種シート、通常 Web ページタブ、およびモーダレス作業台内から開いた窓は **既定で `placement: 'viewport'`（中間レイヤー `z=25`）** として現在表示中の画面上へ即座に描画される。また、画面固定（`viewport`）／ドック（`dock-*`）窓はシート切替時もそのまま残り、別シートを見ながら比較・編集できる。

### 1.5 長文ノードタイトル・SVG テキスト横はみ出しゼロ仕様（`REQ-187`）

- **HTML（`UiSurfaceCard` / `UiListRow` / `U-04` / `U-15`）**:
  - すべてのカード外枠に `overflow-hidden min-w-0` を強制。
  - `HumanFirstEntityTitle`（`U-15`）に `min-w-0 max-w-full [overflow-wrap:anywhere] line-clamp-2`（または `stacked` 時 `line-clamp-3`）＋ `title={displayTitle}` ホバー全文表示を標準装備。
- **SVG（新基礎部品 `UiSvgClippedText` / `U-27`）**:
  - 対象：時系列レーン見出し・ガント期間バー・曖昧範囲帯（タイトル＆範囲ラベル）・イベントカード（タイトル＆日付ラベル）・組織図ノード（名称＆役割ラベル）・組織図囲み枠見出し・相関図／エゴネットワークラベル。
  - すべての SVG テキストに **一意 ID の `<clipPath><rect .../></clipPath>`** ＋ **文字幅推定（全角≒fontSize、半角≒0.58×fontSize）による安全省略（`…`）** ＋ **`<title>` 全文ツールチップ** を適用し、右枠はみ出しおよび `▾` 折りたたみボタン等との衝突を物理的にゼロ化する。

### 1.6 10 大 UX ジャーニー（`UXJ-01` 〜 `UXJ-10`）

| ID | 関連 REQ | エンドツーエンド UX フロー | 異常・空・仮名時の回復導線 |
| :--- | :---: | :--- | :--- |
| **UXJ-01** | `REQ-182` | **3 層空間シェル ＆ サイドバー追従メッセージエリア**: サイドメニューを開閉（256px ⇄ 56px）→ グローバルメニュー直下の `UiGlobalMessageDock` がサイドバーに一切被らず横幅自動追従 → 1〜3 行メッセージを確認後「折りたたみ（1 行）」→「非表示」→ グローバルメニュー右端メッセージボタンから再表示。 | ライブ仮名 ON 時は全メッセージ本文を `maskText` 通過。エラー発生時は自動で折りたたみ以上へ復帰表示し見落としを防止。 |
| **UXJ-02** | `REQ-183` | **初回 1 枚から Excel/draw.io 風シート追加・同種複数作成**: 初回は `関係マップ` 1 枚で広々と開始 → 最下部 `UiSheetTabBar` の `＋` メニューから `スイムレーン・ガント`、`関係マップ`（2 枚目）、`中心人物ネットワーク` を追加 → ダブルクリックで「未払賃金マップ」「2025年春・精査年表」へ任意改名 → ドラッグ＆ドロップで並び替え → 再読込後も暗号化 Vault から完全復元。 | 空白のみのシート名は拒否し元名維持＋インラインエラー。最後 1 枚の永続シートは削除不可として明示保護。 |
| **UXJ-03** | `REQ-183` | **関係マップ 2 枚の独立ボード配置 ＆ SSOT 即時連動（Notion 型）**: 2 枚目の関係マップで表示範囲を「選択ノードのみ」に切替し 5 ノードだけ配置・移動 → 1 枚目（全体マップ）の座標は不変のまま、2 枚目でノードタイトルを編集すると 1 枚目・時系列シート・争点シートすべてが即座に更新される。 | 選択ノード 0 件時は「このシートに表示するノードを選んでください」空状態＋「ノードを選択」「全件表示に戻す」回復 CTA を表示。 |
| **UXJ-04** | `REQ-184` | **左サイドメニュー専門画面の「閉じられる通常 Web ページタブ」運用**: 左サイドメニューから「証跡・文書・チャット」「金銭・損害精算」をクリック → 最下部タブバーの縦区切り線右側に破線・淡色ドキュメント型のページタブとして開く → キャンバスシートへ 1 クリック往復 → 不要になったページタブの `×` をクリックして完全閉鎖し直前のキャンバスシートへ自動復帰。 | 既に開いている専門画面をサイドメニューから再度押しても重複タブを作らず既存タブへフォーカス。 |
| **UXJ-05** | `REQ-185` | **時系列シート・下部リスト編集の即時同一画面表示（誤画面バグ根治）**: `timeline-swimlane` または `timeline-unplaced` または `timeline-deadlines` シートで「編集」「日時を設定（編集）」「出来事を追加」をクリック → 裏側の関係マップに飛ばず、いま見ているシート上の中間レイヤー（`z=25`）へ即座に編集窓が開く。 | `timeline-unplaced` の「設定」で循環・逆転エラー時は `UiGlobalMessageDock` へ日本語エラーを明示通知（サイレント無反応ゼロ）。 |
| **UXJ-06** | `REQ-185` | **時系列 `年/月/日` 目盛り連動 ＆ カード選択ミニ操作バー**: `timeline-swimlane` / `timeline-vertical` で時間粒度 `年 / 月 / 日` を切替 → SVG 時間軸目盛りが即座に更新 → イベントカード／前提チップをシングルクリックすると中間レイヤー下部にミニ選択バー（タイトル・日時・`編集`・`関連図で表示`）が表示され、ダブルクリックで即編集窓が開く。 | 暦日 0 件でも相対順序軸（`relative-order`）を維持し、完全孤立時は `timeline-unplaced` への案内・追加 CTA を提示。 |
| **UXJ-07** | `REQ-186` | **スリム 1 行コマンドバー ＆ ポップオーバーメニュー（「メニューは別の表現に」）**: 全シート上部は 1 行 `UiCommandBar` のみ。`絞り込み (N)` を押すと全 11 ノード種別・全 12 関係線・検索・表示設定が構造化ポップオーバーで展開し、`＋追加` や `パネル・作業台` もドロップダウンから選択。ズーム操作は右下ミニ操作群、操作説明は `?` ポップオーバーへ集約。 | Esc キーまたは外側クリックで全ポップオーバーを即座に閉じられる。 |
| **UXJ-08** | `REQ-182` | **ホイール衝突ゼロの純粋キャンバス操作**: `relation-map` / `timeline-swimlane` / `actor-org-chart` / `actor-sociogram` / `actor-ego-network` のいずれでも外側縦スクロールが存在しないため、キャンバス上のホイールは迷いなくズーム・パンに専念し、モーダレス窓・ドロワー・一覧パネル内のホイールは内部スクロールのみ動く。 | `timeline-list` / `timeline-deadlines` / `timeline-unplaced` / `claims-matrix` 等のリスト系シートはシート本体領域内が `h-full overflow-y-auto overscroll-contain` で快適にスクロール。 |
| **UXJ-09** | `REQ-187` | **60 文字超の長文ノードタイトル横はみ出しゼロ**: 空白なしの 60 文字超日本語および長大 URL をノード・出来事・組織図人物へ登録 → HTML カードは最大 2〜3 行折り返し＋`…`、SVG カード・ガントバー・レーン見出し・組織図ノードは `<clipPath>`＋省略で一切右はみ出しせず、ホバーで全文確認可能。 | 19px 最大文字サイズおよび 375px モバイル幅でもカード横はみ出し・ボタン重なりゼロ。 |
| **UXJ-10** | `REQ-181` | **基礎 UI 部品統一 ＆ CI 機械禁止による品質不変**: 全中核画面のボタン・入力・選択・タブ・メニュー・ダイアログ・カードが `src/components/primitives/` 11 カテゴリのみで構成され、`npm run lint`（`check:arch` `[UI/FOUNDATION-ONLY]`）が 0 違反で通過する。 | 生 `<button>` 等を 1 箇所でも直書きすると即座に CI 失敗し再侵入を構造封殺。 |

---

## 2. 全画面 UI 影響全数インベントリ（既存 43 コンポーネント ＋ `App.tsx` ＋ 新規基礎 11 カテゴリ ＝ 全 55 件・代表抜粋禁止）

> **監査規則**: [`docs/UX_UI_SPEC.md §7.1`](../UX_UI_SPEC.md) の既存全 43 コンポーネント、`src/App.tsx`、および新設基礎 11 カテゴリ（`U-17〜U-27`）の **全 55 件すべて** について「第 1 弾 `v2.5` 対象／第 2 弾 `v2.6` 移行予定／対象外＋具体的理由・利用 `U-xx`」を 1 件残らず記載する。`Phase 4C` 検収チェックリストおよび `Phase 10` 最終検収で全行 1 対 1 照合する。

### 2.1 新設：基礎 UI コンポーネント層（`src/components/primitives/*.tsx` — 11 カテゴリ：`U-17〜U-27`）

| # | 部品 ID | ファイルパス | 判定 | 関連 REQ | 意味的最小責務 ＆ 禁止する直書き対象 |
| :-: | :---: | :--- | :---: | :---: | :--- |
| **新1** | `U-17` | `src/components/primitives/UiButton.tsx` | **v2.5 新規** | `REQ-181` | 統一ボタン `UiButton` ＆ `UiIconButton`（役割 5 種・サイズ・44px 保証・`aria-pressed`・無効/読込状態）。`primitives/` 外の生 `<button>` を禁止。 |
| **新2** | `U-18` | `src/components/primitives/UiDropdownMenu.tsx` | **v2.5 新規** | `REQ-181`, `REQ-186` | 統一メニュー `UiDropdownMenu` ＆ 構造化パネル `UiPopoverPanel`（説明付項目・チェック複数選択・Esc/外クリック閉じ・Z-Index・画面端回避）。手書き `top-full` メニューとボタン羅列を禁止。 |
| **新3** | `U-19` | `src/components/primitives/UiSegmentedTabs.tsx` | **v2.5 新規** | `REQ-181` | 統一タブバー `UiSegmentedTabs`（`role="tablist"`・下線/セグメント様式・左右キー移動・44px）。手書き `role="tablist"` を禁止。 |
| **新4** | `U-20` | `src/components/primitives/UiCommandBar.tsx` | **v2.5 新規** | `REQ-181`, `REQ-186` | 中間レイヤー上部 1 行スリムコマンドバー `UiCommandBar`（左＝主制御スロット、右＝検索/絞り込み/追加/補助メニュースロット、折りたたみ対応）。多段ツールバー・空収納帯を禁止。 |
| **新5** | `U-21` | `src/components/primitives/UiFormControls.tsx` | **v2.5 新規** | `REQ-181` | 統一入力群 `UiTextField` / `UiTextArea` / `UiSelect`（正本カタログ限定）/ `UiToggle`（ラベル・エラー・`aria-invalid`・44px）。生 `<input>` / `<textarea>` / `<select>` を禁止。 |
| **新6** | `U-22` | `src/components/primitives/UiOverlayContainers.tsx` | **v2.5 新規** | `REQ-181`, `REQ-182` | 統一モーダル `UiModalDialog` ＆ 中間レイヤー引き出しパネル `UiDrawerPanel`（`role="dialog"`・Esc 閉じ・`WORKSPACE_LAYER_Z_INDEX`・`overscroll-contain`）。手書き `role="dialog"` を禁止。 |
| **新7** | `U-23` | `src/components/primitives/UiGlobalMessageDock.tsx` | **v2.5 新規** | `REQ-181`, `REQ-182` | 最前面レイヤー・グローバルメニュー直下・サイドバー開閉追従リサイズ型メッセージ表示エリア（1〜3 行表示・展開/折りたたみ/非表示の 3 状態・仮名マスク済メッセージ＋解決 CTA）。 |
| **新8** | `U-24` | `src/components/primitives/UiSheetTabBar.tsx` | **v2.5 新規** | `REQ-181`, `REQ-183`, `REQ-184` | 中間レイヤー最下部・Excel/draw.io 型シートタブバー（左＝永続 12 種シート［カテゴリ色上辺・種別アイコン・任意名・D&D 並び替え・`＋` 追加・`⋯` 操作・最後 1 枚保護］／縦区切り `│`／右＝一時専門ページタブ［破線淡色ドキュメント型・`×` 完全閉鎖・D&D 並び替え］）。 |
| **新9** | `U-25` | `src/components/primitives/UiFeedbackPrimitives.tsx` | **v2.5 新規** | `REQ-181`, `REQ-186` | `UiNoticeBanner`（フォーム内等の局所エラー専用）・`UiEmptyState`（0 件案内＋CTA）・`UiHelpPopover`（`?` アイコン押下時のみ開く操作ヒント）。常設操作説明文・`top-bar` 説明帯を禁止。 |
| **新10** | `U-26` | `src/components/primitives/UiSurfaceCard.tsx` | **v2.5 新規** | `REQ-181`, `REQ-187` | 統一カード `UiSurfaceCard` ＆ 一覧行 `UiListRow`（`overflow-hidden min-w-0`・長文強制折り返し/省略・選択ハイライト・右端アクションスロット内蔵）。横はみ出しを許す独自カードを禁止。 |
| **新11** | `U-27` | `src/components/primitives/UiBadgeAndSvgText.tsx` | **v2.5 新規** | `REQ-181`, `REQ-187` | ゼロピル統一 `UiBadge` ＆ SVG 用 `UiSvgClippedText`（一意 `<clipPath>`＋実幅推定省略＋`<title>` 全文ツールチップ）。無制限の SVG `<text>` はみ出しを禁止。 |

### 2.2 既存ルート＆シェル・画面・モーダル（`src/App.tsx` ＋ `src/components/*.tsx` — 22 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容（v2.5 対象）または v2.6 移行予定 / 除外理由 | 利用する `U-xx` |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 0 | `src/App.tsx` | **v2.5 対象** | `REQ-182`, `REQ-183`, `REQ-184`, `REQ-185` | ① 解錠後ワークスペースの 2 系統タブ状態（`activeWorkspaceSheet` vs `openPageTabs`＋`activePageTabId`）を管理し、`AppShell`・`ModelessWindowProvider`・`NodeGraphView` へ正規配線。② サイドメニューの `timeline` クリック時は重複旧ページを開かず時系列シートへフォーカス/追加。③ `ModelessWindowProvider` へ `activeSheetKind` / `activeSheetId` / `isPageTabActive` を連携。 | —（ルート調停） |
| 1 | `src/components/AppShell.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-184`, `REQ-186` | ① 3 層空間シェル構造へ刷新（`shokoban-canvas-dock-slot` 54px 帯を廃止、最前面グローバルメニュー `z=40`・左サイドメニュー `z=35`・サイドバー追従型 `UiGlobalMessageDock` `z=38` を配置）。② 旧 Row 2 全幅バナーを `UiGlobalMessageDock` へ完全移行し、グローバルメニュー右端にメッセージ表示トグル＋件数バッジを追加。③ 全ボタン・メニュー・検索・モーダルを基礎部品（`U-17〜U-26`）へ全面移行（生タグ 0 件化）。④ 最下部 `UiSheetTabBar`（`U-24`）を統合ホスト。 | `U-01`, `U-11`, `U-15`, **`U-17〜U-26`** |
| 2 | `src/components/NodeGraphView.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-183`, `REQ-185`, `REQ-186`, `REQ-187` | ① 4 視点ハードコード切替を **12 種マルチシート実行ホスト** へ全面刷新（全 12 シートを単一正本 `CaseRecord` から投影・シート固有設定＆`relation-map` の `nodeScopeMode` / `includedNodeIds` / `nodePositionsById` を読み書き）。② 中間レイヤー上部を 1 行 `UiCommandBar`（`U-20`）＋`UiDropdownMenu` / `UiPopoverPanel`（`U-18`）へ刷新（空収納帯・10 ボタンバー・重複 `年/月/日`・上部常設警告帯を全廃）。③ `canvas` 配置モーダレス窓を `activeSheet.sheetKind === 'relation-map' && win.originSheetId === activeSheet.id` に厳格限定。④ 補助ドロワー（一覧・要確認・チェック/法令/AI）および全内部 UI を基礎部品へ全面移行（生タグ 0 件化）。 | `U-04〜U-09`, `U-11`, `U-14`, `U-15`, **`U-17〜U-26`** |
| 3 | `src/components/EvidenceWorkspaceView.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | **v2.5 変更**: 通常 Web ページタブ（`UiSheetTabBar` 右ゾーン）として開閉動作することを確認。**v2.6 移行理由**: 4,000 行規模の原本/OCR/黒塗り/Office 専用画面であり、基礎部品全面置換は第 2 弾 `v2.6` で専門画面群と一括移行し、`check-architecture.mjs` の明示移行台帳で管理する。 | `U-15`（v2.6 で基礎 11 部品移行） |
| 4 | `src/components/TimelinePersonOrgView.tsx` | **v2.5 対象** | `REQ-181`, `REQ-183`, `REQ-185`, `REQ-187` | ① マルチシート細分化（`timeline-deadlines` / `actor-dossier` 等）および `timeline-workbench` / `org-chart-workbench` 作業台向けに内部ビューを整理・基礎部品（`U-17〜U-26`）へ全面移行（生タグ 0 件化）。② `人物・法人マスタ` 行へ `編集` ボタン追加、`人物別ドシエ` 各項目をクリック可能化＋`U-15` 適用、`handleAddDeadline` / `handleAddActor` の `Result` エラーを通知連携。③ 上部常設説明文を撤去。 | `U-07`, `U-08`, `U-15`, **`U-17〜U-26`** |
| 5 | `src/components/PaymentsLedgerView.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | 通常 Web ページタブとして正常開閉・`×` 閉鎖を確認。内部の生タグ→基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-15` |
| 6 | `src/components/AiAndLawView.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | 通常 Web ページタブとして正常開閉・`×` 閉鎖を確認。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-10`, `U-15` |
| 7 | `src/components/OutputAndShareView.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | 通常 Web ページタブとして正常開閉・`×` 閉鎖を確認。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-15` |
| 8 | `src/components/CrossScopeManagementHub.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | 通常 Web ページタブとして正常開閉・`×` 閉鎖を確認。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-15` |
| 9 | `src/components/LibrarySettingsGuideView.tsx` | **v2.6 移行予定** | `REQ-184`, `REQ-188` | 通常 Web ページタブとして正常開閉・`×` 閉鎖を確認。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-10`, `U-15` |
| 10 | `src/components/AiConsultantPanel.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182` | 中間レイヤー右端の `UiDrawerPanel`（`z=25`・最前面グローバルメニュー／メッセージエリアの背面）へ統合し、内部ボタン・入力・メニューを基礎部品（`U-17〜U-26`）へ全面移行（生タグ 0 件化）。 | `U-12`, `U-13`, **`U-17〜U-26`** |
| 11 | `src/components/AiConsultantLogViewer.tsx` | **v2.6 移行予定** | `REQ-188` | `global-ai` 内の専門履歴画面であり、内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 12 | `src/components/LandingPage.tsx` | **v2.6 移行予定** | `REQ-188` | 未解錠 LP／組み込み概要文書。通常 Web ページタブ動作を確認、内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 13 | `src/components/VaultGateScreen.tsx` | **v2.6 移行予定** | `REQ-188` | 未解錠ゲート画面。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-01` |
| 14 | `src/components/ShareGuestViewer.tsx` | **v2.6 移行予定** | `REQ-188` | ゲスト復号画面。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | `U-15` |
| 15 | `src/components/BuiltInUserGuide.tsx` | **v2.6 移行予定** | `REQ-188` | 内蔵ガイド画面。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 16 | `src/components/HelpPage.tsx` | **v2.6 移行予定** | `REQ-188` | ヘルプ画面。通常 Web ページタブ動作を確認、内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 17 | `src/components/TrashPermanentDeleteModal.tsx` | **v2.6 移行予定** | `REQ-188` | 完全削除モーダル。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 18 | `src/components/WorkspaceDeepCopyModal.tsx` | **v2.6 移行予定** | `REQ-188` | 事案複製モーダル。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 19 | `src/components/BacklinkInspectorPanel.tsx` | **v2.5 対象** | `REQ-181`, `REQ-187` | 中核ワークスペース（ノード詳細窓・ドロワー）から常時呼ばれるため基礎部品（`U-17`, `U-25`, `U-26`）へ移行（生タグ 0 件化・長文横はみ出しゼロ）。 | `U-15`, **`U-17`, `U-25`, `U-26`** |
| 20 | `src/components/PwaInstallControl.tsx` | **v2.6 移行予定** | `REQ-188` | PWA 導入ガイド部品。内部の基礎部品全面置換は第 2 弾 `v2.6` で実施（移行台帳登録）。 | — |
| 21 | `src/components/WorkspaceSkeleton.tsx` | **対象外** | — | 除外理由：復号中スケルトン表示専用で操作部品（ボタン・入力・メニュー）を含まないため対象外。 | — |

### 2.3 モーダレス窓フレームワーク（`src/components/modeless/*.tsx` — 4 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容 | 利用する `U-xx` |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 22 | `src/components/modeless/ModelessWindowForms.tsx` | **v2.5 対象** | `REQ-181`, `REQ-185`, `REQ-187` | ① 全 27 種フォーム・コンパクト窓のボタン・入力・選択・カードを基礎部品（`U-17`, `U-21`, `U-25`, `U-26`）へ全面移行（生タグ 0 件化）。② `deleteGraphEdge` 等の `Result` 戻り値無視を解消しエラー通知。③ ノード詳細・接続窓の長文タイトル横はみ出しを防止。 | `U-02`, `U-03`, `U-15`, `U-16`, **`U-17`, `U-21`, `U-25`, `U-26`** |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | **v2.5 対象** | `REQ-182`, `REQ-185` | ① `isCanvasHosted` 判定を **`!isPageTabActive && activeSheetKind === 'relation-map'`** へ厳格修正（誤画面モーダレス表示の根本原因を根治）。② `openWindow` 時に `originSheetId` を記録し、`relation-map` 以外および作業台窓内では自動的に `placement: 'viewport'`（中間レイヤー `z=25`）で即時表示。③ 画面固定/ドック窓はシート切替後も維持。 | — |
| 24 | `src/components/modeless/ModelessWindowFrame.tsx` | **v2.5 対象** | `REQ-182` | 新 Z-Index 階梯（中間レイヤー `canvasMiddlePanel: 25`・最前面 3 要素の背面）へ整合。 | `U-11` |
| 25 | `src/components/modeless/ModelessWindowHost.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-185` | ① `placement === 'canvas'` かつ `activeSheetKind !== 'relation-map'`（または `isPageTabActive`）の場合の安全フォールバック描画保証。② 最小化ドックバーの Z-Index を中間レイヤー（`z=25`・最下部 `UiSheetTabBar` の上）へ調整し、ボタンを `U-17` へ統一（生タグ 0 件化）。 | `U-11`, **`U-17`** |

### 2.4 既存純粋 UI コンポーネント層（`src/components/pure/*.tsx` — 16 ファイル：`U-01〜U-16`）

| # | 部品 ID | ファイルパス | 判定 | 関連 REQ | 具体的変更内容 | 利用する `U-xx` |
| :-: | :---: | :--- | :---: | :---: | :--- | :--- |
| 26 | `U-01` | `src/components/pure/CreateWorkspaceModal.tsx` | **v2.5 対象** | `REQ-181` | `AppShell` から直接呼ばれるため、内部フォーム・ボタン・ダイアログを基礎部品（`U-17`, `U-21`, `U-22`, `U-25`）へ全面移行（生タグ 0 件化）。 | **`U-17`, `U-21`, `U-22`, `U-25`** |
| 27 | `U-02` | `src/components/pure/EntityFullEditorForm.tsx` | **v2.5 対象** | `REQ-181` | モーダレス完全編集フォーム内部のボタン・入力・選択・テキストエリアを基礎部品（`U-17`, `U-21`, `U-25`, `U-26`）へ全面移行（生タグ 0 件化）。 | `U-15`, `U-16`, **`U-17`, `U-21`, `U-25`, `U-26`** |
| 28 | `U-03` | `src/components/pure/GraphEdgeEditorForm.tsx` | **v2.5 対象** | `REQ-181` | エッジ編集フォーム内部を基礎部品（`U-17`, `U-21`, `U-25`）へ全面移行（生タグ 0 件化）。 | **`U-17`, `U-21`, `U-25`** |
| 29 | `U-04` | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` | **v2.5 対象** | `REQ-181`, `REQ-187` | ① カード外枠を `UiSurfaceCard`（`overflow-hidden min-w-0`）へ統一し、長文ノードタイトル・要約・人物バッジの右側 はみ出しを完全根治。② ノード上アイコンメニューを `UiIconButton` / `UiBadge` へ移行（生タグ 0 件化）。 | `U-15`, **`U-17`, `U-26`, `U-27`** |
| 30 | `U-05` | `src/components/pure/MultiEdgeSvgLayer.tsx` | **v2.5 対象** | `REQ-187` | エッジラベル SVG テキストの長文幅クランプを `UiSvgClippedText` 相当の安全保護へ整合（操作タグなし）。 | **`U-27`** |
| 31 | `U-06` | `src/components/pure/CanvasDualFilterBar.tsx` | **v2.5 対象** | `REQ-181`, `REQ-183`, `REQ-186` | ① 25 ボタン常時展開を廃止し、`UiPopoverPanel`（`U-18`）ベースの **コンパクト「絞り込み (N)」ポップオーバーパネル** へ刷新。② `relation-map` のシート表示範囲（`all-filtered` / `selected-only`＋表示ノードピッカー）を統合。③ 内部全要素を基礎部品化（生タグ 0 件化）。 | **`U-17`, `U-18`, `U-21`, `U-27`** |
| 32 | `U-07` | `src/components/pure/TimelinePerspectiveView.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-183`, `REQ-185`, `REQ-186`, `REQ-187` | ① 細分化シート種別（`timeline-swimlane` / `timeline-vertical` / `timeline-list` / `timeline-unplaced`）を専任描画できるよう `singleSheetMode` 対応（モード切替バー・11 ボタン横並び・下部未設定トレイ直列積み・上部説明帯を撤去）。② `年/月/日` 粒度を SVG 時間軸目盛り・縦割りへ連動。③ カード／前提チップ選択時のミニ操作バー＋ダブルクリック編集を追加。④ 全 SVG テキスト（レーン見出し・ガントバー・曖昧帯・イベントカード）を **`UiSvgClippedText`（`U-27`）** へ全面置換。⑤ 内部全操作を基礎部品化（生タグ 0 件化）。 | `U-14`, `U-15`, **`U-17〜U-27`** |
| 33 | `U-08` | `src/components/pure/ActorRelationPerspectiveView.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-183`, `REQ-186`, `REQ-187` | ① 細分化シート種別（`actor-org-chart` / `actor-sociogram` / `actor-ego-network` / `actor-heatmap`）を専任描画できるよう対応（モード切替ボタン行・`top-bar` 説明文を撤去しフルハイト化）。② 組織図ノード箱・囲み枠・相関図・エゴネットワークの全 SVG テキストを **`UiSvgClippedText`（`U-27`）** へ全面置換し右はみ出し＆`▾` 衝突を根治。③ 内部全要素を基礎部品化（生タグ 0 件化）。 | `U-14`, `U-15`, **`U-17〜U-27`** |
| 34 | `U-09` | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-186`, `REQ-187` | フルハイト独立スクロール領域対応、上部スリムコマンド統合、長文タイトル折り返し保護、内部全要素を基礎部品（`U-17`, `U-21`, `U-25`, `U-26`, `U-27`）へ全面移行（生タグ 0 件化）。 | `U-15`, **`U-17`, `U-21`, `U-25`, `U-26`, `U-27`** |
| 35 | `U-10` | `src/components/pure/EgovCachedLawsPanel.tsx` | **v2.6 移行予定** | `REQ-188` | `AiAndLawView` / `LibrarySettingsGuideView` 専用のキャッシュパネル。第 2 弾 `v2.6` で基礎部品へ全面移行（移行台帳登録）。 | — |
| 36 | `U-11` | `src/components/pure/UnifiedModelessWindowFrame.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-187` | ヘッダーボタン・配置切替メニューを `UiIconButton` / `UiDropdownMenu` へ移行（生タグ 0 件化）、長文タイトル省略保証、Z-Index 中間レイヤー準拠。 | **`U-17`, `U-18`, `U-27`** |
| 37 | `U-12` | `src/components/pure/AiProposalBatchQueueView.tsx` | **v2.5 対象** | `REQ-181` | `AiConsultantPanel` 内包部品のため基礎部品（`U-17`, `U-21`, `U-25`, `U-26`, `U-27`）へ全面移行（生タグ 0 件化）。 | **`U-17`, `U-21`, `U-25`, `U-26`, `U-27`** |
| 38 | `U-13` | `src/components/pure/AiComposerSettingsBar.tsx` | **v2.5 対象** | `REQ-181` | `AiConsultantPanel` 内包部品のため基礎部品（`U-17`, `U-18`, `U-21`）へ全面移行（生タグ 0 件化）。 | **`U-17`, `U-18`, `U-21`** |
| 39 | `U-14` | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` | **v2.5 対象** | `REQ-181`, `REQ-182`, `REQ-186` | ① `controlsPlacement="top-bar"` と常設説明文（`ドラッグ移動 · ホイール拡大縮小…`）およびホイール切替セレクトを廃止し、全キャンバスシートで **右下フローティングミニ操作群（ズーム −/100%/＋・全体表示・手のひら・`UiHelpPopover` `?`）** へ統一。② 内部全ボタンを `UiIconButton` / `UiButton` へ全面移行（生タグ 0 件化）。※`Alt+ホイール` は実装しない。 | **`U-17`, `U-25`** |
| 40 | `U-15` | `src/components/pure/HumanFirstEntityTitle.tsx` | **v2.5 対象** | `REQ-187` | `min-w-0 max-w-full overflow-hidden [overflow-wrap:anywhere]` および `line-clamp-2`/`line-clamp-3`（`displayMode` 別）＋ `title` 全文ホバーを標準装備し、全画面の横はみ出しを根本封殺。 | — |
| 41 | `U-16` | `src/components/pure/UnifiedTemporalExpressionPicker.tsx` | **v2.5 対象** | `REQ-181` | `U-02` および全 8 クイック登録フォームから呼ばれるため、内部ボタン・入力・選択を基礎部品（`U-17`, `U-21`, `U-25`）へ全面移行（生タグ 0 件化）。 | **`U-17`, `U-21`, `U-25`** |

### 2.5 共通 UI ヘルパー（`src/components/ui/*.tsx` — 2 ファイル）

| # | ファイルパス | 判定 | 関連 REQ | 具体的変更内容または除外理由 |
| :-: | :--- | :---: | :---: | :--- |
| 42 | `src/components/ui/SafeMarkdownContent.tsx` | **対象外** | — | 除外理由：Markdown AST→安全な静的テキスト描画専用であり操作フォーム部品を含まないため対象外。 |
| 43 | `src/components/ui/MaskedSecretInput.tsx` | **v2.6 移行予定** | `REQ-188` | 秘密入力専用ヘルパー（主に `VaultGateScreen` / `LibrarySettingsGuideView` で使用）。第 2 弾 `v2.6` で `UiTextField` ベースへ統合（移行台帳登録）。 |

---

## 3. 導線対称性マトリクス（全 8 入口区分）

| 入口区分 | 主な該当ファイル | 本 CHANGE で担保する完全対称性 |
| :--- | :--- | :--- |
| **1. グローバルメニュー ＆ 左サイドメニュー ＆ メッセージエリア** | `AppShell.tsx`, `U-17`, `U-18`, `U-23`, `U-24` | どのシート・専門ページタブにいる間も、最前面 3 要素が中間レイヤーの窓・パネルに覆われない。メッセージエリアはサイドバー開閉（256px ⇄ 56px）に完全追従し被りゼロ。 |
| **2. 最下部シートタブバー（永続シート 12 種 vs 閉じられるページタブ）** | `App.tsx`, `AppShell.tsx`, `U-24` | 左ゾーン（永続シート：カテゴリ上辺色・任意名・D&D・複製・最後 1 枚保護・暗号化永続）と右ゾーン（通常 Web ページタブ：破線淡色・`×` 完全閉鎖・重複フォーカス・セッション一時）が一目で識別でき操作破綻ゼロ。 |
| **3. 関係マップ（複数シート・ボード選択・独立座標・SSOT 連動）** | `NodeGraphView.tsx`, `U-04`, `U-06`, `U-14`, `U-20` | 複数枚の `relation-map` で独立した `nodeScopeMode` / `includedNodeIds` / `nodePositionsById` / フィルタを保持しつつ、エンティティ編集は全シートへ即時反映。 |
| **4. 時系列 5 細分化シート（スイムレーン／縦割り／一覧／期限／未設定）** | `NodeGraphView.tsx`, `TimelinePersonOrgView.tsx`, `U-07`, `U-27` | どの時系列シートから `編集`・`追加`・`日時設定` を押しても、裏側の関係マップへ飛ばず現在画面の中間レイヤーへ即座に窓が開く。`年/月/日` 連動・選択ミニ操作バー・`UiGlobalMessageDock` エラー通知が全シートで統一。 |
| **5. 人物・組織 5 細分化シート（組織図／相関／エゴ／ヒートマップ／ドシエ）** | `NodeGraphView.tsx`, `TimelinePersonOrgView.tsx`, `U-08`, `U-27` | 組織図 4 形式出力・人物マスタ編集＆口座メモ＆共通⇄事案移行・人物別ドシエクリック遷移をすべて欠落なく継承し、SVG 横はみ出しゼロ。 |
| **6. 争点・認否シート（`claims-matrix`）** | `NodeGraphView.tsx`, `U-09`, `U-20`, `U-26` | 独立シートとしてフルハイト表示され、片側 0 件 CTA・対立ペア追加・主張編集・裏付け紐づけが現在画面の中間レイヤーで即動作。 |
| **7. モーダレス編集窓 ＆ クイック登録フォーム ＆ バックリンク** | `ModelessWindow*`, `U-02`, `U-03`, `U-11`, `U-16`, `BacklinkInspectorPanel` | 全 27 種モーダレス窓が基礎部品で統一され、`canvas` 配置は対象 `relation-map` シート限定、`viewport`/ドック配置はシート横断で比較利用可能。 |
| **8. 右 AI 相談パネル** | `AiConsultantPanel.tsx`, `U-12`, `U-13`, `U-22` | 中間レイヤー右端の `UiDrawerPanel`（`z=25`）として最前面 3 要素の背面に収まり、シート切替しても会話文脈・提案バッチを保持。 |

---

## 4. 標準 UI 状態マトリクス（全 8 状態区分 × 本 CHANGE 対象基盤）

| 状態区分 | 3 層シェル ＆ `UiGlobalMessageDock` (`U-23`) | マルチシート ＆ ページタブ `UiSheetTabBar` (`U-24`) | 基礎 11 カテゴリ ＆ `UiCommandBar` (`U-20`) | 12 シート描画 ＆ 長文保護 (`U-26` / `U-27`) |
| :--- | :--- | :--- | :--- | :--- |
| **通常状態（Normal）** | サイドバー幅に追従してメッセージエリアが自動リサイズ（1〜3 行）。最背面キャンバスが全面占有。 | 永続シート（上辺色・アイコン・任意名）とページタブ（破線・`×`）が縦区切りで明瞭分離。D&D で即並び替え。 | 1 行スリムバー＋構造化ドロップダウン／ポップオーバー。右下ミニズーム＋`?` ヒント。 | 60 文字超のタイトルも HTML/SVG 双方で枠内に収まりホバーで全文表示。 |
| **空状態（Empty / Zero）** | メッセージ 0 件時は自動で高さ `0`（余白も占めない）になりキャンバスを最大化。 | 初回は `関係マップ` 1 枚のみ。ページタブ 0 件時は区切り線と右ゾーン自体を非表示。 | フィルタ結果 0 件時は `UiEmptyState`＋「絞り込みを解除」1 クリック CTA。 | `relation-map` `selected-only` 0 件時は「表示ノードを選択」「全件表示へ戻す」CTA。時系列 0 件時は追加 CTA。 |
| **大量データ状態（Large / Overflow）** | メッセージ 4 件以上は最大 3 行高（`max-h-[108px]`）で内部スクロール＋総件数バッジ。 | シート 10 枚超時はタブバー内でスムーズ横スクロール（`＋` ボタン常時アクセス可）。 | ポップオーバー内は `max-h-[70dvh] overflow-y-auto overscroll-contain` で画面外はみ出しゼロ。 | 100 ノード・60 文字超無空白 URL でも HTML/SVG 横はみ出し・アイコン重なりゼロ。 |
| **エラー・バリデーション状態（Error）** | 保存失敗・同期競合・循環日時エラー等を `UiGlobalMessageDock`（error トーン）へ自動展開通知。 | 空白シート名・重複削除（最後 1 枚）を拒否し日本語フィードバック表示。 | フォーム内不正入力は `UiTextField`/`UiSelect` の `error` 枠＋文言で通知（`window.alert` 禁止）。 | `timeline-unplaced` の相対設定エラーを握りつぶさず `UiGlobalMessageDock` へ通知。 |
| **実行前無効・ローディング（Disabled / Loading）** | 非同期タスク進捗も `UiGlobalMessageDock` に 1 行プログレスとして統合表示。 | 最後 1 枚の永続シートでは削除操作を無効化＋理由明示。 | `UiButton` の `loading` / `disabled` 統一スタイルと二重送信防止。 | `U-09` 片側 0 件時の事前ガード＋隣接起票 CTA を維持。 |
| **ライブ仮名モード（Pseudonym ON）** | 全メッセージ本文が `maskText` 通過（実名漏洩ゼロ）。 | ユーザー命名シートタイトル・ノードピッカー選択肢もすべて `maskText` 通過。 | 検索・絞り込み候補・コマンドメニュー項目すべて仮名適用。 | HTML カード・SVG 全テキスト・ホバー `<title>` すべて仮名保護。 |
| **ライト／ダーク ＆ フォントサイズ（14/16/19px）** | 全基礎部品がテーマトークン経由描画（Hex/`rgba` 直書き・ダーク固定ゼロ）。19px でも 3 行上限内収容。 | タブ 2 系統の視覚差異がライト・ダーク両テーマで高コントラスト維持。 | 19px 拡大時も `UiCommandBar` 要素が重ならず折り返しまたはメニュー内収容。 | SVG テーマトークン追従＋`<clipPath>` 幅連動で文字拡大時もはみ出しゼロ。 |
| **モバイル狭幅（375px〜）＆ キーボード操作** | モバイルでは左ドロワー＋全幅メッセージドック、全ボタン `min-h-[44px]`。 | タブ横スクロール＋メニュー経由の左右移動（キーボード操作対応）・`min-h-[44px]`。 | Esc で全ポップオーバー／モーダル閉鎖、Tab/Enter/矢印キー操作統一。 | モバイルでも固定 UI 合計が視界を圧迫せず、横はみ出しゼロ。 |

---

## 5. 純粋 UI 部品（`U-xx`）抽出・拡張候補リスト（`Phase 1` 冒頭 3 区分仕分け入力）

### 5.1 新規基礎部品候補（`src/components/primitives/`・`U-17〜U-27` — 11 カテゴリ）

すべて `pure-logic-boundary`（外部ストア・`adapters/`・暗黙時刻・直接 DOM グローバル参照ゼロ）、個別 IF 定義書（`docs/interfaces/U17〜U27-*.md`）＋ co-located `*.contract.ts` ＋独立単体テストを具備し、原則 **必須（non-optional）Props** で契約を厳格化する：

1. **`U-17` `UiButton` / `UiIconButton`**（`variant`, `size`, `type`, `disabled`, `onClick`, `ariaLabel` 等）
2. **`U-18` `UiDropdownMenu` / `UiPopoverPanel`**（`triggerLabel`, `isOpen`, `onOpenChange`, `zIndex`, `align`, `items` / `children` 等）
3. **`U-19` `UiSegmentedTabs`**（`ariaLabel`, `items`, `activeId`, `onSelect`, `variant` 等）
4. **`U-20` `UiCommandBar`**（`leading`, `trailing`, `collapsed`, `onToggleCollapsed`, `zIndex` 等）
5. **`U-21` `UiTextField` / `UiTextArea` / `UiSelect` / `UiToggle`**（`label`, `value`, `onChange`, `options`［カタログ必須］, `errorMessage`, `disabled` 等）
6. **`U-22` `UiModalDialog` / `UiDrawerPanel`**（`open`, `title`, `onClose`, `zIndex`, `side` / `size`, `children` 等）
7. **`U-23` `UiGlobalMessageDock`**（`messages`, `displayState: 'expanded' | 'collapsed' | 'hidden'`, `onChangeDisplayState`, `onDismissMessage`, `onTriggerAction`, `sidebarOffsetPx`, `zIndex` 等）
8. **`U-24` `UiSheetTabBar`**（`workspaceSheets`, `activeSheetId`, `pageTabs`, `activePageTabId`, `sheetKindCatalog`, `onSelectSheet`, `onAddSheet`, `onRenameSheet`, `onDuplicateSheet`, `onDeleteSheet`, `onReorderSheets`, `onSelectPageTab`, `onClosePageTab`, `onReorderPageTabs`, `zIndex` 等）
9. **`U-25` `UiNoticeBanner` / `UiEmptyState` / `UiHelpPopover`**（`tone`, `message`, `title`, `description`, `helpItems`, `zIndex` 等）
10. **`U-26` `UiSurfaceCard` / `UiListRow`**（`selected`, `padding`, `interactive`, `title`, `subtitle`, `trailingActions`, `children` 等）
11. **`U-27` `UiBadge` / `UiSvgClippedText`**（`tone`, `label` ／ `clipId`, `x`, `y`, `maxWidthPx`, `fontSize`, `text`, `fill`, `fontWeight` 等）

### 5.2 ドメイン純粋ロジック拡張候補（`D-33` / `D-34` / 新規 `D-37`）

- **`D-37` `workspaceSheetEngine`**（`src/domain/graph/workspaceSheetEngine.ts` + `.contract.ts`）：12 種シートカタログ、初回デフォルト 1 枚生成・旧 Vault 後方互換マイグレーション、シート追加（同種複数・自動連番名）・任意名検証・複製・ドラッグ並び替え（不変再採番）・最後 1 枚削除保護、`relation-map` の `nodeScopeMode` / `includedNodeIds` / `nodePositionsById` 解決、一時ページタブ開閉・重複フォーカス・閉鎖時復帰先解決を担う完全純粋エンジン。
- **`D-33` `workspaceFlowAndWindowPolicy` 拡張**：新 3 層 9 段階 `WORKSPACE_LAYER_Z_INDEX`、`UiGlobalMessageDock` の状態遷移・3 行クランプポリシー、および `isCanvasHosted` 厳密判定契約。
- **`D-34` `nodeMultiPerspectiveLayoutEngine` 拡張**：`computeGraphicalTimelineLayout` への `granularity: 'year' | 'month' | 'day'` 目盛り軸計算の実反映、および SVG テキスト幅推定ユーティリティ。

---

> **必須承認ゲート⓪-C**: 本書（`Phase 0C` UX/UI 設計仕様 ＆ 全 55 件影響全数インベントリ）のユーザー明示承認を得てから、次工程 **`Phase 1（IF 設計：全基礎部品 `U-17〜U-27`・`D-37`・既存 `U-xx`/`D-xx` 拡張の契約確定）`** へ進む。
