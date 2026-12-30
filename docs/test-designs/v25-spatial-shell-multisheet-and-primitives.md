# v2.5 3 層空間シェル基盤 ＋ Excel/draw.io 型マルチシート（12 種＋閉じられる専門ページタブ） ＋ 基礎 UI コンポーネント 11 カテゴリ ＆ `[UI/FOUNDATION-ONLY]` 詳細テスト設計書

> **対象バージョン**: `v2.5`（`REQ-181`〜`REQ-188` / `AC-01`〜`AC-17` / 案 2 採用・L1 改定許可済）  
> **対象 CHANGE 正本**: [`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel.md`](../changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel.md) / [`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md`](../changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md)  
> **確定ロック済 IF 正本（Phase 2 最終再監査 11/11 Pass・全 89 部品）**: `00-common-contracts`, `D-37 Rev.1`, `D-33 Rev.18`, `D-34 Rev.7`, `U-17〜U-27 Rev.1`, `U-04 Rev.6`, `U-06 Rev.4`, `U-07 Rev.8`, `U-08 Rev.7`, `U-09 Rev.6`, `U-11 Rev.4`, `U-14 Rev.2`, `U-15 Rev.2`  
> **親テスト設計台帳**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) §40  
> **構成**: 本書は `Phase 4A（Confirmation テスト設計）` → `Phase 4B（Black-Box Falsification テスト設計）` → `Phase 4C（UX/UI 検証テスト＆チェックリスト設計）` の 3 独立フェーズで順次追記・確定する（`Phase 5` Red 生成前に 3 段階すべてを完結させる）。

---

## Stage A（Phase 4A: Confirmation テスト設計）: 仕様準拠の確認

> **担当ペルソナ**: ドメインアナリスト ＆ テストアーキテクト（Black-Box 仕様確証）  
> **編集境界**: 本フェーズではテスト設計書（`G-08`）のみを記述し、`*.test.ts(x)` およびプロダクションコードは一切作成・編集しない。

### 1. Context & Existing Tests Analysis（Step 1: 既存テスト構造・方針の分析）

- **テストフレームワーク ＆ 実行環境**: Vitest + `@testing-library/react`（`render`, `screen`, `fireEvent`, `within`）+ `jsdom`（フロントエンド UI / DOM 検証）。静的建築・規約ガード検査は `scripts/check-architecture.mjs`（`npm run lint` の `check:arch` ステップ）および `node:fs` による横断テストで検証する。
- **既存テスト配置と命名規則**:
  - ドメイン設定・グラフ純粋エンジン単体テスト:
    - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（`D-33` 既存テスト）
    - `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`（`D-34` 既存テスト）
    - **新規追加予定（Phase 5 Red）**: `src/domain/graph/__tests__/workspaceSheetEngine.test.ts`（`D-37` 全メソッド＋後方互換マイグレーション＋案 2 独立座標＋ページタブ）
  - 基礎 UI コンポーネント層（`src/components/primitives/__tests__/` — **新規 11 ファイル**, `U-17`〜`U-27` に 1 対 1 対応）:
    - `UiButton.test.tsx` (`U-17`) / `UiDropdownMenu.test.tsx` (`U-18`) / `UiSegmentedTabs.test.tsx` (`U-19`) / `UiCommandBar.test.tsx` (`U-20`) / `UiFormControls.test.tsx` (`U-21`) / `UiOverlayContainers.test.tsx` (`U-22`) / `UiGlobalMessageDock.test.tsx` (`U-23`) / `UiSheetTabBar.test.tsx` (`U-24`) / `UiFeedbackPrimitives.test.tsx` (`U-25`) / `UiSurfaceCard.test.tsx` (`U-26`) / `UiBadgeAndSvgText.test.tsx` (`U-27`)
  - 既存純粋 UI 部品単体テスト（`src/components/pure/__tests__/` — 16 ファイル、うち改定対象 8 ファイル更新）:
    - `CanvasNodeCardAndOnNodeMenu.test.tsx` (`U-04`) / `CanvasDualFilterBar.test.tsx` (`U-06`) / `TimelinePerspectiveView.test.tsx` (`U-07`) / `ActorRelationPerspectiveView.test.tsx` (`U-08`) / `ClaimsMatrixPerspectiveView.test.tsx` (`U-09`) / `UnifiedModelessWindowFrame.test.tsx` (`U-11`) / `UnifiedInteractiveCanvasViewport.test.tsx` (`U-14`) / `HumanFirstEntityTitle.test.tsx` (`U-15`)
  - 画面コンテナ統合・実 DOM 結線・UX ジャーニー・静的ガードテスト:
    - **新規追加予定（Phase 5 Red）**: `src/components/ui/__tests__/v25SpatialShellMultiSheetAndPrimitives.test.tsx`（全 25 移行ファイル実配線・`UXJ-01〜UXJ-10`・`[UI/FOUNDATION-ONLY]` 機械監査・Vault 後方互換・`Alt+ホイール` 非実装検証）
- **既存テストとの契約整合方針**:
  - `U-06 Rev.4`（`layoutMode: 'popover'` 一元化＋案 2 `nodeScopeMode` / `includedNodeIds` / `availableNodesForPicker` / コールバック必須化）、`U-07 Rev.8`（`activeSheetKind` / `onNotifyMessage` 必須化）、`U-08 Rev.7`（`activeSheetKind` 必須化）、`D-33 Rev.18`（9 段階 z-index 値改定：`modelessWindow: 25 < sidebar: 35 < foregroundMessageDock: 38 < globalNav: 40 < headerPopover: 45 < modal: 50`）に伴い、`Phase 5` で該当既存テストの Fixture／契約値アサーションを新 IF SSOT へ同期したうえで v2.5 新規テストを追記する（検証基準の緩和・削除は一切禁止）。

---

### 2. Requirements & Domain Model（Step 2: 仕様解析とドメインモデル化）

| 要件 ID | 対応 AC | 対象部品・範囲 | 核心契約 ＆ ビジネスルール |
| :---: | :---: | :--- | :--- |
| **`REQ-181`** | `AC-01`, `AC-02` | `U-17〜U-27`, `ENGINEERING_PRINCIPLES.md`, `scripts/check-architecture.mjs` | `src/components/primitives/` に完全純粋な 11 カテゴリの基礎 UI 部品を独立構築（外部ストア・`adapters/`・暗黙時刻・直接 `window.`/`document.` グローバル参照ゼロ）。`primitives/` 外での生 `<button>` / `<input>` / `<select>` / `<textarea>` / 手書き `role="dialog"` / 手書き `role="tablist"` / 手書き `top-full` ドロップダウンを `[UI/FOUNDATION-ONLY]` CI で機械禁止。 |
| **`REQ-182`** | `AC-03`, `AC-04`, `AC-05` | `D-33 Rev.18`, `U-20`, `U-22`, `U-23`, `U-14`, `AppShell`, `AiConsultantPanel` | 厳密 3 層空間シェル 9 段階単調増加 z-index（最背面 `10` < 中間層 `20 < 25 < 28` < 最前面 `35 < 38 < 40 < 45 < 50`）。`UiGlobalMessageDock`（`z=38`）は最上部グローバルメニュー（`52px`）直下・左サイドメニュー右端（`256px` / `56px` / `0px`）追従リサイズ、1〜3 行（`max-h-[108px]`）、`expanded` / `collapsed` / `hidden` の 3 状態制御。全キャンバスシートで外側縦スクロール完全廃止（`h-dvh overflow-hidden`）、`Alt+ホイール` は実装しない。 |
| **`REQ-183`** | `AC-06`, `AC-07`, `AC-08`, `AC-09`, `AC-17` | `D-37 Rev.1`, `U-24`, `U-06`, `U-07`, `U-08`, `U-09`, `NodeGraphView`, `CaseRecord` | 12 種細分化ワークスペースシート（関係 1・時系列 5・人物組織 5・争点 1）。初回および旧 Vault マイグレーション時は `関係マップ` 1 枚（`sheet-default-relation`）。案 2：全 12 種で同種複数作成無制限（上限 64 枚）、任意名（1〜60 文字）・複製・D&D 並び替え・最後 1 枚削除保護。`relation-map` は独立 `nodeScopeMode`（`all-filtered` / `selected-only`）・`includedNodeIds`・`nodePositionsById`（未設定は `GraphNode.x/y` フォールバック）を保持し、エンティティ本体編集は全シートへ即時 SSOT 連動。`CaseRecord.workspaceSheets` / `activeWorkspaceSheetId` として `.shokoban-vault 1.0.0` 後方互換暗号化保存。 |
| **`REQ-184`** | `AC-10` | `D-37 Rev.1`, `U-24`, `App`, `AppShell` | 左サイドメニューの専門画面（`graph`/`timeline` 除く全専門画面）を `UiSheetTabBar` 縦区切り線 `│` 右側の「通常 Web ページタブ」としてセッション一時管理。視覚的明確差別化（左＝ソリッドカード＋上辺 2px カテゴリ色＋種別アイコン vs 右＝破線枠・淡色ドキュメント型＋選択時下線＋`×` 完全閉鎖ボタン）。同一画面再選択時は重複せず既存タブフォーカス、`×` 閉鎖時は左隣または直前のアクティブ永続シートへ復帰。 |
| **`REQ-185`** | `AC-11`, `AC-12` | `D-33 Rev.18`, `D-34 Rev.7`, `U-07 Rev.8`, `ModelessWindowContext`, `ModelessWindowHost`, `TimelinePersonOrgView` | `D-33.resolveModelessWindowLaunchPlacement`（`Result` 返却）により、`placement: 'canvas'`＋`originSheetId` 付与は `!isPageTabActive && activeSheetKind === 'relation-map' && !launchedFromWorkbenchWindow && activeSheetId.trim() !== ''` のときのみ許可。他 11 種シート・専門ページタブ・作業台窓内から開いた窓は必ず `placement: 'viewport'`（中間レイヤー `z=25`）として現在表示画面上へ即座に描画。時系列 `year`/`month`/`day` 粒度を SVG 軸目盛り・縦割りへ反映、カード／前提チップ選択ミニ操作バー＋ダブルクリック編集、`timeline-unplaced` `Result` エラーの `onNotifyMessage` 経由 `UiGlobalMessageDock` 通知、`actor-dossier` 人物編集・項目クリック編集を完備。 |
| **`REQ-186`** | `AC-13` | `U-18`, `U-20`, `U-25`, `U-06`, `U-07`, `U-08`, `U-14`, `AppShell`, `NodeGraphView` | `shokoban-canvas-dock-slot` 54px 空帯・25 ボタン展開フィルタ帯・時系列 11 ボタン行・`U-14` `top-bar` 常設説明帯・個別画面上部警告帯をすべて撤去。上部はスリム 1 行 `UiCommandBar`＋構造化 `UiDropdownMenu` / `UiPopoverPanel`、操作ヒントは右下 `UiHelpPopover`（`?`）へ統一。 |
| **`REQ-187`** | `AC-14` | `U-26`, `U-27`, `U-04`, `U-05`, `U-07`, `U-08`, `U-15`, `BacklinkInspectorPanel` | HTML カード（`UiSurfaceCard` / `UiListRow` / `U-04` / `U-15`）は `overflow-hidden min-w-0 [overflow-wrap:anywhere]`＋最大 2〜3 行省略＋`title` 全文ホバー。SVG 全図表（時系列レーン見出し・ガントバー・曖昧帯・イベントカード・組織図ノード/囲み枠・相関図・エゴネットワーク・エッジラベル）は `UiSvgClippedText`（一意 `<clipPath>`＋実幅推定省略 `…`＋`<title>` 全文ツールチップ）を適用し、60 文字超無空白タイトルでも右側 はみ出しゼロ。 |
| **`REQ-188`** | `AC-02`, `AC-15`, `AC-16` | 全 55 件影響インベントリ（新 11＋v2.5 移行 25＋v2.6 台帳 17＋対象外 2） | 第 1 弾（`v2.5`）で新設 11 基礎部品＋中核 25 ファイルを `[UI/FOUNDATION-ONLY]` 違反 0 件で即時ロック（残り 17 ファイル［15 専門画面＋`U-10`＋`MaskedSecretInput`］のみ明示移行台帳で管理し `v2.6` で全廃）。ライブ仮名 `maskText`（シート名・メッセージドック・カード・SVG 全文ツールチップ）、内部 ID 非露出、既存 180 要件（`REQ-001〜180`）非削除、自動検証 4 ゲート全緑を保証。 |

---

### 3. State Machine & Decision Tables（Step 2-B: 状態遷移・判定表）

#### 3.1 厳密 3 層空間シェル 9 段階 `WORKSPACE_LAYER_Z_INDEX` ＆ `UNIFIED_SHELL_LAYOUT` 契約表

| 層区分 | 正本キー | z-index | 互換エイリアス写像 | 空間不変条件 |
| :--- | :--- | :---: | :--- | :--- |
| **最背面** | `canvasBackLayer` | `10` | `canvasWorld`, `canvas` | フルビューポート（`h-dvh overflow-hidden`）、外側縦スクロールなし |
| **中間層 HUD** | `canvasMiddleHud` | `20` | `canvasAuxHud`, `canvasInlineHud`, `floatingHud`, `floatingHudSecondary` | `UiCommandBar`、`UiSheetTabBar`（`44px`）、右下ミニズーム群、選択ミニ操作バー |
| **中間層パネル** | `canvasMiddlePanel` | `25` | `modelessWindow`, `viewportWindows` | モーダレス窓（`MODELESS_BASE_Z_INDEX = 25`）、補助ドロワー、右 AI 相談 `UiDrawerPanel` |
| **中間層ポップオーバー** | `canvasMiddlePopover` | `28` | `floatingPopover`, `commandPopover` | 絞り込み・シート追加・コマンドバーメニュー（**常に最前面 3 要素の背面**） |
| **最前面 サイドバー** | `foregroundSidebar` | `35` | `sidebar` | 展開 `256px` / 収納 `56px`、`top: 52px..bottom: 0` |
| **最前面 メッセージ** | `foregroundMessageDock` | `38` | — | `top: 52px`、`left: sidebarInsetPx..right: 0`（最大高 `108px`・サイドバーと被りゼロ） |
| **最前面 グローバルメニュー** | `foregroundGlobalNav` | `40` | `globalNav` | 高さ `52px`・最上部全幅固定 |
| **最前面 グローバルポップオーバー** | `foregroundGlobalPopover` | `45` | `mobileDrawer`, `headerPopover`, `globalNavPopover` | グローバルメニュー配下のドロップダウン・モバイルドロワー |
| **最前面 モーダル** | `foregroundModal` | `50` | `modal` | 確認モーダル・ロック/プライバシーカバー・`UiModalDialog` |

#### 3.2 `D-33.resolveModelessWindowLaunchPlacement` 完全判定表（`Result<ModelessLaunchPlacementResolution>`）

| `requestedPlacement` | `isPageTabActive` | `activeSheetKind` | `activeSheetId` | `launchedFromWorkbenchWindow` | 期待返却（`Result`） |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `'canvas'` / `undefined` | `false` | `'relation-map'` | `'sheet-1'`（非空） | `false` | `ok: true`, `{ placement: 'canvas', originSheetId: 'sheet-1' }` |
| `'canvas'` / `undefined` | `false` | `'timeline-swimlane'` 他 11 種 | `'sheet-2'` | `false` | `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| `'canvas'` / `undefined` | `true` | `'relation-map'` | `'sheet-1'` | `false` | `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| `'canvas'` / `undefined` | `false` | `'relation-map'` | `'sheet-1'` | `true` | `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| `'canvas'` / `undefined` | `false` | `'relation-map'` | `null` / `''` / `'   '` | `false` | `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| `'viewport'` / `'dock-left'` / `'dock-right'` / `'dock-bottom'` | 任意 | 任意（妥当値 or `null`） | 任意 | 任意 | `ok: true`, `{ placement: requestedPlacement, originSheetId: null }` |
| 未知の文字列（例 `'floating'`） | 任意 | 任意 | 任意 | 任意 | `ok: false`, `code: 'INVALID_INPUT'` |
| 妥当値 | 任意 | 未知のシート種別（例 `'unknown-sheet'`） | 任意 | 任意 | `ok: false`, `code: 'INVALID_INPUT'` |

#### 3.3 `D-37`（`WorkspaceSheetEngine`）シート ＆ ページタブ状態遷移表

| 操作 | 事前条件 / 入力 | 期待結果（`Result`） |
| :--- | :--- | :--- |
| `createDefaultSheetState(nowIso)` | 妥当 ISO 時刻 | `ok: true`、`sheets.length === 1`、`id: 'sheet-default-relation'`、`sheetKind: 'relation-map'`、`title: '関係マップ'`、`order: 0`、`activeSheetId: 'sheet-default-relation'` |
| `normalizeSheetState(undefined / [], null, nowIso)` | 旧 Vault（未定義/空） | `ok: true`、自動で初期関係マップ 1 枚生成 |
| `normalizeSheetState(corruptedSheets, 'missing', nowIso)` | 重複 ID・未知種別・欠損 `order`・存在しない `activeSheetId` | 未知種別・重複 ID を除去し `order: 0..n-1` 再採番、`activeSheetId` を先頭有効シートへ安全補正（有効 0 件時は初期関係マップ 1 枚） |
| `addSheet(state, { id, sheetKind, nowIso })` | 既存に同名あり（例 `'関係マップ'` と `'関係マップ (2)'`） | `ok: true`、未使用最小連番 `'関係マップ (3)'` を決定論採番、末尾追加＋`order` 再採番＋新シートを `activeSheetId` に設定 |
| `duplicateSheet(state, { sourceSheetId, newSheetId, nowIso })` | 元シートに `nodePositionsById` / `includedNodeIds` / `timelineGranularity` 等あり | `ok: true`、元シート直後（`sourceIndex + 1`）へ挿入、`viewConfig` ディープコピー継承、タイトル `'${source.title} のコピー'`（衝突時 ` (2)` 等、60 文字以内クランプ）、`activeSheetId = newSheetId` |
| `deleteSheet(state, sheetId)` | `sheets.length >= 2`、削除対象がアクティブ | `ok: true`、残配列の `remaining[Math.min(deletedIndex, remaining.length - 1)].id` が新 `activeSheetId`、`order: 0..n-1` 再採番 |
| `deleteSheet(state, sheetId)` | `sheets.length === 1`（最後 1 枚） | `ok: false`, `code: 'INVARIANT_VIOLATION'` |
| `reorderSheets(state, fromIndex, toIndex, nowIso)` | `0 <= idx < len` の整数（`fromIndex === toIndex` 含む） | `ok: true`、移動後の順で `order: 0..n-1` 再採番（同一インデックス時は冪等に新参照コピー） |
| `setSheetNodePosition(state, sheetId, nodeId, coord, nowIso)` | 対象が `'relation-map'`、有限座標、非空 `nodeId` | `ok: true`、当該シートの `viewConfig.nodePositionsById[nodeId]` のみ更新（他シート非変更） |
| `resolveSheetNodePosition(sheet, nodeId, fallback)` | `nodePositionsById[nodeId]` あり / なし | 有限座標あり→シート固有座標、なし→`fallback`（`GraphNode.x/y`） |
| `openOrFocusPageTab(state, viewId, title, nowIso)` | `isSpecializedPageTabView(viewId) === true` | 未開→末尾追加＋アクティブ化、既開→重複生成せず既存タブへ `activePageViewId` フォーカス |
| `closePageTab(state, viewId)` | アクティブタブ閉鎖（index `i`） | 残りあり→`tabs[Math.max(0, i - 1)].viewId` へ遷移、残り 0 件→`activePageViewId: null`（直前永続シートへ復帰） |

#### 3.4 `U-23`（`UiGlobalMessageDock`）3 状態 ＆ サイドバー追従表

| `messages.length` | `mode` | `sidebarInsetPx` | 期待 DOM / 視覚振る舞い |
| :---: | :---: | :---: | :--- |
| `0` | 任意 | 任意 | 高さ `0`（非描画・余白占有ゼロ） |
| `>= 1` | `'hidden'` | 任意 | ドック本体非描画（グローバルメニュー側ボタンから再表示） |
| `>= 1` | `'collapsed'` | `256` / `56` / `0` | `style={{ left: sidebarInsetPx, zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock }}`、最新メッセージ 1 行省略＋`全 N 件` バッジ＋「展開」「非表示」ボタン（44px） |
| `1..10` | `'expanded'` | `256` / `56` / `0` | 最大高 `max-h-[108px]`（1〜3 行相当）＋`overflow-y-auto overscroll-contain`、全メッセージ（トーン色枠・仮名済本文・任意アクション CTA・個別閉じる）＋「折りたたみ」「非表示」「すべて閉じる」操作 |

---

### 4. Confirmation Test Matrix（Step 3: 仕様準拠 ＆ `AC-01〜AC-17` 1 対 1 テストマトリクス）

> 全 **62 件**の Confirmation ケース（`D37-C01〜C14`, `D33-C01〜C06`, `D34-C01〜C02`, `U17-C01〜C02`, `U18-C01〜C02`, `U19-C01`, `U20-C01`, `U21-C01〜C03`, `U22-C01〜C02`, `U23-C01〜C03`, `U24-C01〜C04`, `U25-C01〜C02`, `U26-C01〜C02`, `U27-C01〜C03`, `U04-C01`, `U06-C01〜C02`, `U07-C01〜C04`, `U08-C01〜C02`, `U09-C01`, `U11-C01`, `U14-C01〜C02`, `U15-C01`, `V25-C01〜C09`）で `AC-01`〜`AC-17` を 100% 網羅する。

#### 4.1 ドメイン純粋エンジン（`D-37` / `D-33 Rev.18` / `D-34 Rev.7`）

| Case ID | 対応 AC | 対象部品 | テスト内容（Confirmation） | 期待結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`D37-C01`** | `AC-06` | `D-37` | `listSheetKindCatalog()` と `getSheetKindDescriptor(kind)` を全 12 種に対して検証 | 関係 1・時系列 5・人物組織 5・争点 1 の計 12 種が固定順で取得でき、`isGraphicalCanvas` が 6 種 `true` / 6 種 `false` |
| **`D37-C02`** | `AC-06`, `AC-09` | `D-37` | `createDefaultSheetState('2026-12-29T00:00:00.000Z')` 実行 | 初期 1 枚（`id: 'sheet-default-relation'`, `sheetKind: 'relation-map'`, `title: '関係マップ'`, `order: 0`）を返却 |
| **`D37-C03`** | `AC-09` | `D-37` | `normalizeSheetState(undefined, undefined, nowIso)` および空配列 `[]` を実行（旧 `.shokoban-vault 1.0.0` 後方互換） | 無エラーで初期 `関係マップ` 1 枚へマイグレーション |
| **`D37-C04`** | `AC-06` | `D-37` | `addSheet` で全 12 種および同一種別（`relation-map` 3 枚、`timeline-swimlane` 2 枚）を連続追加 | 同種複数枚作成が成功し、省略タイトルは `'関係マップ'`, `'関係マップ (2)'`, `'関係マップ (3)'` と未使用最小連番採番、`activeSheetId` が最新追加シートへ移動 |
| **`D37-C05`** | `AC-06`, `AC-08` | `D-37` | `'関係マップ (2)'` を削除後に `addSheet` でタイトル省略追加 | 未使用最小整数 `(2)` が再利用される決定論採番 |
| **`D37-C06`** | `AC-08`, `AC-17` | `D-37` | `duplicateSheet` で `nodeScopeMode: 'selected-only'`, `includedNodeIds`, `nodePositionsById`, `timelineGranularity` を持つシートを複製 | 元シート直後（`sourceIndex + 1`）へ挿入、`viewConfig` がディープコピー継承（元と参照独立）、タイトル `'${source.title} のコピー'`、`order` 再採番 |
| **`D37-C07`** | `AC-08` | `D-37` | `renameSheet` で前後空白付きタイトル `'  未払賃金マップ  '` を設定 | トリム後 `'未払賃金マップ'` へ更新、`updatedAtIso` のみ更新 |
| **`D37-C08`** | `AC-08` | `D-37` | `reorderSheets(state, 0, 2, nowIso)` および `reorderSheets(state, 1, 1, nowIso)` を実行 | 3 枚の並び順が移動し `order: 0, 1, 2` に連番再採番；同一インデックスは冪等コピー返却 |
| **`D37-C09`** | `AC-08` | `D-37` | 3 枚シートから先頭・中間・末尾のアクティブシートをそれぞれ `deleteSheet` | 残配列に対し `remaining[Math.min(deletedIndex, remaining.length - 1)].id` が新 `activeSheetId`、`order` 再採番 |
| **`D37-C10`** | `AC-06`, `AC-17` | `D-37` | `updateSheetViewConfig` で `nodeScopeMode: 'selected-only'`・`includedNodeIds`・`timelineGranularity: 'day'`・`timelineZoomRange: { startRatio: 0.2, endRatio: 0.8 }`・`focusActorId`・`claimsAdmissionFilter` を更新 | 指定シートの `viewConfig` のみ部分マージ更新され、他シートの `viewConfig` に一切波及しない |
| **`D37-C11`** | `AC-17` | `D-37` | `setSheetNodePosition` と `resolveSheetNodePosition` を 2 枚の `relation-map` シートで検証 | シート 2 の座標変更がシート 1 に影響せず、未設定ノードは `fallbackCoord`（`GraphNode.x/y`）へフォールバック |
| **`D37-C12`** | `AC-10` | `D-37` | `isSpecializedPageTabView` で全 `UnifiedShellViewId` を判定 | `graph` と `timeline` のみ `false`、`evidence`/`payments`/`law-ai`/`output`/`workspace-*`/`cross-*`/`global-*`/`help-*`/`overview`/`guest-share` はすべて `true` |
| **`D37-C13`** | `AC-10` | `D-37` | `openOrFocusPageTab` で `evidence` → `payments` → `evidence`（再選択）を実行 | 2 タブ構成を維持（重複生成ゼロ）、再選択時に `activePageViewId === 'evidence'` へフォーカス復帰 |
| **`D37-C14`** | `AC-10` | `D-37` | `reorderPageTabs`・`clearActivePageTab`・`closePageTab`（末尾閉鎖→左隣、最後 1 枚閉鎖→`null`）を実行 | 右ゾーン内並び替え・アクティブ解除（一覧維持）・閉鎖後の左隣／`null`（直前永続シート復帰）が決定論動作 |
| **`D33-C01`** | `AC-03` | `D-33` | `WORKSPACE_LAYER_Z_INDEX` の 9 段階正規キーと全互換エイリアスを検証 | `canvasBackLayer(10) < canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28) < foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)` 厳密単調増加、`MODELESS_BASE_Z_INDEX === 25` |
| **`D33-C02`** | `AC-03`, `AC-04` | `D-33` | `UNIFIED_SHELL_LAYOUT` の新規契約定数を検証 | `headerHeightPx === 52`, `sidebarExpandedWidthPx === 256`, `sidebarCollapsedWidthPx === 56`, `sheetTabBarHeightPx === 44`, `messageDockMaxHeightPx === 108`, `minTouchTargetPx === 44` |
| **`D33-C03`** | `AC-11`, `AC-17` | `D-33` | `resolveModelessWindowLaunchPlacement` を `isPageTabActive: false, activeSheetKind: 'relation-map', activeSheetId: 'sheet-1', launchedFromWorkbenchWindow: false` で呼出 | `ok: true`, `{ placement: 'canvas', originSheetId: 'sheet-1' }` |
| **`D33-C04`** | `AC-11` | `D-33` | `resolveModelessWindowLaunchPlacement` を `relation-map` 以外の全 11 種シートそれぞれで `requestedPlacement: 'canvas'` 呼出 | 全 11 種すべて `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| **`D33-C05`** | `AC-11` | `D-33` | `resolveModelessWindowLaunchPlacement` を `isPageTabActive: true` または `launchedFromWorkbenchWindow: true` で呼出 | いずれも `ok: true`, `{ placement: 'viewport', originSheetId: null }` |
| **`D33-C06`** | `AC-11` | `D-33` | `resolveModelessWindowLaunchPlacement` を明示的 `dock-left` / `dock-right` / `dock-bottom` / `viewport` 指定で呼出 | 指定配置をそのまま返し `originSheetId: null`；`openCanvasModelessWindow` が `originSheetId` をインスタンスへ保持 |
| **`D34-C01`** | `AC-12` | `D-34` | `computeGraphicalTimelineLayout`（`Rev.7`）を `axisMode: 'calendar'` データに対し `granularity: 'year'` / `'month'` / `'day'` の 3 粒度で実行 | 軸目盛り `axisTicks` の粒度・ラベル形式（`year`: `YYYY年`、`month`: `YYYY年M月`、`day`: `M/D` または `YYYY/M/D`）および目盛り間隔が 3 粒度ごとに決定論的かつ明確に変化して出力される |
| **`D34-C02`** | `AC-12` | `D-34` | 暦日 0 件・相対順序のみデータに対して 3 粒度で `computeGraphicalTimelineLayout` を実行 | 相対順序軸（`axisMode: 'relative-order'`）を維持しクラッシュゼロで描画可能 |

#### 4.2 新設基礎 UI コンポーネント層（`U-17〜U-27`）

| Case ID | 対応 AC | 対象部品 | テスト内容（Confirmation） | 期待結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`U17-C01`** | `AC-01` | `U-17` | `UiButton` 全 5 variant × 3 size・`active`・`leadingIcon`/`trailingIcon`・`onClick` 描画 | `min-h-[44px]` 保証、`rounded-full` ゼロ、`aria-pressed` 反映、`onClick` 1 回発火 |
| **`U17-C02`** | `AC-01` | `U-17` | `UiIconButton` 必須 `ariaLabel`・`badgeCount`・`active`・`onClick` 描画 | `aria-label` 設定、44px タッチ領域、バッジ件数表示、`onClick` 発火 |
| **`U18-C01`** | `AC-01`, `AC-13` | `U-18` | `UiDropdownMenu`（`layer: 'middle'` vs `'foreground'`）展開・グループ見出し・説明文・チェック印・項目選択・Esc/バックドロップ閉じ | 中間層 `z=28` / 最前面 `z=45` 適用、選択で `onSelect` 発火＋自動閉鎖（`closeOnSelect: false` 時は開維持）、Esc・バックドロップで閉鎖 |
| **`U18-C02`** | `AC-01`, `AC-13` | `U-18` | `UiPopoverPanel`（制御 `open` / `onOpenChange`）の開閉・タイトル・`headerActions`・`overscroll-contain`・Esc 閉じ | `max-h-[70dvh]` / `overscroll-contain` 適用、閉じるボタン・バックドロップ・Esc で `onOpenChange(false)` |
| **`U19-C01`** | `AC-01` | `U-19` | `UiSegmentedTabs`（`underline` / `segmented`）クリック・`ArrowRight`/`ArrowLeft` キーボード移動 | `role="tablist"` / `role="tab"` / `aria-selected` 正確付与、矢印キーで次/前有効タブへ `onChange` 発火、`min-h-[44px]` |
| **`U20-C01`** | `AC-01`, `AC-13` | `U-20` | `UiCommandBar` の `leadingSlot` / `centerSlot` / `trailingSlot` と z-index | 1 行スリム構造で `WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud`（`20`）適用、`role="toolbar"`＋`aria-label` 付与 |
| **`U21-C01`** | `AC-01` | `U-21` | `UiTextField` ＆ `UiTextArea` の値変更・ラベル・`helperText`・`error`・`aria-invalid`・44px 領域 | `onChange` へ文字列直送、`error` 時に `aria-invalid="true"`＋エラー文言表示、`min-h-[44px]` |
| **`U21-C02`** | `AC-01` | `U-21` | `UiSelect` に正本 `CatalogOption<T>[]` および `optionGroups` を渡して値変更 | 型安全 `onChange(nextValue)` 発火（カタログ値のみ返却）、44px 領域 |
| **`U21-C03`** | `AC-01` | `U-21` | `UiToggle`（`checkbox` / `switch`）の切替・説明文・ラベル紐づけ | クリックで `onChange(!checked)`、`switch` 時 `role="switch"`＋`aria-checked` 正確付与 |
| **`U22-C01`** | `AC-01`, `AC-03` | `U-22` | `UiModalDialog` の `open: true` 描画・`foregroundModal(50)`・Esc/閉じる/バックドロップクリック | `role="dialog"` / `aria-modal="true"` / `zIndex: 50`、`onClose` 発火 |
| **`U22-C02`** | `AC-01`, `AC-03`, `AC-05` | `U-22` | `UiDrawerPanel`（`left` / `right` / `bottom`）の `canvasMiddlePanel(25)`・`overscroll-contain`・閉じる動作 | `zIndex: 25`（最前面 3 要素の背面）、内部スクロール領域に `overscroll-contain` 付与 |
| **`U23-C01`** | `AC-04` | `U-23` | `UiGlobalMessageDock` の `expanded` モード（1〜3 件・アクション CTA・個別閉じる・すべて閉じる） | `zIndex: 38`、`style.left === '256px'`、`max-h-[108px]`＋`overflow-y-auto overscroll-contain`、CTA・閉じるコールバック発火 |
| **`U23-C02`** | `AC-04` | `U-23` | `UiGlobalMessageDock` のサイドバー開閉追従（`sidebarInsetPx: 256` → `56` → `0`） | 再描画ごとに `left` オフセットが `256px` → `56px` → `0px` へ即時追従しサイドバー被りゼロ |
| **`U23-C03`** | `AC-04` | `U-23` | `UiGlobalMessageDock` の 3 状態遷移（`expanded` → `collapsed`［1 行サマリ＋全 N 件］→ `hidden`［非描画］） | `onChangeMode('collapsed')` / `onChangeMode('hidden')` / `onChangeMode('expanded')` 発火、`hidden` 時 DOM 高さ 0 |
| **`U24-C01`** | `AC-06`, `AC-08` | `U-24` | `UiSheetTabBar` 左ゾーン描画（12 種アイコン・上辺 2px カテゴリ色・`formatSheetTitle` 経由表示・`＋` 追加メニュー全 12 種） | `zIndex: 20`、`min-h-[44px]`、`＋` から任意 12 種選択で `onAddSheet(kind)` 発火 |
| **`U24-C02`** | `AC-08` | `U-24` | `UiSheetTabBar` ダブルクリック改名・`⋯` メニュー（改名/複製/左へ移動/右へ移動/削除） | Enter 確定で `onRenameSheet`、複製で `onDuplicateSheet`、左右移動で `onReorderSheets`、削除で `onDeleteSheet` 発火 |
| **`U24-C03`** | `AC-08` | `U-24` | `UiSheetTabBar` のドラッグ＆ドロップ並び替え（左ゾーンシート間・右ゾーンページタブ間） | `dragStart` → `dragOver` → `drop` で正規の `(fromIndex, toIndex)` を `onReorderSheets` / `onReorderPageTabs` へ通知 |
| **`U24-C04`** | `AC-10` | `U-24` | `UiSheetTabBar` 右ゾーン（一時専門 Web ページタブ）：縦区切り線 `│`・破線淡色ドキュメント型・選択時下線・`×` 完全閉鎖 | `openPageTabs` あり時に縦区切り線＋破線タブを描画、`×` クリックで `onClosePageTab(viewId)` 発火（選択イベント伝播なし）、`openPageTabs` 空時は区切り線と右ゾーン非表示 |
| **`U25-C01`** | `AC-01`, `AC-13` | `U-25` | `UiNoticeBanner`（4 トーン・CTA・閉じる）＆ `UiEmptyState`（タイトル・説明・複数 CTA） | 全ボタン 44px、ゼロピル、各 CTA クリックで正規コールバック発火 |
| **`U25-C02`** | `AC-01`, `AC-13` | `U-25` | `UiHelpPopover` の初期閉鎖・`?` クリック展開・ヒント一覧描画・Esc 閉じ | 初期状態でヒント本文は DOM 非表示（常設説明帯ゼロ）、`?` 押下時のみ開く |
| **`U26-C01`** | `AC-01`, `AC-14` | `U-26` | `UiSurfaceCard` の `overflow-hidden min-w-0`・選択/強調/クリック/ダブルクリック | 外枠に `overflow-hidden` と `min-w-0` 適用、`rounded-full`/`border-l-4` なし、操作発火 |
| **`U26-C02`** | `AC-01`, `AC-14` | `U-26` | `UiListRow` の 3 スロット（`leadingSlot`/`contentSlot`/`trailingSlot`）＋長文保護 | 本文コンテナに `min-w-0 flex-1 overflow-hidden` 適用、右端アクションが押し出されない |
| **`U27-C01`** | `AC-01` | `U-27` | `UiBadge` 全 6 トーン描画 | ゼロピル（`rounded-full` 不使用・`rounded` 等角丸矩形）、テーマトークン適用 |
| **`U27-C02`** | `AC-14` | `U-27` | `truncateSvgTextToWidth(text, maxWidthPx, fontSizePx)` 純粋関数を日本語全角・半角 ASCII・混在長文で検証 | 幅内テキストは無変換、超過テキストは安全幅内に収まり末尾 `…` 付与 |
| **`U27-C03`** | `AC-14` | `U-27` | `UiSvgClippedText` を `<svg>` 内で描画 | 一意 ID の `<clipPath><rect width={maxWidthPx} .../></clipPath>`、`clipPath="url(#...)"`、省略後テキスト、および `<title>` に全文を格納 |

#### 4.3 既存純粋 UI 部品改定（`U-04` / `U-06` / `U-07` / `U-08` / `U-09` / `U-11` / `U-14` / `U-15`）

| Case ID | 対応 AC | 対象部品 | テスト内容（Confirmation） | 期待結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`U04-C01`** | `AC-14` | `U-04` | `CanvasNodeCardAndOnNodeMenu` に 60 文字超無空白日本語＆長大 URL タイトルを投入 | `UiSurfaceCard` 外枠（`overflow-hidden min-w-0`）＋`U-15` 折り返し省略＋ホバー `title` 全文、オンノードメニューが `UiIconButton` で構成され生 `<button>` なし |
| **`U06-C01`** | `AC-13`, `AC-17` | `U-06` | `CanvasDualFilterBar`（`layoutMode: 'popover'`）のコンパクト「絞り込み (N)」トリガー展開 | 常時 25 ボタン展開が存在せず、`UiPopoverPanel` 内に 11 ノード種別・12 関係線・案 A 人物表示・検索が整然と収容 |
| **`U06-C02`** | `AC-17` | `U-06` | `CanvasDualFilterBar` で `nodeScopeMode` を `'all-filtered'` → `'selected-only'` へ切替しノードピッカーで選択/全選択/全解除 | `onChangeNodeScopeMode('selected-only')`、`onToggleIncludedNodeId(nodeId)`、`onSetAllIncludedNodeIds(...)` が正規発火 |
| **`U07-C01`** | `AC-06`, `AC-13` | `U-07` | `TimelinePerspectiveView` を 4 種 `activeSheetKind`（`timeline-swimlane` / `timeline-vertical` / `timeline-list` / `timeline-unplaced`）それぞれで描画 | 各シート専任表示され、旧 3 モード切替バー・11 ボタン種別横並び・下部未設定トレイ直列積み・上部説明帯が存在しない |
| **`U07-C02`** | `AC-12` | `U-07` | `timeline-swimlane` / `timeline-vertical` で `granularity`（年/月/日）を切替 | `onChangeGranularity` 発火、および `graphicalLayout.axisTicks` が SVG 軸目盛りへ描画される |
| **`U07-C03`** | `AC-12` | `U-07` | `timeline-swimlane` / `timeline-vertical` でイベントカードおよび前提チップをシングルクリック／ダブルクリック | シングルクリックで `onSelectItem`＋選択中ミニ操作バー（タイトル・日時・`編集`・`関連図で表示`）表示、ダブルクリックで即 `onEditItem` 発火 |
| **`U07-C04`** | `AC-12`, `AC-14` | `U-07` | `timeline-unplaced` で相対時期設定成功＆失敗、および長文タイトル SVG 描画 | 失敗（`{ ok: false, error }`）時に `onNotifyMessage('error', ...)` 発火；レーン見出し・ガントバー・曖昧帯・カードすべてに `UiSvgClippedText`（`<clipPath>`＋`<title>`）適用 |
| **`U08-C01`** | `AC-06`, `AC-13` | `U-08` | `ActorRelationPerspectiveView` を 4 種 `activeSheetKind`（`actor-org-chart` / `actor-sociogram` / `actor-ego-network` / `actor-heatmap`）それぞれで描画 | 専任描画＋内部 4 モード切替バー廃止＋組織図 4 形式出力（SVG/PNG/PDF/Mermaid）1 回発火維持 |
| **`U08-C02`** | `AC-14` | `U-08` | `actor-org-chart` / `actor-sociogram` / `actor-ego-network` に 60 文字超の人物名・法人名・役割を投入 | 全 SVG テキストに `UiSvgClippedText` 適用（`<clipPath>`＋`<title>`）、組織図 `▾` 折りたたみボタンとテキスト幅領域が非重複 |
| **`U09-C01`** | `AC-06`, `AC-13`, `AC-14` | `U-09` | `ClaimsMatrixPerspectiveView` のフルハイト独立スクロール・1 行 `UiCommandBar`・片側 0 件 CTA・長文折り返し | 基礎部品のみで構成され、既存認否・対立追加・裏付け紐づけ・片側 0 件 CTA すべて正常発火 |
| **`U11-C01`** | `AC-03`, `AC-14` | `U-11` | `UnifiedModelessWindowFrame` のヘッダー操作（配置切替 `UiDropdownMenu`・最小化/最大化/閉じる `UiIconButton`）と長文タイトル省略 | 中間レイヤー `z=25` 基準、ヘッダーボタン生 `<button>` ゼロ、長文タイトル省略保証 |
| **`U14-C01`** | `AC-05`, `AC-13` | `U-14` | `UnifiedInteractiveCanvasViewport` 描画確認（右下フローティングミニ操作群＋`?` `UiHelpPopover`） | `top-bar` 説明帯およびホイール切替 `<select>` が DOM 上に一切存在せず、右下ミニ操作群（ズーム −/100%/＋・全体表示・手のひら・`?`）が描画 |
| **`U14-C02`** | `AC-05` | `U-14` | `UnifiedInteractiveCanvasViewport` のホイール操作（通常ホイール＝ズーム、Shift+ホイール＝水平移動、オーバーレイ/モーダレス窓内ホイール＝ネイティブスクロール） | キャンバス上ホイールはズーム、`Alt+ホイール` 専用ページスクロール分岐は存在しない |
| **`U15-C01`** | `AC-14` | `U-15` | `HumanFirstEntityTitle`（`inline`/`stacked`/`compact`）に 60 文字超無空白タイトルを投入 | `min-w-0 max-w-full overflow-hidden [overflow-wrap:anywhere]`＋`line-clamp-2`/`line-clamp-3`/`truncate`＋`title` 全文ホバー付与 |

#### 4.4 システム結合・永続化・アーキテクチャ強制（`V25-C01〜C09`）

| Case ID | 対応 AC | 対象範囲 | テスト内容（Confirmation） | 期待結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`V25-C01`** | `AC-03`, `AC-04`, `AC-05` | `AppShell` | 3 層空間シェル描画確認：グローバルメニュー（`z=40`）・左サイドメニュー（`z=35`）・`UiGlobalMessageDock`（`z=38`・サイドバー開閉 `256px⇄56px` 追従）・`UiSheetTabBar`（`z=20`）・外側 `h-dvh overflow-hidden`・`shokoban-canvas-dock-slot` 撤去 | サイドバー被りゼロ、3 状態切替、グローバルメニュー右端トグル再表示、54px 空ドック帯 DOM 0 件 |
| **`V25-C02`** | `AC-06`, `AC-07`, `AC-08` | `App` + `NodeGraphView` + `useCaseStore` | 初期 `関係マップ` 1 枚から `timeline-swimlane`・2 枚目 `relation-map`・`actor-dossier` を追加・改名・D&D 並び替えし、1 枚目で出来事を編集後に他シートへ切替 | 全シートへ最新タイトルが即時 SSOT 反映、順序・名称・各シート設定が独立保持 |
| **`V25-C03`** | `AC-09` | `CaseRecord` + Vault 暗号化/復号（`D-04`/`B-16` 互換） | `workspaceSheets` あり事案の保存・再読込復元、および `workspaceSheets` 未定義の旧 `.shokoban-vault 1.0.0` レコード読込 | 新形式は完全復元、旧形式は無エラーで初期 `関係マップ` 1 枚へ自動正規化 |
| **`V25-C04`** | `AC-10` | `App` + `AppShell` + `UiSheetTabBar` | 左サイドメニューから「証跡・文書・チャット」「金銭・損害精算」を開く→重複クリックでフォーカス復帰→`×` で閉鎖 | 縦区切り線右側に破線ページタブとして開閉、閉鎖で直前のアクティブシートへ復帰、サイドバー旧 `timeline` クリックは重複ページではなく時系列シートへ遷移 |
| **`V25-C05`** | `AC-11` | `ModelessWindowContext` + `ModelessWindowHost` + `NodeGraphView` | `timeline-swimlane` / `timeline-unplaced` / `timeline-deadlines` / `actor-dossier` / 専門ページタブ / 作業台窓内から「編集」「追加」を実行 | すべて `placement: 'viewport'`（中間レイヤー `z=25`）として即座に現在画面上へ描画され、`relation-map` 裏側へ飛ばない |
| **`V25-C06`** | `AC-17` | `NodeGraphView` + `ModelessWindowHost` | `relation-map` 2 枚作成：2 枚目を `selected-only`（2 ノード）にし座標移動、さらに 1 枚目で `canvas` 配置モーダレス窓を開く | 2 枚目の移動が 1 枚目の座標・表示ノードに影響せず、`canvas` 窓は生成元 `originSheetId` のシート表示時のみキャンバス上に描画 |
| **`V25-C07`** | `AC-12` | `TimelinePersonOrgView`（`actor-dossier` / `timeline-deadlines`） | `actor-dossier` シートで人物マスタの「編集」ボタンと人物別ドシエ項目クリックを実行 | `actor-editor` および統一ジャンプ（`entity-full-editor` 等）が現在画面の中間レイヤーで即座に開く |
| **`V25-C08`** | `AC-15` | ライブ仮名保護 ＆ 内部 ID ガード | ライブ仮名モード ON でユーザー実名入りシート名・`UiGlobalMessageDock` メッセージ・ノードカード・SVG `<title>` を描画 | 全箇所で `maskText` が適用され実名 0 件、UI 可視文字列に `REQ-`/`U-`/`D-` 等の内部 ID が 0 件 |
| **`V25-C09`** | `AC-02`, `AC-16` | `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]`）＆ 既存全機能回帰 | L1 改定後の `check-architecture.mjs` を実行（移行済中核 25 ファイル＋新設 11 基礎部品＋移行台帳 17 ファイル）、および既存 `REQ-001〜180` 機能到達性・既存テスト非削除を検証 | `[UI/FOUNDATION-ONLY]` 違反 0 件で通過、移行済ファイルへ生 `<button>` 等を 1 件入れた仮想検査で確実にエラー検知、既存全テスト 100% 維持 |

---

### 5. Missing Requirements & Explicit Assumptions（Step 4: 不足要件・前提の棚卸し）

- **Missing Requirements（ブロック事項）**: **0 件**（Phase 0A・Phase 0B・Phase 0C および Phase 1→Phase 2→Phase 3→Phase 2 再監査で全 89 部品・全 17 AC・全 10 UXJ・全 55 画面インベントリ・L1 改定許可・案 2 細部まで完全に確定済み）。
- **Explicit Assumptions（明示的前提）**:
  1. `scripts/check-architecture.mjs` の `[UI/FOUNDATION-ONLY]` ルールおよび `docs/norms/ENGINEERING_PRINCIPLES.md` の L1 改定は、ユーザー明示許可に基づき **Phase 6（Green）** にて反映し（Phase 4A・Phase 4B・Phase 4C・Phase 5 では L1 ファイルを編集しない）、`v2.6` 移行予定の 17 ファイル（15 専門画面＋`EgovCachedLawsPanel`＋`MaskedSecretInput`）のみをコードコメント付き明示的移行台帳 `UI_FOUNDATION_STAGE1_ALLOWLIST` へ列挙する。
  2. `Alt+ホイール` はユーザー明示取消済みのため、仕様・テスト・実装のいずれにも導入しない（むしろ Phase 4B Falsification にて誤混入ゼロを検証する）。
  3. ドラッグ＆ドロップ並び替えは jsdom 上での HTML5 DragEvent（`dragStart` / `dragOver` / `drop`）およびアクセシブルなキーボード/メニュー操作（左へ移動・右へ移動）の両系統で決定論検証可能とする。

---

## Stage B（Phase 4B: Black-Box Falsification テスト設計）: 仕様の破壊と境界検証

> **担当ペルソナ**: 敵対的テスター（Adversarial Tester — 実装コードを一切見ず、契約の境界・不変条件・セキュリティ・暗黙補完の穴を攻撃する）  
> **編集境界**: 本フェーズではテスト設計書（`G-08`）のみを追記し、`*.test.ts(x)` およびプロダクションコードは一切作成・編集しない。  
> **外部コンテキスト除外原則（`TEST_GENERATION_GUIDE.md §2 Step 4`）**: 権限判定・仮名変換本体（`D-19`）・シート永続化 IO（`O-02`/`O-07`）・モーダレス窓表示可否判定（`D-33`）等の外部コンテキストはオーケストレータ／結合層（`V25-F*`）でのみ検証し、純粋部品（`D-37` / `U-17〜U-27` / 既存純粋 `U-xx`）の単体破壊テストへ外部判断ロジックの重複検証を混入させない。

### 6. Edge Cases & Failure Scenarios（11 項目エッジケース全数監査）

| # | 監査軸（`TEST_GENERATION_GUIDE.md §3`） | 本 v2.5 における具体的攻撃対象・破壊シナリオ | 対応 Falsification Case ID |
| :-: | :--- | :--- | :--- |
| **1** | **Null / Empty / Blank** | 空白のみシート名 `'   '`・空 `id`/`nodeId`/`title`・空 `messages: []`・`openPageTabs: []`・`sheets` が `null`/`undefined`/空配列・`activeSheetId: null`/空文字・`availableNodesForPicker: []`・`UiSvgClippedText` 空文字列 `''` | `D37-F01`, `D37-F02`, `D33-F02`, `U21-F01`, `U23-F01`, `U24-F01`, `U27-F01`, `U06-F01` |
| **2** | **最小値 / 最大値 / 範囲外** | シート上限 64 枚到達後の 65 枚目追加/複製、シート名 60 文字境界（60 OK / 61 NG）、`reorderSheets`/`reorderPageTabs` の負数・`>= length`・小数 `1.5`・`NaN`、`timelineZoomRange`（`startRatio < 0` / `endRatio > 1` / `startRatio >= endRatio` / `NaN`）、非有限座標（`NaN` / `Infinity` / `-Infinity`）、`UiSvgClippedText` の `maxWidthPx <= 0`・`fontSizePx <= 0`・極狭幅（`10px`）、`sidebarInsetPx < 0` | `D37-F03`, `D37-F04`, `D37-F05`, `D37-F06`, `D33-F01`, `U23-F02`, `U27-F02` |
| **3** | **フォーマット / 文字コード / ロケール** | 不正 ISO 時刻（`'not-a-date'` / `''`）、60 文字超の空白なし日本語連続文字列、120 文字超の無空白長大 URL、絵文字・サロゲートペア含むタイトルでの 60 文字クランプ・SVG 幅省略、前後全角/半角空白付きシート名トリム | `D37-F07`, `U27-F03`, `U04-F01`, `U15-F01`, `V25-F04` |
| **4** | **重複 / 一意性制約違反** | `addSheet`/`duplicateSheet` での既存重複 `id` 投入、`normalizeSheetState` へ重複 `id` 配列＆未知 `sheetKind` 混入、`openOrFocusPageTab` への同一 `viewId` 連打、`includedNodeIds` 重複登録 | `D37-F08`, `D37-F09`, `U24-F02` |
| **5** | **競合 / 非同期・再描画・異ゾーン D&D** | 左ゾーン（永続シート）を右ゾーン（専門ページタブ）へドロップ／逆方向ドロップする跨ぎ D&D の遮断、改名編集中に Escape 押下で元名ロールバック、`UiDropdownMenu` 開中に外部再描画・無効化切替、シート切替時の `canvas` 配置モーダレス窓の誤露出防止 | `U24-F03`, `U18-F01`, `V25-F01`, `V25-F02` |
| **6** | **リトライ / 部分失敗 / 外部障害** | `timeline-unplaced` の `onSetTemporalExpression` が同期 `{ ok: false, error }` または非同期 `Promise.resolve({ ok: false, error })` または rejected Promise を返した際に例外クラッシュせず `onNotifyMessage('error', ...)` へ必ず可視通知すること | `U07-F01`, `U07-F02`, `V25-F03` |
| **7** | **ロールバック / イミュータビリティ / 状態不変条件** | `Object.freeze` 済みの `WorkspaceSheetCollectionState` / `OpenPageTabCollectionState` / `viewConfig` / `nodePositionsById` を `D-37` 全更新メソッドへ渡しても破壊的変更が 0 回であること；`duplicateSheet` 後に複製側の `nodePositionsById` を書き換えても元シートへ波及しないこと；`relation-map` 以外への `setSheetNodePosition` を `INVARIANT_VIOLATION` 拒否；最後 1 枚 `deleteSheet` を `INVARIANT_VIOLATION` 拒否 | `D37-F10`, `D37-F11`, `D37-F12` |
| **8** | **外部依存隔離（純粋性不変条件）** | `src/components/primitives/*.tsx` 全 11 ファイルおよび `src/domain/graph/workspaceSheetEngine.ts` に `window.` / `document.` / `localStorage` / `Date.now()` / `new Date()` / `Math.random()` / `adapters/` / `store/` の直接参照が 0 件であること | `V25-F05` |
| **9** | **権限 / 無効 / 最後 1 枚保護 / 読取専用** | `disabled` / `loading` 状態の `UiButton`・`UiIconButton`・`UiDropdownMenuItem`・`UiSegmentedTabOption`・`UiToggle` をクリック・キーボード押下してもコールバック発火 0 回；最後 1 枚の永続シートで `UiSheetTabBar` の削除操作が無効化＋`onDeleteSheet` 0 回；`dismissible: false` メッセージに閉じるボタン非表示；`UiModalDialog` の `closeOnBackdropClick: false` でバックドロップクリック無視 | `U17-F01`, `U18-F02`, `U19-F01`, `U21-F02`, `U22-F01`, `U23-F03`, `U24-F04` |
| **10** | **大容量 / オーバーフロー / クランプ** | 最大 64 枚シート時の 65 枚目拒否、58 文字タイトルの `duplicateSheet` で ` のコピー`（4 文字）＋` (2)` 付加時に 60 文字上限へ安全クランプ（文字化け・上限超過ゼロ）、メッセージ 12 件同時投入時の `UiGlobalMessageDock` `max-h-[108px]` 維持、100 ノードの `relation-map` `selected-only` ピッカー検索＆長文折り返し | `D37-F03`, `D37-F07`, `U23-F02`, `U06-F02` |
| **11** | **セキュリティ / 規約不変条件 / `security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃非回帰 / `Alt+ホイール` 非混入** | XSS 文字列 `<img src=x onerror=alert(1)>` をシート名・メッセージ本文・ノードタイトル・SVG テキストへ投入してもプレーンテキストとして安全エスケープ描画（`dangerouslySetInnerHTML` 0 件）；ライブ仮名 ON でシート名・メッセージドック・ノードカード・SVG `<title>` に実名漏洩 0 件；`CaseRecord.workspaceSheets` / `activeWorkspaceSheetId` は必ず `CK` 暗号化チャンクペイロード内のみへ格納し Firestore 外殻平文露出・`hasOnly()`/`firestore.rules`/`750,000` バイト暗号文境界/Dirty Dozen 12 攻撃回帰が 0 件；`rounded-full` / `border-l-4` / 生 HEX / 生 Tailwind `z-*` / `window.alert` / 内部 ID 露出 0 件；**`Alt+ホイール` によるページスクロール制限コードが `D-33` / `U-14` / 全 UI に一切存在しないこと** | `U14-F01`, `D33-F03`, `V25-F06`, `V25-F07`, `V25-F08`, `V25-F09` |

---

### 7. Black-Box Falsification Test Matrix（敵対的破壊テストケース一覧）

> 全 **45 件**の Black-Box Falsification ケース（`D37-F01〜F12`, `D33-F01〜F05`, `U17-F01〜U27-F03`, `U04/06/07/08/11/14/15-F*`, `V25-F01〜F09`）を定義する。

#### 7.1 ドメイン純粋エンジン破壊ケース（`D-37` / `D-33 Rev.18`）

| Case ID | 監査軸 | 対象 | 破壊テスト入力・攻撃シナリオ | 期待される防御結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`D37-F01`** | #1 | `D-37` | `renameSheet` に `''`, `'   '`, `'\t\n'` を投入；`addSheet` に `id: '  '` または `title: '   '` を投入；`setSheetNodePosition` に `nodeId: ' '` を投入 | すべて `ok: false`, `code: 'INVALID_INPUT'`（サイレント補完禁止） |
| **`D37-F02`** | #1 | `D-37` | `openOrFocusPageTab` へ `viewId: 'graph'` / `'timeline'`、または空白 `title: '  '` を投入；`closePageTab` / `selectSheet` / `deleteSheet` / `duplicateSheet` / `renameSheet` / `updateSheetViewConfig` へ存在しない ID を投入 | 非専門ページ・空白タイトルは `INVALID_INPUT`、不存在 ID は `NOT_FOUND` |
| **`D37-F03`** | #2/#10 | `D-37` | `sheets.length === 64`（`MAX_WORKSPACE_SHEETS_PER_CASE`）の状態で `addSheet` および `duplicateSheet` を呼出 | 双方 `ok: false`, `code: 'INVARIANT_VIOLATION'` |
| **`D37-F04`** | #2 | `D-37` | `renameSheet`・`addSheet` へ 60 文字（ちょうど上限）と 61 文字（上限 +1）を投入 | 60 文字は `ok: true`、61 文字は `ok: false`, `code: 'INVALID_INPUT'` |
| **`D37-F05`** | #2 | `D-37` | `reorderSheets` / `reorderPageTabs` へ `(-1, 0)`, `(0, length)`, `(1.5, 0)`, `(NaN, 0)`, `(0, Infinity)` を投入 | すべて `ok: false`, `code: 'INVALID_INPUT'` |
| **`D37-F06`** | #2 | `D-37` | `updateSheetViewConfig` へ不正 `nodeScopeMode: 'custom' as never`、非有限カメラ `{ panX: NaN, panY: 0, scale: 1 }`、不正 `timelineZoomRange`（`startRatio: -0.1` / `endRatio: 1.1` / `startRatio: 0.5, endRatio: 0.5` / `startRatio: 0.8, endRatio: 0.2`）、`setSheetNodePosition` へ `{ x: Infinity, y: 10 }` を投入 | すべて `ok: false`, `code: 'INVALID_INPUT'` |
| **`D37-F07`** | #3/#10 | `D-37` | `createDefaultSheetState('invalid-date')` / `addSheet(..., nowIso: '')` を投入；58 文字タイトルのシートを 2 回 `duplicateSheet` | 不正 ISO は `INVALID_INPUT`；58 文字シートの複製タイトルは接尾辞（`' のコピー'` / `' のコピー (2)'`）込みで必ず `<= 60` 文字へ安全クランプされ文字破損ゼロ |
| **`D37-F08`** | #4 | `D-37` | `addSheet` / `duplicateSheet` へ既存シートと重複する `id` / `newSheetId` を投入；`getSheetKindDescriptor('unknown' as never)` を呼出 | すべて `ok: false`, `code: 'INVALID_INPUT'` |
| **`D37-F09`** | #4 | `D-37` | `normalizeSheetState` へ「未知 `sheetKind` 1 件＋重複 `id` 2 件＋欠損 `order`＋存在しない `activeSheetId`」の破損配列、および「全件未知 `sheetKind`」の破損配列を投入 | 前者は有効シートのみ重複除去・`order: 0..n-1`・有効 `activeSheetId` へ無破壊復元；後者は初期関係マップ 1 枚へ安全フォールバック |
| **`D37-F10`** | #7 | `D-37` | 最後 1 枚の永続シートに対して `deleteSheet` を呼出 | `ok: false`, `code: 'INVARIANT_VIOLATION'`（1 枚未満にならない不変条件） |
| **`D37-F11`** | #7 | `D-37` | `timeline-swimlane` や `claims-matrix` 等 `relation-map` 以外の全 11 種シートへ `setSheetNodePosition` を呼出 | すべて `ok: false`, `code: 'INVARIANT_VIOLATION'` |
| **`D37-F12`** | #7 | `D-37` | 深く `Object.freeze` した入力 `state` / `viewConfig` / `nodePositionsById` に対し全更新メソッドを実行し、`duplicateSheet` 後に複製側の `nodePositionsById`・`includedNodeIds` を更新 | 入力オブジェクトへの破壊的変更 0 回（例外なし）、元シートの `nodePositionsById`・`includedNodeIds` が一切変化しない |
| **`D33-F01`** | #2 | `D-33` | `resolveModelessWindowLaunchPlacement` へ未知 `requestedPlacement: 'floating' as never` および未知 `activeSheetKind: 'bad-kind' as never` を投入 | 双方 `ok: false`, `code: 'INVALID_INPUT'`（サイレントフォールバック禁止） |
| **`D33-F02`** | #1 | `D-33` | `resolveModelessWindowLaunchPlacement` へ `activeSheetKind: 'relation-map'` かつ `activeSheetId: null` / `''` / `'   '` を投入 | `ok: true`, `{ placement: 'viewport', originSheetId: null }`（空 ID で `canvas` 孤立窓を作らない） |
| **`D33-F03`** | #11 | `D-33` | `evaluateInteractiveViewportWheel` で通常ホイール・Ctrl/Cmd+ホイール・Shift+ホイール・モーダレス窓内ホイールを検証し、契約および実装に `altKey` 専用スクロール制限分岐が存在しないことを確認 | キャンバス操作と内部スクロールのみが厳密分離され、`Alt+ホイール` 分岐は 0 件 |
| **`D33-F04`** | #2 | `D-33` | 互換エイリアス（`modelessWindow`, `floatingPopover`, `sidebar`, `globalNav`, `headerPopover`, `modal`）が最前面 3 要素の順序を逆転させていないことを全ペア総当たり検証 | `modelessWindow(25) < floatingPopover(28) < sidebar(35) < foregroundMessageDock(38) < globalNav(40) < headerPopover(45) < modal(50)` の破綻 0 件 |
| **`D33-F05`** | #7 | `D-33` | `setModelessWindowPlacement` で `'canvas'` 窓を `'viewport'` / `'dock-right'` へ移動した際に `originSheetId` や他インスタンスが破壊されないこと、および `openModelessWindow` 同時 6 窓上限超過時の挙動を検証 | イミュータビリティ維持・6 窓上限不変条件維持 |

#### 7.2 基礎 UI 11 カテゴリ ＆ 改定純粋 UI 部品破壊ケース（`U-17〜U-27`, `U-04〜U-15`）

| Case ID | 監査軸 | 対象 | 破壊テスト入力・攻撃シナリオ | 期待される防御結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`U17-F01`** | #9 | `U-17` | `disabled: true` または `loading: true` の `UiButton` / `UiIconButton` をクリック；`badgeCount: 0` / `-1` を渡す | `onClick` 呼出 0 回、`disabled` 属性付与、`badgeCount <= 0` ではバッジ非表示 |
| **`U18-F01`** | #5 | `U-18` | `UiDropdownMenu`（`disabled: true`）をクリック；開中に `Escape` キー連打 | `disabled` 時はメニュー非展開、`Escape` で確実に閉鎖しエラーなし |
| **`U18-F02`** | #9 | `U-18` | `UiDropdownMenu` 内の `disabled: true` 項目をクリック；`items: []` で展開 | 無効項目の `onSelect` 呼出 0 回、空項目でもクラッシュゼロ |
| **`U19-F01`** | #9 | `U-19` | `UiSegmentedTabs` で `disabled: true` タブをクリックおよび `ArrowRight` で移動 | 無効タブはスキップされ `onChange` に無効値が渡らない |
| **`U21-F01`** | #1/#11 | `U-21` | `UiSelect` の値変更でカタログ外の不正値を擬似発火しても `onChange` へ不正値を流さないこと；`UiTextField` に空 `error: ''` / `null` を渡す | カタログ照合により型安全値のみ送出、空エラー時は `aria-invalid` 非設定 |
| **`U21-F02`** | #9 | `U-21` | `disabled: true` の `UiTextField` / `UiTextArea` / `UiSelect` / `UiToggle` を操作 | すべて `disabled` 維持、`UiToggle` クリック時 `onChange` 呼出 0 回 |
| **`U22-F01`** | #9 | `U-22` | `open: false` の `UiModalDialog` / `UiDrawerPanel` を描画；`closeOnBackdropClick: false` でバックドロップをクリック | `open: false` は DOM 非描画、`closeOnBackdropClick: false` は `onClose` 0 回 |
| **`U23-F01`** | #1 | `U-23` | `UiGlobalMessageDock` に `messages: []` を渡す（`mode: 'expanded'` / `'collapsed'`） | DOM にドック要素が描画されず高さ・余白 0 |
| **`U23-F02`** | #2/#10 | `U-23` | `UiGlobalMessageDock` に負の `sidebarInsetPx: -20` および 12 件の連続メッセージを投入 | `left` は `0px` へ安全クランプ（負オフセットなし）、`max-h-[108px]`＋内部スクロールで 3 行上限超過なし |
| **`U23-F03`** | #9 | `U-23` | `dismissible: false` の重要エラーメッセージを描画 | 個別閉じるボタンが非表示になり、誤消去できない |
| **`U24-F01`** | #1 | `U-24` | `UiSheetTabBar` で改名モード中に空白 `'   '` を入力し Enter 確定 | `onRenameSheet` 呼出 0 回、インライン検証エラー表示または元名維持 |
| **`U24-F02`** | #4/#11 | `U-24` | `UiSheetTabBar` の `formatSheetTitle` が実名 `'山田太郎'` を `'仮名A'` にマスクする設定で描画 | シートタブ本体・ツールチップ `title` のどこにも `'山田太郎'` が 1 文字も露出しない |
| **`U24-F03`** | #5 | `U-24` | 左ゾーンの永続シートを右ゾーンの一時ページタブへ D&D ドロップ（および逆方向ドロップ） | 異ゾーン跨ぎドロップを完全に無視し、`onReorderSheets` / `onReorderPageTabs` ともに呼出 0 回 |
| **`U24-F04`** | #9 | `U-24` | `sheets.length === 1`（最後 1 枚）の状態で `⋯` メニューを開き削除操作を試行 | 削除メニュー項目が `disabled` かつ `onDeleteSheet` 呼出 0 回 |
| **`U27-F01`** | #1 | `U-27` | `truncateSvgTextToWidth('', 120, 12)` および `UiSvgClippedText` に空文字 `''` を投入 | 例外なく空文字返却・安全描画 |
| **`U27-F02`** | #2 | `U-27` | `truncateSvgTextToWidth('長いタイトル', 0, 12)` / `(-50, 12)` / `(120, 0)` / `(10, 12)`（極狭幅）を投入 | ゼロ除算・無限ループゼロで安全返却（`maxWidthPx <= 0` は `''`、極狭幅は `'…'` 等） |
| **`U27-F03`** | #3/#11 | `U-27` | 60 文字超無空白日本語＋絵文字＋XSS 文字列 `'<script>alert(1)</script>'` を `UiSvgClippedText` に投入 | `<clipPath>` 幅内に省略され、`<script>` タグはエスケープ済テキストノードのみ（実行・HTML 注入ゼロ） |
| **`U04-F01`** | #3 | `U-04` | 120 文字の無空白 URL をタイトル・説明に投入 | 外枠 `overflow-hidden min-w-0`・`[overflow-wrap:anywhere]` 維持、オンノードボタン群の可視領域が押し出されない |
| **`U06-F01`** | #1/#10 | `U-06` | `nodeScopeMode: 'selected-only'` かつ `includedNodeIds: []` / `availableNodesForPicker: []`（0 件）を描画 | クラッシュゼロで「選択中のノードがありません」案内表示 |
| **`U07-F01`** | #6 | `U-07` | `timeline-unplaced` で `onSetTemporalExpression` が `{ ok: false, error: { code: 'INVARIANT_VIOLATION', message: '循環参照エラー' } }` を返す | `onNotifyMessage('error', ...)` が必ず 1 回呼ばれサイレント無反応ゼロ |
| **`U07-F02`** | #6 | `U-07` | `timeline-unplaced` で `onSetTemporalExpression` が rejected Promise を返す | 未処理 Promise 拒否を起こさず `onNotifyMessage('error', ...)` へ安全通知 |
| **`U14-F01`** | #11 | `U-14` | `UnifiedInteractiveCanvasViewport` 上で `altKey: true` の `wheel` イベントを発火、およびソースコード検査 | `Alt+ホイール` 専用のページスクロール分岐が存在せず、通常のホイール規則どおり一貫動作 |
| **`U15-F01`** | #3/#11 | `U-15` | 空白タイトル `'   '` と 100 文字無空白 URL タイトル、および XSS 文字列を投入 | 空白時は `'無題の記録'`、長文は `overflow-hidden [overflow-wrap:anywhere]`、XSS はプレーンテキスト描画 |

#### 7.3 システム横断・セキュリティ・アーキテクチャ強制破壊ケース（`V25-F01〜F09`）

| Case ID | 監査軸 | 対象 | 破壊テスト入力・攻撃シナリオ | 期待される防御結果 |
| :---: | :---: | :--- | :--- | :--- |
| **`V25-F01`** | #5/#11 | `ModelessWindowHost` + `NodeGraphView` | `relation-map` シート A で `canvas` 配置窓を開いた後、別 `relation-map` シート B および `timeline-swimlane` シート C・専門ページタブへ順次切替 | シート A の `canvas` 窓（`originSheetId: 'A'`）はシート B / C / ページタブのキャンバスへ誤表示されず、シート A 復帰時のみ再表示；一方 `viewport`/`dock` 窓は切替後も継続表示 |
| **`V25-F02`** | #5 | `ModelessWindowContext` + `TimelinePersonOrgView` | 最大化された `timeline-workbench` / `org-chart-workbench` 作業台窓内部から「編集」「追加」を押下 | `launchedFromWorkbenchWindow: true` により `placement: 'viewport'` で作業台より前面の中間層へ即座に表示（裏の `relation-map` へ飛ばない） |
| **`V25-F03`** | #6 | `NodeGraphView` + `UiGlobalMessageDock` | `deleteGraphEdge` や `timeline-unplaced` 設定が `{ ok: false }` を返した際の挙動 | 戻り値を握りつぶさず `UiGlobalMessageDock` へ error トーンで自動展開通知 |
| **`V25-F04`** | #3/#11 | `AppShell` + `UiSheetTabBar` + `UiGlobalMessageDock` | シート名とメッセージ本文に `<img src=x onerror=alert(1)>` を投入 | DOM に `<img>` 要素が生成されず安全エスケープ文字列として描画 |
| **`V25-F05`** | #8 | `src/components/primitives/**` + `D-37` | 全 11 基礎部品ファイルと `workspaceSheetEngine.ts` をソースコード静的スキャン | `window.` / `document.` / `localStorage` / `Date.now` / `Math.random` / `adapters/` / `store/` / `useCaseStore` の参照が 0 件 |
| **`V25-F06`** | #11 | 移行済中核 25 ファイル + 新設 11 部品 | `rounded-full`・`border-l-4`・生 HEX/rgba・生 Tailwind `z-10..z-50`・`window.alert`/`confirm`/`open`・`dangerouslySetInnerHTML`・内部 ID（`REQ-`/`U-`/`D-`）を横断スキャン | すべて 0 件 |
| **`V25-F07`** | #11 | `AppShell` + `NodeGraphView` + `U-14` | `shokoban-canvas-dock-slot`・`controlsPlacement="top-bar"`・`Alt+ホイール` 実装断片（`altKey` と wheel 組合せ）を横断スキャン | すべて 0 件（完全撤去・非実装保証） |
| **`V25-F08`** | #11 | `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]`） | 移行済ファイルに擬似的に生 `<button>` / `<input>` / `<select>` / `<textarea>` / `role="dialog"` / `role="tablist"` / `top-full` ドロップダウンを注入した文字列に対して検証関数を実行 | 全 7 パターンすべてを漏れなく `[UI/FOUNDATION-ONLY]` 違反として検出 |
| **`V25-F09`** | #11 | `CaseRecord` 暗号化コンテナ ＆ `security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃 | 機密実名入り 64 枚シート（`workspaceSheets` / `activeWorkspaceSheetId`）を含む `CaseRecord` を暗号化チャンク化・保存ペイロード検査し、`firestore.rules` / `firebase-blueprint.json` 無変更・外殻メタデータへの平文シート名 0 バイト露出・`750,000` バイト暗号文チャンク上限遵守・既存 Dirty Dozen 12 攻撃テスト全件 Pass を検証 | 全シート定義・ノード配置は `CK` 暗号化ペイロード内のみに格納され外殻平文露出 0 バイト、Firestore スキーマ/`hasOnly()`/チャンク上限/Dirty Dozen に回帰 0 件 |

---

### 8. Risk Assessment（Mutation Testing 観点自己レビュー）

以下の主要欠陥ミュータント（特に [`HYBRID_WORKFLOW_LOG.md §1.5`](../reference/HYBRID_WORKFLOW_LOG.md) の 5 大破綻パターンに相当するバグ）が本設計のテスト群で確実に殺傷されることを確認する：

1. **`resolveModelessWindowLaunchPlacement` の条件緩みミュータント**: `activeSheetKind === 'relation-map'` のみ見て `isPageTabActive` や `launchedFromWorkbenchWindow` や空 `activeSheetId` を無視する変異 → `D33-C05`, `D33-F02`, `V25-F02` で即死。
2. **`resolveModelessWindowLaunchPlacement` のサイレント補完ミュータント**: 未知 `requestedPlacement` / 未知 `activeSheetKind` を黙って `'viewport'` へ落とす変異 → `D33-F01` で即死。
3. **`D-37` 最後 1 枚削除・上限 64 枚境界のオフバイワンミュータント**: `sheets.length < 1` や `sheets.length > 64` への変異 → `D37-F03`, `D37-F10` で即死。
4. **`D-37` `duplicateSheet` シャローコピーミュータント**: `nodePositionsById` や `includedNodeIds` を参照共有する変異 → `D37-C06`, `D37-F12` で即死。
5. **`D-37` 58 文字シート複製の 60 文字超過ミュータント**: 接尾辞長を差し引かずに結合する変異 → `D37-F07` で即死。
6. **`WORKSPACE_LAYER_Z_INDEX` の旧順序残存ミュータント**: `modelessWindow: 40` が `sidebar: 35` / `foregroundMessageDock: 38` / `globalNav: 40` を覆う変異 → `D33-C01`, `D33-F04` で即死。
7. **`UiGlobalMessageDock` サイドバー被りミュータント**: `sidebarInsetPx` を無視して `left: 0` 固定にする変異 → `U23-C01`, `U23-C02`, `V25-C01` で即死。
8. **`UiSheetTabBar` 異ゾーン跨ぎ D&D 許容ミュータント**: 左ゾーンのシートを右ゾーンへ混ぜてしまう変異 → `U24-F03` で即死。
9. **ライブ仮名 `maskText` 渡し忘れミュータント**: シート名やメッセージドック・SVG `<title>` に生の実名を出す変異 → `U24-F02`, `V25-C08` で即死。
10. **`UiSvgClippedText` `<clipPath>` 省略・幅無視ミュータント**: `<text>` 素描画へ戻す変異 → `U27-C02`, `U27-C03`, `U07-C04`, `U08-C02` で即死。
11. **`timeline-unplaced` `Result` 握りつぶしミュータント**: `onSetTemporalExpression` 失敗時に `onNotifyMessage` を呼ばない変異 → `U07-F01`, `U07-F02`, `V25-F03` で即死。
12. **`[UI/FOUNDATION-ONLY]` 検知抜けミュータント**: `<button>` だけ検出し `<select>` / `role="dialog"` / `top-full` を見逃す変異 → `V25-C09`, `V25-F08` で即死。
13. **`Alt+ホイール` 誤混入ミュータント**: 取り消し済みの `altKey` ホイール分岐を残す変異 → `D33-F03`, `U14-F01`, `V25-F07` で即死。
14. **暗号外殻へのシート名平文露出・チャンク境界逸脱ミュータント**: `workspaceSheets` を暗号化ペイロード外のメタデータへ保存したり `750,000` バイトチャンク分割上限を破る変異 → `V25-C03`, `V25-F09` で即死。

---

## Stage B-2（Phase 4C: UX/UI 検証テスト＆チェックリスト設計）: 4 層自動検証 ＆ 全 55 行 1 対 1 検収台帳

> **担当ペルソナ**: UX/UI 品質検証アーキテクト（全画面インベントリ 1 対 1 監査・代表抜粋禁止）  
> **編集境界**: 本フェーズではテスト設計書（`G-08`）のみを追記し、`*.test.ts(x)` およびプロダクションコードは一切作成・編集しない。

### 9. 4 層自動 UX/UI テストマトリクス

#### 9.1 層 1（`UXL1-01〜19`）：純粋基礎 UI 部品（`U-17〜U-27`）＆ 改定純粋 UI 部品（`U-04/06/07/08/09/11/14/15`）× 全 8 状態検証

| Case ID | 対象部品 | 検証する 8 UI 状態（Normal / Empty / Large-Overflow / Error / Disabled-Loading / Pseudonym ON / Light-Dark＋14-16-19px / Mobile 375px＋Keyboard） |
| :---: | :--- | :--- |
| **`UXL1-01`** | `U-17` `UiButton` / `UiIconButton` | 全 5 variant × 3 size・`disabled`/`loading`・`badgeCount`・44px 領域・ゼロピル・テーマトークン・Enter/Space |
| **`UXL1-02`** | `U-18` `UiDropdownMenu` / `UiPopoverPanel` | `middle(28)` / `foreground(45)` 層分離・空項目・長文項目折り返し・`disabled` 項目・`max-h-[70dvh] overscroll-contain`・Esc/外クリック閉じ |
| **`UXL1-03`** | `U-19` `UiSegmentedTabs` | `underline`/`segmented`・`disabled` スキップ・`ArrowLeft`/`ArrowRight`・44px・ゼロピル・狭幅横スクロール |
| **`UXL1-04`** | `U-20` `UiCommandBar` | 1 行スリム構造・`canvasMiddleHud(20)`・19px/375px で重なりゼロ・`role="toolbar"` |
| **`UXL1-05`** | `U-21` `UiFormControls` | 4 部品正常/空/長文/`error`（`aria-invalid`）/`disabled`/カタログ厳格選択/44px/ゼロピル |
| **`UXL1-06`** | `U-22` `UiOverlayContainers` | `UiModalDialog(50)` / `UiDrawerPanel(25)`・開閉・長文スクロール（`overscroll-contain`）・Esc 閉じ・モバイル幅収容 |
| **`UXL1-07`** | `U-23` `UiGlobalMessageDock` | 0 件非表示・1〜3 行 `expanded(max-h-[108px])`・12 件スクロール・`collapsed` 1 行サマリ・`hidden`・`sidebarInsetPx(256/56/0)`・仮名済本文・44px |
| **`UXL1-08`** | `U-24` `UiSheetTabBar` | 左 12 種ソリッド＋上辺色 vs 右破線ドキュメント＋`×`・空ページタブ時区切り非表示・10 枚超横スクロール・空白名エラー・最後 1 枚削除無効・仮名 `formatSheetTitle`・D&D＋メニュー移動 |
| **`UXL1-09`** | `U-25` `UiFeedbackPrimitives` | `UiNoticeBanner` 4 トーン・`UiEmptyState` CTA・`UiHelpPopover` 初期閉鎖＆`?` 展開＆Esc 閉じ |
| **`UXL1-10`** | `U-26` `UiSurfaceCard` / `UiListRow` | `overflow-hidden min-w-0`・60 文字超無空白タイトル＆URL・選択/強調/減光・ゼロピル・`border-l-4` ゼロ |
| **`UXL1-11`** | `U-27` `UiBadge` / `UiSvgClippedText` | `UiBadge` 6 トーンゼロピル・`UiSvgClippedText` `<clipPath>`＋実幅省略＋`<title>` 全文・極狭/空/絵文字/XSS |
| **`UXL1-12`** | `U-04` `CanvasNodeCardAndOnNodeMenu` | `UiSurfaceCard`＋`U-15`＋`UiIconButton`＋`UiBadge` 統合・60 文字超 URL 折り返し・仮名 ON・生 `<button>` 0 件 |
| **`UXL1-13`** | `U-06` `CanvasDualFilterBar` | `popover` 単一化・案 2 `all-filtered`/`selected-only` 切替＆検索ピッカー（0 件/100 件）・Esc 閉じ・生タグ 0 件 |
| **`UXL1-14`** | `U-07` `TimelinePerspectiveView` | 4 シート種別専任・`年/月/日` 目盛り・カード/前提選択ミニバー＆ダブルクリック・未設定エラー→`onNotifyMessage`・全 SVG `U-27`・生タグ 0 件 |
| **`UXL1-15`** | `U-08` `ActorRelationPerspectiveView` | 4 シート種別専任・全 SVG `U-27`＋`▾` 非衝突・4 形式 1 回出力・折りたたみ補助パネル・生タグ 0 件 |
| **`UXL1-16`** | `U-09` `ClaimsMatrixPerspectiveView` | フルハイト独立スクロール・1 行コマンドバー・片側 0 件 CTA・長文折り返し・生タグ 0 件 |
| **`UXL1-17`** | `U-11` `UnifiedModelessWindowFrame` | `canvasMiddlePanel(25)` 準拠・ヘッダー `UiIconButton`/`UiDropdownMenu`・長文タイトル省略・生タグ 0 件 |
| **`UXL1-18`** | `U-14` `UnifiedInteractiveCanvasViewport` | 右下ミニ操作群＋`?` `UiHelpPopover` のみ（`top-bar`・ホイール `<select>`・`Alt+ホイール` ゼロ）・生タグ 0 件 |
| **`UXL1-19`** | `U-15` `HumanFirstEntityTitle` | `inline`/`stacked`/`compact` すべてで 60 文字超無空白折り返し＋`title` 全文・空タイトル `'無題の記録'` |

#### 9.2 層 2（`UXL2-01〜25`）：v2.5 移行対象 **全 25 既存親コンテナ・コンポーネント** 実配線テスト（代表抜粋禁止）

| Case ID | 対象ファイル（Phase 0C §2.2〜2.4 の v2.5 対象全 25 件） | 検証する実配線項目 |
| :---: | :--- | :--- |
| **`UXL2-01`** | `src/App.tsx` | 2 系統タブ（`workspaceSheets` vs `openPageTabs`）調停、サイドバー旧 `timeline`→時系列シート遷移、`ModelessWindowProvider` へ `activeSheetKind`/`activeSheetId`/`isPageTabActive` 実渡し |
| **`UXL2-02`** | `src/components/AppShell.tsx` | 3 層空間シェル（`h-dvh overflow-hidden`・`z=35/38/40/45/50`）、`UiGlobalMessageDock` サイドバー追従＋ヘッダー再表示トグル、`UiSheetTabBar` ホスト、`shokoban-canvas-dock-slot` 撤去、基礎部品全面移行 |
| **`UXL2-03`** | `src/components/NodeGraphView.tsx` | 12 種マルチシート実行ホスト、1 行 `UiCommandBar`＋`U-18` メニュー、`relation-map` 案 2 `nodeScopeMode`/`includedNodeIds`/`nodePositionsById` 永続連携、`canvas` 窓の `originSheetId` 厳格一致、基礎部品全面移行 |
| **`UXL2-04`** | `src/components/TimelinePersonOrgView.tsx` | `timeline-deadlines` / `actor-dossier` シート専任表示＋作業台対応、人物マスタ「編集」ボタン、ドシエ項目クリック統一ジャンプ、`Result` エラー通知、上部常設説明撤去、基礎部品全面移行 |
| **`UXL2-05`** | `src/components/AiConsultantPanel.tsx` | 中間レイヤー右 `UiDrawerPanel`（`z=25`・最前面 3 要素の背面）統合、シート切替時の会話保持、基礎部品全面移行 |
| **`UXL2-06`** | `src/components/BacklinkInspectorPanel.tsx` | `U-15`/`U-17`/`U-25`/`U-26` 移行、44px タッチ領域維持、長文横はみ出しゼロ |
| **`UXL2-07`** | `src/components/modeless/ModelessWindowForms.tsx` | 全 27 種フォームの基礎部品移行、`deleteGraphEdge` 等の `Result` 通知連携、長文タイトル横はみ出し防止 |
| **`UXL2-08`** | `src/components/modeless/ModelessWindowContext.tsx` | `D-33.resolveModelessWindowLaunchPlacement` 統合、`originSheetId` 記録、非 `relation-map`/ページタブ/作業台からの `viewport` 即時起動 |
| **`UXL2-09`** | `src/components/modeless/ModelessWindowFrame.tsx` | 新 Z-Index 中間層（`canvasMiddlePanel: 25`）整合・`U-11` 実配線 |
| **`UXL2-10`** | `src/components/modeless/ModelessWindowHost.tsx` | 非 `relation-map` 時安全フォールバック描画、`originSheetId` 一致時のみ `canvas` 描画、最小化ドックバー中間層 `z=25`＋`U-17` 統一 |
| **`UXL2-11`** | `src/components/pure/CreateWorkspaceModal.tsx` (`U-01`) | `U-17`/`U-21`/`U-22`/`U-25` 全面移行、生タグ 0 件、事案作成フロー正常動作 |
| **`UXL2-12`** | `src/components/pure/EntityFullEditorForm.tsx` (`U-02`) | `U-15`/`U-16`/`U-17`/`U-21`/`U-25`/`U-26` 全面移行、生タグ 0 件、全 11 種編集保存動作 |
| **`UXL2-13`** | `src/components/pure/GraphEdgeEditorForm.tsx` (`U-03`) | `U-17`/`U-21`/`U-25` 全面移行、生タグ 0 件、エッジ編集/削除動作 |
| **`UXL2-14`** | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04`) | `U-15`/`U-17`/`U-26`/`U-27` 全面移行、生タグ 0 件、長文折り返し＆オンノード起動動作 |
| **`UXL2-15`** | `src/components/pure/MultiEdgeSvgLayer.tsx` (`U-05`) | `U-27` SVG 長文安全省略・`<clipPath>` 整合 |
| **`UXL2-16`** | `src/components/pure/CanvasDualFilterBar.tsx` (`U-06`) | `U-17`/`U-18`/`U-21`/`U-27` 全面移行、`popover` 単一化＋案 2 ピッカー配線 |
| **`UXL2-17`** | `src/components/pure/TimelinePerspectiveView.tsx` (`U-07`) | 4 時系列シート専任＋`年/月/日`＋選択ミニバー＋`onNotifyMessage`＋全 SVG `U-27`＋基礎部品全面移行 |
| **`UXL2-18`** | `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08`) | 4 人物組織シート専任＋全 SVG `U-27`＋4 形式出力維持＋基礎部品全面移行 |
| **`UXL2-19`** | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` (`U-09`) | フルハイト＋`U-20`＋長文折り返し＋片側 0 件 CTA＋基礎部品全面移行 |
| **`UXL2-20`** | `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11`) | `U-17`/`U-18`/`U-27` 全面移行＋長文タイトル省略＋中間層 z-index |
| **`UXL2-21`** | `src/components/pure/AiProposalBatchQueueView.tsx` (`U-12`) | `U-17`/`U-21`/`U-25`/`U-26`/`U-27` 全面移行、生タグ 0 件 |
| **`UXL2-22`** | `src/components/pure/AiComposerSettingsBar.tsx` (`U-13`) | `U-17`/`U-18`/`U-21` 全面移行、生タグ 0 件 |
| **`UXL2-23`** | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14`) | `U-17`/`U-25` 移行、右下ミニ操作群＋`?` ヘルプ、`top-bar`/ホイール `<select>`/`Alt+ホイール` ゼロ |
| **`UXL2-24`** | `src/components/pure/HumanFirstEntityTitle.tsx` (`U-15`) | 3 モード長文折り返し＋`title` 全文ホバー |
| **`UXL2-25`** | `src/components/pure/UnifiedTemporalExpressionPicker.tsx` (`U-16`) | `U-17`/`U-21`/`U-25` 全面移行、生タグ 0 件、10 種時期選択＆検証維持 |

#### 9.3 層 3（`UXL3-01〜10`）：全 10 大 UX ジャーニー（`UXJ-01〜UXJ-10`）結合検証

| Case ID | 対応 UXJ | エンドツーエンド検証シナリオ |
| :---: | :---: | :--- |
| **`UXL3-01`** | `UXJ-01` | サイドバー展開(`256px`)⇄収納(`56px`) → `UiGlobalMessageDock` 左端即時追従 → `expanded`→`collapsed`→`hidden`→ヘッダーボタン再表示 |
| **`UXL3-02`** | `UXJ-02` | 初回 `関係マップ` 1 枚 → `＋` から `timeline-swimlane`・2 枚目 `relation-map`・`actor-ego-network` 追加 → ダブルクリック改名 → D&D 並び替え → 再読込復元 |
| **`UXL3-03`** | `UXJ-03` | 関係マップ 2 枚目を `selected-only`（2 ノード）＆座標移動 → 1 枚目の座標・全件表示不変、2 枚目のタイトル編集が 1 枚目・時系列・争点シートへ即時同期 |
| **`UXL3-04`** | `UXJ-04` | 左サイドバーから「証跡」「金銭」を開く → 縦区切り線右側に破線ページタブ生成 → キャンバスシートへ 1 クリック往復 → 重複クリックでフォーカス復帰 → `×` で完全閉鎖し直前シート復帰 |
| **`UXL3-05`** | `UXJ-05` | `timeline-swimlane` / `timeline-unplaced` / `timeline-deadlines` から「編集」「日時設定」「追加」→ 裏側の関係マップへ飛ばず現在画面中間層（`z=25`）へ即描画；失敗時 `UiGlobalMessageDock` 通知 |
| **`UXL3-06`** | `UXJ-06` | `timeline-swimlane` / `timeline-vertical` で `年/月/日` 切替 → SVG 目盛り更新 → カード/前提シングルクリックでミニ操作バー表示 → ダブルクリック即編集 |
| **`UXL3-07`** | `UXJ-07` | 全シート上部 1 行 `UiCommandBar` → `絞り込み (N)` ポップオーバー展開 → `＋追加` ドロップダウン → 右下 `?` `UiHelpPopover` 展開 → Esc 全閉鎖 |
| **`UXL3-08`** | `UXJ-08` | 全 6 グラフィカルシートで外側 `h-dvh overflow-hidden` 確認（キャンバス上ホイール＝ズーム、モーダレス窓/ドロワー内ホイール＝`overscroll-contain` 内部スクロール）、6 リストシートの本体領域内部スクロール確認 |
| **`UXL3-09`** | `UXJ-09` | 60 文字超無空白日本語＋長大 URL を投入 → HTML カード（`U-04`/`U-15`/`U-26`）と全 SVG（`U-05`/`U-07`/`U-08`/`U-27`）で右はみ出し・ボタン重なりゼロ＆ホバー全文確認 |
| **`UXL3-10`** | `UXJ-10` | `npm run lint`（`scripts/check-architecture.mjs` `[UI/FOUNDATION-ONLY]`）が新設 11 部品＋移行済 25 ファイルすべて違反 0 件で通過 |

#### 9.4 層 4（`UXL4-01〜10`）：横断機械 `grep` ＆ `scripts/check-architecture.mjs` `[UI/FOUNDATION-ONLY]` 監査仕様

| Case ID | 検査対象範囲 | 機械検査パターン / ルール | 合格基準 |
| :---: | :--- | :--- | :---: |
| **`UXL4-01`** | `src/components/**`（`primitives/`・`__tests__/`・v2.6 移行台帳 17 ファイル除く） | `/<button\b/`（生 `<button>` 直書き禁止） | **0 件** |
| **`UXL4-02`** | 同上 | `/<input\b/`（生 `<input>` 直書き禁止 ※`<input type="file" className="hidden" ...>` 隠しファイル選択ピッカーのみ明示例外可、可視入力はすべて `UiTextField`/`UiToggle`） | **0 件** |
| **`UXL4-03`** | 同上 | `/<select\b/` および `/<textarea\b/`（生選択・テキストエリア直書き禁止） | **0 件** |
| **`UXL4-04`** | 同上 | `/role="dialog"/` および `/role="tablist"/`（手書きモーダル・タブバー直書き禁止） | **0 件** |
| **`UXL4-05`** | 同上 | `/\btop-full\b/` を伴う手書きドロップダウンメニュー直書き禁止（`UiDropdownMenu`/`UiPopoverPanel` へ統一） | **0 件** |
| **`UXL4-06`** | `src/components/**` 全域 | `shokoban-canvas-dock-slot` および `controlsPlacement="top-bar"` | **0 件** |
| **`UXL4-07`** | `src/**` 全域（テスト除く） | `altKey` と `wheel` を組み合わせた `Alt+ホイール` スクロール制限コード | **0 件** |
| **`UXL4-08`** | 新設 11 部品 ＋ 移行済 25 ファイル | `rounded-full`・`border-l-4`・生 HEX (`#[0-9a-fA-F]{3,8}`)・生 `rgba(`・生 Tailwind `z-(10\|20\|30\|40\|50)`・`window.(alert\|confirm\|open)`・`dangerouslySetInnerHTML` | **0 件** |
| **`UXL4-09`** | 新設 11 部品 ＋ 移行済 25 ファイル | UI 可視文言内の内部 ID（`REQ-\d+` / `GAP-\d+` / `U-\d+` / `D-\d+` / `O-\d+` / `B-\d+`） | **0 件** |
| **`UXL4-10`** | `scripts/check-architecture.mjs` | `UI_FOUNDATION_STAGE1_ALLOWLIST` が Phase 0C §2 の `v2.6 移行予定` **厳密 17 ファイルのみ** と 1 対 1 一致し、新規ファイルや移行済 25 ファイルが 1 件も含まれていないこと | **完全一致** |

---

### 10. Phase 0C 全 55 行 1 対 1 UX/UI 検収チェックリスト（`Phase 10` 最終審査で全行照合・要約禁止）

> 基準：[`docs/changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md §2`](../changes/CHANGE-v2.5-ui-buttons-overflow-and-wheel-ux-ui.md) の全 55 行（新設 11＋既存 25 移行＋v2.6 台帳 17＋対象外 2 ＝ 55 行）。

#### 10.1 新設基礎 UI コンポーネント（11 件：`新1〜新11`）

| # | 画面・コンポーネント（ファイルパス） | 判定区分 | 使用すべき `U-xx` | 対応実結線テスト ID | `grep` 残存 0 件確認欄 | 検収欄 |
| :-: | :--- | :---: | :--- | :--- | :---: | :---: |
| **新1** | `src/components/primitives/UiButton.tsx`（`U-17`） | **v2.5 新規** | 基礎部品本体（`U-17`） | `U17-C01〜02`, `U17-F01`, `UXL1-01` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新2** | `src/components/primitives/UiDropdownMenu.tsx`（`U-18`） | **v2.5 新規** | `U-17`＋`D-33`（本体 `U-18`） | `U18-C01〜02`, `U18-F01〜02`, `UXL1-02` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新3** | `src/components/primitives/UiSegmentedTabs.tsx`（`U-19`） | **v2.5 新規** | 基礎部品本体（`U-19`） | `U19-C01`, `U19-F01`, `UXL1-03` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新4** | `src/components/primitives/UiCommandBar.tsx`（`U-20`） | **v2.5 新規** | `D-33`（本体 `U-20`） | `U20-C01`, `UXL1-04` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新5** | `src/components/primitives/UiFormControls.tsx`（`U-21`） | **v2.5 新規** | `D-33`（本体 `U-21`：`UiTextField`/`UiTextArea`/`UiSelect`/`UiToggle`） | `U21-C01〜03`, `U21-F01〜02`, `UXL1-05` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新6** | `src/components/primitives/UiOverlayContainers.tsx`（`U-22`） | **v2.5 新規** | `U-17`＋`D-33`（本体 `U-22`） | `U22-C01〜02`, `U22-F01`, `UXL1-06` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新7** | `src/components/primitives/UiGlobalMessageDock.tsx`（`U-23`） | **v2.5 新規** | `U-17`, `U-27`, `D-33`（本体 `U-23`） | `U23-C01〜03`, `U23-F01〜03`, `UXL1-07` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新8** | `src/components/primitives/UiSheetTabBar.tsx`（`U-24`） | **v2.5 新規** | `U-17`, `U-18`, `U-21`, `D-33`, `D-37`（本体 `U-24`） | `U24-C01〜04`, `U24-F01〜04`, `UXL1-08` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新9** | `src/components/primitives/UiFeedbackPrimitives.tsx`（`U-25`） | **v2.5 新規** | `U-17`, `U-18`（本体 `U-25`） | `U25-C01〜02`, `UXL1-09` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新10** | `src/components/primitives/UiSurfaceCard.tsx`（`U-26`） | **v2.5 新規** | 基礎部品本体（`U-26`：`UiSurfaceCard`/`UiListRow`） | `U26-C01〜02`, `UXL1-10` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |
| **新11** | `src/components/primitives/UiBadgeAndSvgText.tsx`（`U-27`） | **v2.5 新規** | 基礎部品本体（`U-27`：`UiBadge`/`UiSvgClippedText`） | `U27-C01〜03`, `U27-F01〜03`, `UXL1-11` | `[x] 0 件` (`UXL4-08/09`, `V25-F05`) | `[x] 検収 Pass` |

#### 10.2 既存ルート＆シェル・画面・モーダル（22 件：`#0〜#21`）

| # | 画面・コンポーネント（ファイルパス） | 判定区分 | 使用すべき `U-xx` | 対応実結線テスト ID | `grep` 残存 0 件確認欄 | 検収欄 |
| :-: | :--- | :---: | :--- | :--- | :---: | :---: |
| **#0** | `src/App.tsx` | **v2.5 対象** | —（ルート調停・`D-37`/`D-33` 配線） | `UXL2-01`, `UXL3-02`, `UXL3-04`, `V25-C02`, `V25-C04` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#1** | `src/components/AppShell.tsx` | **v2.5 対象** | `U-01`, `U-11`, `U-15`, `U-17〜U-27` | `UXL2-02`, `UXL3-01`, `UXL3-04`, `V25-C01`, `V25-F04` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#2** | `src/components/NodeGraphView.tsx` | **v2.5 対象** | `U-04〜U-09`, `U-11`, `U-14`, `U-15`, `U-17〜U-27` | `UXL2-03`, `UXL3-02〜09`, `V25-C02`, `V25-C06`, `V25-F01/03` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#3** | `src/components/EvidenceWorkspaceView.tsx` | **v2.6 移行予定** | `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `V25-C04`, `UXL4-10`（ページタブ開閉＆台帳一致） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#4** | `src/components/TimelinePersonOrgView.tsx` | **v2.5 対象** | `U-07`, `U-08`, `U-15`, `U-17〜U-27` | `UXL2-04`, `UXL3-05`, `V25-C07`, `V25-F02` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#5** | `src/components/PaymentsLedgerView.tsx` | **v2.6 移行予定** | `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `V25-C04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#6** | `src/components/AiAndLawView.tsx` | **v2.6 移行予定** | `U-10`, `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#7** | `src/components/OutputAndShareView.tsx` | **v2.6 移行予定** | `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#8** | `src/components/CrossScopeManagementHub.tsx` | **v2.6 移行予定** | `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#9** | `src/components/LibrarySettingsGuideView.tsx` | **v2.6 移行予定** | `U-10`, `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#10** | `src/components/AiConsultantPanel.tsx` | **v2.5 対象** | `U-12`, `U-13`, `U-17〜U-27`（右 `UiDrawerPanel(25)`） | `UXL2-05`, `UXL3-08` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#11** | `src/components/AiConsultantLogViewer.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#12** | `src/components/LandingPage.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#13** | `src/components/VaultGateScreen.tsx` | **v2.6 移行予定** | `U-01`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#14** | `src/components/ShareGuestViewer.tsx` | **v2.6 移行予定** | `U-15`（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#15** | `src/components/BuiltInUserGuide.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#16** | `src/components/HelpPage.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL3-04`, `UXL4-10` | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#17** | `src/components/TrashPermanentDeleteModal.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#18** | `src/components/WorkspaceDeepCopyModal.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#19** | `src/components/BacklinkInspectorPanel.tsx` | **v2.5 対象** | `U-15`, `U-17`, `U-25`, `U-26` | `UXL2-06`, `UXL3-09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#20** | `src/components/PwaInstallControl.tsx` | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#21** | `src/components/WorkspaceSkeleton.tsx` | **対象外** | —（復号中スケルトン・操作部品なし） | `V25-C09`（既存回帰ゼロ） | `[x] 0 件` (`UXL4-01〜05`) | `[x] 検収 Pass` |

#### 10.3 モーダレス窓フレームワーク（4 件：`#22〜#25`）

| # | 画面・コンポーネント（ファイルパス） | 判定区分 | 使用すべき `U-xx` | 対応実結線テスト ID | `grep` 残存 0 件確認欄 | 検収欄 |
| :-: | :--- | :---: | :--- | :--- | :---: | :---: |
| **#22** | `src/components/modeless/ModelessWindowForms.tsx` | **v2.5 対象** | `U-02`, `U-03`, `U-15`, `U-16`, `U-17`, `U-21`, `U-25`, `U-26` | `UXL2-07`, `V25-F03` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#23** | `src/components/modeless/ModelessWindowContext.tsx` | **v2.5 対象** | —（`D-33.resolveModelessWindowLaunchPlacement` 統合） | `UXL2-08`, `UXL3-05`, `V25-C05`, `V25-F02` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#24** | `src/components/modeless/ModelessWindowFrame.tsx` | **v2.5 対象** | `U-11`（中間層 `canvasMiddlePanel: 25`） | `UXL2-09`, `UXL3-08` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#25** | `src/components/modeless/ModelessWindowHost.tsx` | **v2.5 対象** | `U-11`, `U-17` | `UXL2-10`, `UXL3-05`, `V25-C05`, `V25-C06`, `V25-F01` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |

#### 10.4 既存純粋 UI コンポーネント層（16 件：`#26〜#41`）

| # | 画面・コンポーネント（ファイルパス） | 判定区分 | 使用すべき `U-xx` | 対応実結線テスト ID | `grep` 残存 0 件確認欄 | 検収欄 |
| :-: | :--- | :---: | :--- | :--- | :---: | :---: |
| **#26** | `src/components/pure/CreateWorkspaceModal.tsx`（`U-01`） | **v2.5 対象** | `U-17`, `U-21`, `U-22`, `U-25` | `UXL2-11` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#27** | `src/components/pure/EntityFullEditorForm.tsx`（`U-02`） | **v2.5 対象** | `U-15`, `U-16`, `U-17`, `U-21`, `U-25`, `U-26` | `UXL2-12` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#28** | `src/components/pure/GraphEdgeEditorForm.tsx`（`U-03`） | **v2.5 対象** | `U-17`, `U-21`, `U-25` | `UXL2-13` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#29** | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx`（`U-04`） | **v2.5 対象** | `U-15`, `U-17`, `U-26`, `U-27` | `U04-C01`, `U04-F01`, `UXL1-12`, `UXL2-14`, `UXL3-09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#30** | `src/components/pure/MultiEdgeSvgLayer.tsx`（`U-05`） | **v2.5 対象** | `U-27`（SVG 長文クリップ保護） | `UXL2-15`, `UXL3-09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#31** | `src/components/pure/CanvasDualFilterBar.tsx`（`U-06`） | **v2.5 対象** | `U-17`, `U-18`, `U-21`, `U-27` | `U06-C01〜02`, `U06-F01`, `UXL1-13`, `UXL2-16`, `UXL3-03/07` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#32** | `src/components/pure/TimelinePerspectiveView.tsx`（`U-07`） | **v2.5 対象** | `U-14`, `U-15`, `U-17〜U-27` | `U07-C01〜04`, `U07-F01〜02`, `UXL1-14`, `UXL2-17`, `UXL3-05/06/09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#33** | `src/components/pure/ActorRelationPerspectiveView.tsx`（`U-08`） | **v2.5 対象** | `U-14`, `U-15`, `U-17〜U-27` | `U08-C01〜02`, `UXL1-15`, `UXL2-18`, `UXL3-09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#34** | `src/components/pure/ClaimsMatrixPerspectiveView.tsx`（`U-09`） | **v2.5 対象** | `U-15`, `U-17`, `U-20`, `U-21`, `U-25`, `U-26`, `U-27` | `U09-C01`, `UXL1-16`, `UXL2-19`, `UXL3-08` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#35** | `src/components/pure/EgovCachedLawsPanel.tsx`（`U-10`） | **v2.6 移行予定** | —（基礎部品全面置換は `v2.6`・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |
| **#36** | `src/components/pure/UnifiedModelessWindowFrame.tsx`（`U-11`） | **v2.5 対象** | `U-17`, `U-18`, `U-27` | `U11-C01`, `UXL1-17`, `UXL2-20` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#37** | `src/components/pure/AiProposalBatchQueueView.tsx`（`U-12`） | **v2.5 対象** | `U-17`, `U-21`, `U-25`, `U-26`, `U-27` | `UXL2-21` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#38** | `src/components/pure/AiComposerSettingsBar.tsx`（`U-13`） | **v2.5 対象** | `U-17`, `U-18`, `U-21` | `UXL2-22` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#39** | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx`（`U-14`） | **v2.5 対象** | `U-17`, `U-25` | `U14-C01〜02`, `U14-F01`, `UXL1-18`, `UXL2-23`, `UXL3-07/08` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#40** | `src/components/pure/HumanFirstEntityTitle.tsx`（`U-15`） | **v2.5 対象** | 基礎長文省略・折り返し部品本体（`U-15`） | `U15-C01`, `U15-F01`, `UXL1-19`, `UXL2-24`, `UXL3-09` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |
| **#41** | `src/components/pure/UnifiedTemporalExpressionPicker.tsx`（`U-16`） | **v2.5 対象** | `U-17`, `U-21`, `U-25` | `UXL2-25` | `[x] 0 件` (`UXL4-01〜09`) | `[x] 検収 Pass` |

#### 10.5 共通 UI ヘルパー（2 件：`#42〜#43`）

| # | 画面・コンポーネント（ファイルパス） | 判定区分 | 使用すべき `U-xx` | 対応実結線テスト ID | `grep` 残存 0 件確認欄 | 検収欄 |
| :-: | :--- | :---: | :--- | :--- | :---: | :---: |
| **#42** | `src/components/ui/SafeMarkdownContent.tsx` | **対象外** | —（静的 Markdown 描画専用・操作部品なし） | `V25-C09`（既存回帰ゼロ） | `[x] 0 件` (`UXL4-01〜05`) | `[x] 検収 Pass` |
| **#43** | `src/components/ui/MaskedSecretInput.tsx` | **v2.6 移行予定** | —（`v2.6` で `U-21` `UiTextField` 統合・移行台帳） | `UXL4-10`（台帳一致＆既存回帰ゼロ） | `[x] 台帳確認` (`UXL4-10`) | `[x] 検収 Pass` |

#### 10.6 横断品質検証チェックリスト（`UXQ-01〜UXQ-12`）
- [x] **`UXQ-01`** 全操作ボタン・タブ・入力のタッチ領域 `min-h-[44px]` 遵守
- [x] **`UXQ-02`** ライト／ダーク両テーマ ＆ 14/16/19px フォントサイズで視認性・コントラスト・レイアウト崩壊ゼロ
- [x] **`UXQ-03`** ライブ仮名 5 大ガード＋シート名＋`UiGlobalMessageDock`＋SVG `<title>` の実名漏洩 0 件
- [x] **`UXQ-04`** ゼロピル（`rounded-full` 0 件）・`border-l-4` 0 件・生 HEX/rgba 0 件・生 Tailwind `z-*` 0 件
- [x] **`UXQ-05`** `window.alert`/`confirm`/`open`・`dangerouslySetInnerHTML`・内部管理 ID 露出 0 件
- [x] **`UXQ-06`** 60 文字超無空白日本語・長大 URL で HTML/SVG とも右側 はみ出し 0 件
- [x] **`UXQ-07`** 厳密 3 層 9 段階 `WORKSPACE_LAYER_Z_INDEX` 単調増加（中間層が最前面 3 要素を覆わない）
- [x] **`UXQ-08`** `UiGlobalMessageDock` が左サイドバー開閉（`256px ⇄ 56px`）に完全追従し被り 0 件
- [x] **`UXQ-09`** `Alt+ホイール` が仕様・テスト・実装のいずれにも存在しないこと
- [x] **`UXQ-10`** 既存 180 要件（`REQ-001〜REQ-180`）の到達性・機能非削除 100% 維持
- [x] **`UXQ-11`** `.shokoban-vault 1.0.0` 旧データ無破壊後方互換マイグレーション確認 ＆ `security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃回帰 0 件
- [x] **`UXQ-12`** `npm run format:check`・`npm run lint`（`[UI/FOUNDATION-ONLY]` 含む）・`npm run test`・`npm run build` 全 4 ゲート 0 エラー

---

### 11. 実装・検証対象ファイル一覧（v2.5：`Phase 5` Red・`Phase 6` Green 以降）

- **新規・更新テストファイル（`Phase 5` Red：計 23 ファイル）**:
  - 新規ドメインテスト（1）: `src/domain/graph/__tests__/workspaceSheetEngine.test.ts`
  - 既存ドメインテスト更新（2）: `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`, `src/domain/graph/__tests__/nodeMultiPerspectiveLayoutEngine.test.ts`
  - 新規基礎 UI 部品単体テスト（11）: `src/components/primitives/__tests__/Ui{Button,DropdownMenu,SegmentedTabs,CommandBar,FormControls,OverlayContainers,GlobalMessageDock,SheetTabBar,FeedbackPrimitives,SurfaceCard,BadgeAndSvgText}.test.tsx`
  - 既存純粋 UI 部品テスト更新（8）: `src/components/pure/__tests__/{CanvasNodeCardAndOnNodeMenu,CanvasDualFilterBar,TimelinePerspectiveView,ActorRelationPerspectiveView,ClaimsMatrixPerspectiveView,UnifiedModelessWindowFrame,UnifiedInteractiveCanvasViewport,HumanFirstEntityTitle}.test.tsx`
  - 新規統合・UXJ・横断監査テスト（1）: `src/components/ui/__tests__/v25SpatialShellMultiSheetAndPrimitives.test.tsx`
- **新規・更新プロダクションコード ＆ 承認済 L1（`Phase 6` Green：計約 44 ファイル）**:
  - ドメイン・ストア層（4〜5）: `src/domain/graph/workspaceSheetEngine.ts`（新規）, `src/domain/config/workspaceFlowAndWindowPolicy.ts`, `src/domain/graph/nodeMultiPerspectiveLayoutEngine.ts`, `src/store/contracts.ts`（`CaseRecord` 任意 2 フィールド確認済）, `src/store/useCaseStore.ts` / 関連スライス（シート永続アクション）
  - 新設基礎 UI コンポーネント層（11＋index）: `src/components/primitives/Ui*.tsx` 全 11 ファイル
  - 既存中核ワークスペース移行（25）: Phase 0C §2.2〜2.4 の v2.5 対象全 25 ファイル
  - 承認済 L1 改定（2）: `docs/norms/ENGINEERING_PRINCIPLES.md`, `scripts/check-architecture.mjs`（`[UI/FOUNDATION-ONLY]` 機械強制＋17 ファイル移行台帳）
