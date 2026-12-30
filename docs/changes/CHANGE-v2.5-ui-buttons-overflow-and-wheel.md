# CHANGE-v2.5: 3 層空間シェル基盤 ＋ Excel/draw.io 型マルチシート（12 種＋閉じられる専門ページタブ） ＋ 基礎 UI コンポーネント 11 カテゴリ確立と共通部品以外の使用禁止

- **ステータス**: `Merged（L0 凍結 — 2026-12-30 Phase 10 全 55 行検収 Pass / Phase 11 原本仕様書統合完了）`
- **起票日**: 2026-12-29
- **現行フェーズ**: `Phase 11 完了（Archived / Read-Only）`
- **対象原本 SSOT（Phase 11 統合完了）**:
  - `docs/SPECIFICATION.md`（`v2.5` 統合済）
  - `docs/UX_UI_SPEC.md`（`v2.2` 統合済）
  - `docs/REQUIREMENTS_CHECKLIST.md`（`REQ-181〜REQ-188` 完了統合・188/188 100.0%）
- **L1 規範・検証スクリプト改定（2026-12-29 ユーザー明示許可取得・Phase 6 反映済）**:
  - `docs/norms/ENGINEERING_PRINCIPLES.md`（基礎 UI コンポーネント以外の生タグ・独自メニュー・個別上部常設メッセージ禁止規約）
  - `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]` 機械検証ルールの追加・17 ファイル移行台帳）
- **関連ワークフロー状態**: `docs/WORKFLOW_STATE.md`（Phase 11 完了後 `status: idle` リセット）

---

## 1. Phase 0A: ヒアリング結果（確定サマリー）

### 1.1 ユーザー合意事項（Phase 0A 完了確認済）
1. **基礎 UI コンポーネント層の分離構築と共通部品以外の使用禁止（L1 改定許可取得済）**:
   - 基礎 UI コンポーネント層（`src/components/primitives/`）を独立構築し、共通部品以外の独自 UI 記述（生 `<button>` / `<input>` / `<select>` / `<textarea>`、手書きドロップダウン・タブ・ダイアログ、画面上部への常設説明帯）を機械的に禁止し、見栄え・機能・操作を完全統一する。
2. **3 層空間シェルアーキテクチャ**:
   - **最背面レイヤー**: フルビューポートのノードキャンバス（外側縦スクロール廃止によりホイール衝突を根本解決。`Alt+ホイール` 案は完全取消）。
   - **中間レイヤー**: グローバルメニュー・左サイドメニュー以外の全メニュー・コマンドバー・絞り込み・下部シートタブバー・モーダレス窓・補助パネル・AI 相談パネルを配置。
   - **最前面レイヤー**: **最上部グローバルメニュー（52px）**、**左サイドメニュー（256px / 56px）**、および **グローバルメニュー直下の専用メッセージ表示エリア（1〜3 行・展開／折りたたみ／非表示対応・サイドバーと一切被らず開閉追従リサイズ）** のみを配置。
3. **Excel / draw.io 型・細分化マルチシート（12 種・初回 `関係マップ` 1 枚・同種複数作成・SSOT 即時連動）**:
   - 従来の 4 大ビュー（関係マップ・時系列・人物相関・争点認否）に集約されていた機能を **12 種の細分化シート** へ分離し、初回は `関係マップ` 1 枚のみで開始し、必要時に `＋` から同じ種別も含め何枚でも追加・複製・任意命名・**ドラッグ＆ドロップ並び替え**できる構造とする。
   - すべてのシートは単一正本（`CaseRecord`）と双方向即時連動する（単なる図形描画ツールではない）。
4. **左サイドメニューの専門画面 ＝ 完全に閉じられる「通常 Web ページタブ」としてシートタブバーへ統合（視覚的に明確差別化）**:
   - 永続キャンバスシート（12 種・左ゾーン）と、左サイドメニューから開く専門画面（通常 Web ページタブ・右ゾーン・**タブ上の `×` ボタンで完全に閉じられる**）を最下部シートタブバー上で明確な視覚的差異（区切り線・枠形状・アクセント位置・`×` 閉鎖ボタン有無）をもって共存させる。

---

## 2. Phase 0B: CHANGE 仕様策定（Before / After・データ契約・非削除保証・受け入れ条件）

### 2.1 Before / After 仕様差分マトリクス

| 領域 | Before（現行 `v2.4`） | After（本 `CHANGE-v2.5` 確定仕様） | 対応要件 |
| :--- | :--- | :--- | :---: |
| **基礎 UI 部品と禁止規約** | 最小単位の基礎部品層がなく、全 43 TSX ファイルに生 `<button>` 664・`<input>` 251・`<select>` 124・`<textarea>` 43・手書きダイアログ 15・手書きタブ 15 が散在。見栄え・操作・折り返しが画面ごとに不統一。 | **`src/components/primitives/` に完全純粋の基礎 UI コンポーネント 11 カテゴリを独立構築**。`docs/norms/ENGINEERING_PRINCIPLES.md` と `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]`）で共通部品以外の直書きを機械禁止（第 1 弾＝中核ワークスペース全域ロック、第 2 弾 `v2.6`＝全 43 ファイル例外ゼロ完全ロック）。 | `REQ-181`<br>`REQ-188` |
| **空間レイヤー ＆ Z-Index** | `Row 2` グローバルバナーがサイドバーの上まで全幅で覆い、折りたたみ・非表示不可。`shokoban-canvas-dock-slot` 54px 帯が常駐。`modelessWindow(40)` が `sidebar(30)`・`globalNav(35)` より前面に飛び出し、非関係視点は縦スクロールページ内に固定高キャンバスを埋め込みホイールが衝突。 | **厳密 3 層空間シェル**へ刷新：<br>・**最背面 (`10`)**: フルビューポートキャンバス（外側縦スクロールなし・ホイール＝キャンバス操作専用）<br>・**中間層 (`20 < 25 < 28`)**: `UiCommandBar`・`UiSheetTabBar`・右下ミニ操作群・モーダレス窓・補助パネル・AI 相談パネル・ポップオーバー<br>・**最前面 (`35 < 38 < 40 < 45 < 50`)**: 左サイドメニュー(`35`)・**サイドバー追従メッセージ表示エリア `UiGlobalMessageDock`(`38`)**・グローバルメニュー(`40`)・グローバルメニューポップオーバー(`45`)・最優先確認/ロックモーダル(`50`)。 | `REQ-182` |
| **メッセージ表示エリア** | グローバルバナー 6 種＋各画面個別の警告/完了/説明メッセージ帯が上部に多段乱立。サイドバー開閉に追従せず開閉制御もなし。 | **最前面レイヤー・グローバルメニュー直下・左サイドメニュー右端〜画面右端**に **`UiGlobalMessageDock`** を新設。サイドバー開閉に自動追従リサイズ（被りゼロ）。**1 行〜最大 3 行**表示、**展開／折りたたみ（1 行サマリ）／非表示**（グローバルメニュー右端のメッセージボタン＋件数バッジから再表示）に対応。個別画面の上部常設メッセージ帯は撤去し一元集約。 | `REQ-182`<br>`REQ-186` |
| **視点・ビュー構成（マルチシート）** | 4 大ビュー（関係マップ・時系列・人物相関・争点認否）に 3〜4 モードと下部リストを詰め込み、同種ビューの複数保持・視点別フィルタ比較が不可。サイドバーにも重複した「時系列・人物・組織図」が存在。 | **Excel / draw.io 型マルチシート（12 細分化種別）** へ刷新。初回は `関係マップ` 1 枚で開始し、`UiSheetTabBar` の `＋` から必要な種別を **同種複数枚** 追加可能。各シートは **任意名変更・複製（条件引継）・ドラッグ＆ドロップ並び替え・種別アイコン表示・削除（最後 1 枚保護）** に対応し、`CaseRecord.workspaceSheets` へ暗号化永続化。データ本体は単一正本で全シート即時同期。 | `REQ-183` |
| **左サイドメニュー専門画面の扱い** | 専門画面へ遷移するとワークスペース全体が切り替わり、キャンバスシートとの往復や並列参照が煩雑。 | **`UiSheetTabBar` の 2 系統タブ分離** を導入：<br>・**左ゾーン（永続ワークスペースシート 12 種）**: 塗りカード型タブ＋カテゴリ色の上辺 2px アクセント＋種別アイコン＋任意名＋`⋯`メニュー（最後 1 枚保護・暗号化永続化）<br>・**縦区切り線 `│`**<br>・**右ゾーン（一時専門ページタブ：通常 Web ページ表現）**: 破線枠/淡色ドキュメント型タブ＋画面アイコン＋画面名＋**タブ上 `×` ボタンで完全閉鎖可能**（セッション一時管理・同一画面は重複せずフォーカス復帰・内部ドラッグ並び替え可）。閉じるだけで即座に直前のキャンバスシートへ戻る。 | `REQ-184` |
| **誤画面モーダレス表示・無反応ボタン** | `ModelessWindowContext` が `activeTab === 'graph'` のみで `isCanvasHosted` を判定し、時系列・人物相関・争点認否・下部リスト（未設定トレイ・法的期限）・作業台窓内で押した `編集`/`追加` が裏側の関係マップに出る。`年/月/日` 未連動、カードクリック時操作バー欠落、`Result` 握りつぶし、`人物マスタ` 編集ボタン＆`人物別` クリック導線欠落。 | `placement: 'canvas'` のホスト判定を **「現在アクティブなのが通常 Web ページタブではなく、かつアクティブシートが `relation-map` のときのみ」** に厳格化。他 11 種シート・専門ページタブ・作業台窓内から開いた窓は **常に現在見ている画面の中間レイヤーへ即座に描画**（シート切替時に開いていた `canvas` 窓も見失わないよう追従/安全切替）。時系列 `年/月/日` を SVG 軸目盛りへ接続、カード/前提チップ選択時の中間レイヤー下部ミニ操作バー＋ダブルクリック編集を追加、`Result` エラーは `UiGlobalMessageDock` へ通知、`人物マスタ` 編集・`人物別ドシエ` クリック遷移を完備。 | `REQ-185` |
| **上部メニュー・ボタン羅列（「メニューは別の表現に」）** | `shokoban-canvas-dock-slot` 54px 空帯＋フローティング 10 ボタンバー＋関係マップ 25 ボタン絞り込み帯＋時系列 11 種別ボタン行＋追加 3 ボタン横並び＋`UnifiedInteractiveCanvasViewport` `top-bar` 説明文（計 350〜500px）。 | 全シート共通で中間レイヤー上部に **スリム 1 行 `UiCommandBar`** のみ配置（`shokoban-canvas-dock-slot` 完全廃止）。絞り込み 25/11 ボタン群は **`絞り込み (N)` ポップオーバー**、追加操作は **`＋ 追加` ドロップダウン**、補助パネル・前提事情・出力・作業台は **`メニュー / パネル` ドロップダウン** へ集約。ビューポートの `top-bar` 説明帯を撤去し全キャンバスシートで **右下フローティングミニ操作群＋`?` ヒントポップオーバー** に統一。 | `REQ-186` |
| **長文ノードタイトルはみ出し** | HTML カード外枠に `overflow-hidden` なく、空白なし長文・URL が右端を突破。SVG（時系列・組織図・相関図）に `<clipPath>` がゼロでレーン見出し・ガントバー・曖昧帯・16 文字イベントカード・組織図ノード名がはみ出す。 | HTML は `UiSurfaceCard` / `UiListRow` / `HumanFirstEntityTitle` にて **`overflow-hidden`＋`min-w-0`＋`[overflow-wrap:anywhere]`＋最大 2〜3 行省略＋ホバー全文** を強制。SVG は新基礎部品 **`UiSvgClippedText`** にて **`<clipPath>`＋実幅ベース省略＋`<title>` 全文ツールチップ** を全図表へ適用し横はみ出しをゼロ化。 | `REQ-187` |

---

### 2.2 データモデル・後方互換・セキュリティ仕様差分

1. **暗号化 Vault 拡張（`.shokoban-vault 1.0.0` 完全後方互換）**:
   - `CaseRecord` に以下 2 つの任意フィールドを追加（既存事案の `CK` 暗号化ペイロード内へ格納されるため、バイナリフォーマット `1.0.0`・Firestore セキュリティ規則・Dirty Dozen 12 種攻撃不変条件への破壊的変更はゼロ）：
     - `workspaceSheets?: WorkspaceSheet[]`
     - `activeWorkspaceSheetId?: string | null`
   - **後方互換マイグレーション（無破壊・自動初期化）**:
     - `workspaceSheets` が未定義または空の既存事案／新規事案を読み込んだ場合、純粋ドメイン関数により初期シート 1 枚（`id: 'sheet-default-relation'`, `sheetKind: 'relation-map'`, `title: '関係マップ'`）を自動生成する。
   - **シートモデル（`WorkspaceSheet`）**:
     - `id: string`（不変一意識別子）
     - `sheetKind: WorkspaceSheetKind`（12 種の厳密共用体型）
     - `title: string`（ユーザー任意名・1〜60 文字・空白のみ拒否・ライブ仮名モード時は表示時に `maskText` 適用）
     - `order: number`（0 始まりの整数昇順。ドラッグ＆ドロップ並び替えで再採番）
     - `createdAtIso: string` / `updatedAtIso: string`（暗黙時刻禁止・注入時刻のみ）
     - `viewConfig: WorkspaceSheetViewConfig`（種別ごとの独立設定：カメラ位置/倍率・種別/関係線フィルタ・検索語・人物ノード表示・アンカー方式・レーン分類軸・時間粒度 `year|month|day`・ズーム範囲・折りたたみ枝 ID・中心人物 `focusActorId`・認否フィルタ等）
     - **案 2 確定：`relation-map` シート専用の独立ボード／座標フィールド**（全 12 種で同種複数枚制限なし＋Notion データベースビュー型運用）：
       - `nodeScopeMode?: 'all-filtered' | 'selected-only'`（初回デフォルトは `'all-filtered'`）
       - `includedNodeIds?: string[]`（`'selected-only'` 時に当該シートへ明示選択・表示するノード ID 群）
       - `nodePositionsById?: Record<string, { x: number; y: number }>`（シート固有のノード配置座標。未設定ノードは `GraphNode.x / y` へフォールバックし 100% 後方互換を維持。他シートの配置を壊さず、エンティティ本体の編集は全シートへ即時連動）
     - **モーダレス窓のシート紐づけ（`originSheetId`）**: `placement: 'canvas'` の窓は生成元 `relation-map` シート ID（`originSheetId`）を保持し、対象シート表示中のみキャンバス上に描画する。`relation-map` 以外の 11 種シート・通常 Web ページタブ・作業台窓内から開いた窓は既定で `placement: 'viewport'`（中間レイヤー `z=25`）として現在表示画面上へ即座に描画する。
2. **一時専門ページタブ（`OpenPageTab[]`）**:
   - React / ワークスペースセッション状態（非永続・閉鎖で完全破棄）として保持。
   - 対象：`evidence` / `payments` / `law-ai` / `output` / `workspace-settings` / `workspace-trash` / `cross-pseudonyms` / `cross-actors` / `cross-laws` / `cross-assets` / `cross-templates` / `global-ai` / `global-sync` / `global-vault` / `help-guide` / `help-security` / `help-modes` / `help-faq` / `overview` / `guest-share`。
   - ※左サイドバーの旧 `timeline`（「時系列・人物・組織図」）をクリックした場合は、重複した旧ページを開くのではなく、事案内に時系列シート（例：`timeline-swimlane`）が存在すればそこへフォーカス、なければ新規追加して開くことで、単一データ・単一 UI 体験へ完全統合する（※法的期限・人物マスタ/相互移行・人物別ドシエ・組織図 4 形式出力もそれぞれ対応する細分化シート種別として 100% 到達可能）。
3. **ライブ仮名保護 ＆ セキュリティ不変条件**:
   - ユーザー命名のシートタイトルおよび `UiGlobalMessageDock` 内の全メッセージは、ライブ仮名モード ON 時に必ず `maskText(...)` を通過させ実名漏洩ゼロを保証する。
   - `window.alert` / `window.confirm` / `dangerouslySetInnerHTML` / `rounded-full` / `border-l-4` / 内部 ID（`REQ-*`・`U-*` 等）露出禁止を全基礎部品・全シートで維持する。

---

### 2.3 既存機能非削除保証（全 180 既存要件の完全維持）

本変更では既存 `REQ-001〜REQ-180` のいかなる機能も削除・到達不能にしない：
- **関係マップ全機能**: 11 種ノード自由配置、複数本/双方向エッジ、ノード上アクションメニュー、デュアルフィルタ、人物ノード表示切替、未配置一括配置、Mermaid 出力、全 20 種モーダレス窓（キャンバス上配置 ⇄ 画面固定 ⇄ ドッキング ⇄ 最大化）→ `relation-map` シート＋中間レイヤーで 100% 維持。
- **時系列全機能（`REQ-166` / `REQ-169〜173`）**: 相対順序軸（暦日 0 件描画）、`TemporalExpression` 全 10 種＆エッジ双方向同期、存在可能範囲（`uncertaintyBands` / 縦割り連動ハイライト / コンパクト範囲）、スイムレーン・ガント、縦割り、コンパクト一覧、前提事情（`CTX-` 常時参照ポップオーバー）、未設定トレイ（全 9 種クイック相対時期設定）、法的期限管理（緊急度・登録・編集・ゴミ箱）→ 5 つの時系列細分化シート（`timeline-swimlane` / `timeline-vertical` / `timeline-list` / `timeline-deadlines` / `timeline-unplaced`）へ 100% 継承。
- **人物・組織全機能**: 事実ベース組織図（＋SVG/PNG/PDF/Mermaid 4 形式出力）、相関図、中心人物ネットワーク、ヒートマップ、人物/法人マスタ（登録・編集・口座メモ・共通⇄事案双方向移行）、人物別ドシエ → 5 つの人物・組織細分化シート（`actor-org-chart` / `actor-sociogram` / `actor-ego-network` / `actor-heatmap` / `actor-dossier`）へ 100% 継承。
- **争点・認否全機能**: 当方/相手方主張起票、対立ペア、認否切替、裏付け紐づけ、片側 0 件時 CTA → `claims-matrix` シートへ 100% 継承。
- **左サイドメニュー全専門画面・右 AI 相談パネル・未解錠画面**: 100% 維持。

---

### 2.4 段階ロールアウト範囲（`CHANGE-v2.5` 第 1 弾 vs `CHANGE-v2.6` 第 2 弾）

- **第 1 弾（本 `CHANGE-v2.5` の完了範囲）**:
  1. 基礎 UI コンポーネント層 **`src/components/primitives/` 全 11 カテゴリ** の完全実装（co-located `*.contract.ts`・個別 IF 定義書・独立単体テスト完備）。
  2. **L1 規範＆CI ガード追加**（`docs/norms/ENGINEERING_PRINCIPLES.md`・`scripts/check-architecture.mjs` `[UI/FOUNDATION-ONLY]`）：`primitives/` 外での生 `<button>` / `<input>` / `<select>` / `<textarea>` / 手書き `role="dialog"` / 手書き `role="tablist"` / 手書き `top-full` ドロップダウンを機械検出し、**第 1 弾で移行する全中核ファイル群＋新規作成ファイルに対して即座に違反 0 件でロック**（未移行の残り専門画面ファイルのみ明示的移行台帳に記録し、`v2.6` で空にする）。
  3. **3 層空間シェル ＆ `UiGlobalMessageDock`**（`AppShell.tsx`・`WORKSPACE_LAYER_Z_INDEX`・`AiConsultantPanel.tsx`）。
  4. **Excel / draw.io 型マルチシート基盤（12 種＋閉じられる専門ページタブ `UiSheetTabBar`）＋ 暗号化永続化（`CaseRecord.workspaceSheets`）**。
  5. **中核ワークスペース全域の基礎部品全面移行 ＆ 不具合根治**（`AppShell`, `NodeGraphView`, `ModelessWindow*`, `UnifiedInteractiveCanvasViewport`, `UnifiedModelessWindowFrame`, `CanvasNodeCardAndOnNodeMenu`, `CanvasDualFilterBar`, `HumanFirstEntityTitle`, `TimelinePerspectiveView`, `ActorRelationPerspectiveView`, `ClaimsMatrixPerspectiveView`, `AiConsultantPanel` および 12 シート構成ビュー群）。
- **第 2 弾（次期 `CHANGE-v2.6` の範囲）**:
  - 残りの専門画面・未解錠画面（`EvidenceWorkspaceView`, `PaymentsLedgerView`, `AiAndLawView`, `OutputAndShareView`, `CrossScopeManagementHub`, `LibrarySettingsGuideView`, `LandingPage`, `VaultGateScreen`, `HelpPage`, `ShareGuestViewer`, `BacklinkInspectorPanel`, `BuiltInUserGuide`, `WorkspaceDeepCopyModal` 等）を同一の基礎 11 カテゴリへ全面移行し、移行台帳を完全削除して **全 43 ファイル例外ゼロの `[UI/FOUNDATION-ONLY]` 完全ロック** を達成する。

---

### 2.5 受け入れ条件（Acceptance Criteria: AC-01 〜 AC-17）

- **AC-01（基礎 11 カテゴリ純粋構築）**: `src/components/primitives/` 配下に 11 カテゴリの基礎 UI コンポーネントが個別ファイル＋co-located `*.contract.ts`＋独立単体テスト付きで存在し、外部ストア・`adapters/`・暗黙時刻・直接 DOM グローバル参照がゼロであること。
- **AC-02（共通部品以外の使用禁止・CI 強制）**: `scripts/check-architecture.mjs` に `[UI/FOUNDATION-ONLY]` 検査が追加され、`CHANGE-v2.5` 移行済の全中核ファイルおよび新規ファイルで生 `<button>`・`<input>`・`<select>`・`<textarea>`・手書き `role="dialog"`・手書き `role="tablist"`・手書き `top-full` ドロップダウンの違反が 0 件であること。
- **AC-03（3 層空間シェル ＆ Z-Index 厳密順序）**: `WORKSPACE_LAYER_Z_INDEX` が `canvasBackLayer < canvasMiddleHud < canvasMiddlePanel < canvasMiddlePopover < foregroundSidebar < foregroundMessageDock < foregroundGlobalNav < foregroundGlobalPopover < foregroundModal` の単調増加順序を満たし、中間レイヤーの窓・パネルが最前面 3 要素（グローバルメニュー・左サイドメニュー・メッセージ表示エリア）を覆わないこと。
- **AC-04（メッセージ表示エリアのサイドバー追従 ＆ 3 状態制御）**: `UiGlobalMessageDock` が最前面レイヤーのグローバルメニュー直下・左サイドメニュー右端〜画面右端に配置され、サイドメニュー展開（`256px`）／折りたたみ（`56px`）に連動してリサイズし被りゼロであること。また 1 行〜最大 3 行表示・折りたたみ（1 行要約）・非表示（グローバルメニューのトグルから再表示）の 3 状態すべてが正常動作すること。
- **AC-05（外側縦スクロール廃止・ホイール衝突解消）**: 全キャンバスシート表示時に外側ページ縦スクロールが存在せず（`h-dvh overflow-hidden`）、キャンバス上ホイール＝キャンバス操作、中間レイヤーパネル内ホイール＝内部スクロール（`overscroll-contain`）へ完全に分離されていること（`Alt+ホイール` は実装しないこと）。
- **AC-06（初回シート ＆ 12 細分化種別の追加・同種複数作成）**: 新規事案および旧 Vault マイグレーション時の初期シートが `関係マップ` 1 枚であり、`UiSheetTabBar` の `＋` メニューから 12 種別すべてのシートを追加でき、同一種別シートを複数枚作成しても互いに独立した名称・絞り込み・カメラ・粒度を保持できること。
- **AC-07（全シート SSOT 即時連動）**: あるシートでエンティティを作成・編集・削除したとき、他シートへ切り替えても即座に最新データが反映されていること。
- **AC-08（下部シートタブバー操作：ドラッグ並び替え・アイコン・任意名変更・複製・削除保護）**: `UiSheetTabBar` 上で各シートに種別アイコンと任意名称が表示され、ドラッグ＆ドロップによる表示順序変更（およびキーボード/メニュー移動）・名前変更・複製・削除が動作し、最後の永続シート 1 枚は削除不可として保護されること。
- **AC-09（シート状態の暗号化永続化 ＆ 後方互換）**: シート一覧・順序・任意名・シート別設定が `CaseRecord.workspaceSheets` として暗号化保存・再読込復元され、`workspaceSheets` を持たない旧 `.shokoban-vault 1.0.0` データも無エラーで初期 `関係マップ` 1 枚へマイグレーションされること。
- **AC-10（通常 Web ページタブとの視覚差異 ＆ 完全閉鎖）**: 左サイドメニューから専門画面を開くと、`UiSheetTabBar` の区切り線右側に永続シートとは明確に視覚区別された「通常 Web ページタブ」として開かれ、タブ上の `×` ボタンで完全に閉じられ（閉じると直前のアクティブシートへ復帰）、同一専門画面の再クリック時は重複生成せず既存タブへフォーカスすること。
- **AC-11（誤画面モーダレス表示の完全根治）**: `relation-map` 以外の全 11 種シート（特に `timeline-swimlane` / `timeline-vertical` / `timeline-list` / `timeline-deadlines` / `timeline-unplaced`）および専門ページタブ・モーダレス作業台内から `編集`・`日時を設定（編集）`・`追加` 等をクリックした際、必ず現在表示中画面の中間レイヤー上へ即座にモーダレス窓が描画され、裏側の関係マップへ飛ばされないこと。
- **AC-12（時系列固有の無反応修正完結）**: 時系列系シートで `年/月/日` 時間粒度が SVG 軸目盛り・縦割りに視覚反映され、カード／前提チップのシングルクリックで選択ミニ操作バー（`編集`・`関連図`）が表示・ダブルクリックで即編集が開き、未設定ボードの `設定` 失敗時は `UiGlobalMessageDock` へエラー通知され、`actor-dossier` シートで人物編集・各項目クリック編集が機能すること。
- **AC-13（上部メニュー刷新 ＆ 常設説明帯撤去）**: `shokoban-canvas-dock-slot` 54px 帯・25 ボタン展開フィルタ帯・時系列 11 ボタン横並び・`UnifiedInteractiveCanvasViewport` の `top-bar` 説明文がすべて撤去され、各シート上部がスリム 1 行 `UiCommandBar`（ドロップダウン／ポップオーバー型メニュー）＋右下ミニ操作群＋`?` ヒントポップオーバーに統一されていること。
- **AC-14（長文ノードタイトル右側 はみ出しゼロ）**: 空白を含まない 60 文字超の日本語・URL タイトルを投入しても、HTML カード（`UiSurfaceCard` / `CanvasNodeCardAndOnNodeMenu` / `HumanFirstEntityTitle`）および SVG（時系列レーン見出し・ガントバー・曖昧帯・イベントカード・組織図ノード・相関図ラベルの `UiSvgClippedText`）のすべてで右端はみ出し・アイコン衝突が発生せず、ホバーで全文確認できること。
- **AC-15（ライブ仮名保護 ＆ 内部 ID 非露出 ＆ 既存機能 180 要件非削除）**: シート名・メッセージ表示エリアを含めライブ仮名モードで実名漏洩がゼロ、UI 文言に内部 ID がゼロ、既存 180 要件の到達性がすべて維持されていること。
- **AC-16（自動検証ゲート全緑）**: `npm run format:check`・`npm run lint`（`check:arch` 含む）・`npm run test`・`npm run build` が 0 エラーで通過すること。
- **AC-17（案 2：`relation-map` 独立ボード選択・シート別独立座標・`originSheetId` 紐づけ）**: 複数の `relation-map` シートそれぞれが `nodeScopeMode: 'all-filtered' | 'selected-only'`・`includedNodeIds`・`nodePositionsById` を独立保持でき、2 枚目でノードを移動・選択絞り込みしても 1 枚目の座標・表示対象に影響せず、ノード本文の編集は全シートへ即時連動し、キャンバス配置モーダレス窓が生成元シート `originSheetId` に厳密紐づけられること。

---

> **必須承認ゲート⓪-C**: 本書（`Phase 0B` 承認済 CHANGE 仕様）および対応 UX/UI 設計仕様 [`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md`](./CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md)（`Phase 0C`）のユーザー明示承認を得てから、次工程 **`Phase 1（IF 設計：`U-17〜U-27`・`D-37` および既存 IF 拡張と co-located `*.contract.ts` 起草）`** へ進む。
