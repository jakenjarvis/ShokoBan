# 詳細テスト設計書 v2.7: 全ポップアップ・メニュー・シート・ノード操作・モーダル実ブラウザ網羅検証（`M-08`）＆ 共通オーバーレイ表示構造根治（`REQ-194〜REQ-197`）

> **位置づけ**: 本書は Phase 2（IF 再監査・全 11 項目 Pass 確定ロック）完了後の正本 IF 定義書（`D-33 Rev.19` / `U-18 Rev.2` / `U-22 Rev.2` / `U-24 Rev.2` / `U-11 Rev.5`）および承認済差分仕様（[`CHANGE-v2.7-popup-sweep-and-overlay-remediation.md`](../changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation.md) / [`CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md`](../changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md)）を SSOT とした、v2.7 テスト設計正本である。
> **作成規律**: [`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) §4 の標準テンプレートに従い、**Stage A（Phase 4A: Confirmation）**・**Stage B（Phase 4B: Black-Box Falsification）**・**Stage B-2（Phase 4C: UX/UI 5 層検証＆56 行検収チェックリスト）** を独立したフェーズとして段階追記する。

---

## Stage A（Phase 4A: Confirmation テスト設計）: 仕様準拠の確認

> **担当ペルソナ**: Confirmation 担当（ドメインアナリスト／テストアーキテクト）
> **対象 SSOT**: `docs/SPECIFICATION.md`（読取専用）・`docs/UX_UI_SPEC.md`（読取専用）・承認済 `CHANGE-v2.7`（`REQ-194〜REQ-197`, `AC-01〜AC-08`）・確定ロック済 `D-33 Rev.19` / `U-18 Rev.2` / `U-22 Rev.2` / `U-24 Rev.2` / `U-11 Rev.5`

### 1. Context & Existing Tests Analysis（既存テスト構造と方針）

既存リポジトリのテスト構造・フレームワーク・規約を実ファイル確認した結果を以下へ記録する。

1. **ユニット／統合テスト基盤（Vitest）**:
   - **テストランナー**: Vitest `5.1.2`（`npm run test` → `vitest run`）。`src/**/__tests__/*.test.ts(x)` に配置。
   - **命名・記述規約**: `describe('...', ...)` 配下に `it('[Confirmation] ...')`・`it('[Falsification #N] ...')` のペルソナタグ、AAA パターン（Arrange / Act / Assert）、境界・列挙網羅の `it.each(...)`、1 テスト 1 責務、Fixture 最小化・完全独立性を採用。
   - **UI テスト環境の 2 パターン**:
     - `renderToStaticMarkup`（SSR 静的検証）: 既存 `src/components/primitives/__tests__/UiDropdownMenu.test.tsx`・`UiOverlayContainers.test.tsx`・`UiSheetTabBar.test.tsx` で採用。
     - `// @vitest-environment jsdom` + `@testing-library/react` + `@testing-library/user-event`: ブラウザ実 DOM（React Portal `ownerDocument.body`、`getBoundingClientRect` 計測、`resize` / `scroll` / `Escape` イベント、フォーカス復帰、親コンテナ実配線）を検証するファイルで採用。
2. **既存関連テストのカバレッジと改修箇所**:
   - `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`: `D-33` Rev.1〜Rev.18 を網羅済。Rev.19 新設の `POPOVER_*` 4 定数および `computeAnchoredPopoverLayout(input)` は未カバーのため追加する。
   - `src/components/primitives/__tests__/UiDropdownMenu.test.tsx`: 既存は `renderToStaticMarkup` のみ。`U-18 Rev.2` は SSR 互換（`ownerDocument.body` 未取得時インラインフォールバック）を維持しつつ、jsdom 実 DOM テスト（`UiDropdownMenuPortal.test.tsx` 新設または jsdom スイート）で React Portal 描画・`D-33` Flip/Clamp・`data-popover-*` 属性・`defaultView` リサイズ/スクロール追従・`Escape` 閉鎖＆`stopPropagation`・フォーカス復帰を検証する。
   - `src/components/primitives/__tests__/UiOverlayContainers.test.tsx`: 既存 39・67 行目の `<UiDrawerPanel>` 呼出に `layer` Prop が無いため、`U-22 Rev.2` 必須 `layer: UiDrawerLayer` 導入に伴い `layer="middle"` へ同期し、`layer="foreground"`（単一 `fixed inset-0` ラッパー・`foregroundGlobalPopover: 45`・`aria-modal="true"`・バックドロップクリック閉鎖/`closeOnBackdropClick={false}`・`data-drawer-layer`）の jsdom テストを追加する。
   - `src/components/primitives/__tests__/UiSheetTabBar.test.tsx`: 既存は静的マークアップ＋D&D 判定のみ。`U-24 Rev.2` の `⋯` 操作メニューおよび `＋ シート追加` メニューが `layer="foreground"`・`placement="top-start"` で `ownerDocument.body` ポータル展開されることを jsdom テストで検証する。
   - `src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx`: `U-11 Rev.5` の `tabIndex={-1}`・`Escape` キー閉鎖（内側 `U-18` 配置メニュー展開中は内側優先閉鎖で窓を誤閉鎖しない）・配置メニュー `layer="foreground"` ポータル展開を追加検証する。
3. **実ブラウザ視覚・品質検証基盤（Playwright）**:
   - `playwright.config.ts`（L1・編集禁止）: `testDir: './e2e'`、`testMatch: '**/*.e2e.ts'`、`workers: 1`、`timeout: 45_000`、`reducedMotion: 'reduce'`、`serviceWorkers: 'block'`。
   - `e2e/helpers/qualityMetrics.ts`: 現行 `M-01〜M-07`（横溢れ・見切れ・重なり・モバイル 44px・固定ヘッダー `<= 15%`・テーマ/フォント・仮名漏洩・通信/コンソールエラー・axe-core）を実装済。v2.7 で新メトリクス **`M-08`（Popup/Overlay Visibility & Anti-Clipping Guard）** を追加する。
   - `e2e/helpers/visualReportBuilder.ts`: 現行 4 カテゴリ（`standalone` / `workspace` / `overlay` / `quality`・28 件）を出力。v2.7 で 3 新カテゴリ（`popup` / `sheet` / `node-overlay`・32 件）を追加し、全 60 シナリオを単一 `visual-site/latest/manifest.json`（`schemaVersion: 2`）＆ `visual-site/index.html` へ統合出力する。
   - `e2e/visual-smoke.e2e.ts`（既存 28 件・完全維持）に加え、新規 `e2e/popup-sweep.e2e.ts`（32 件）を追加し、同一マニフェスト集計ヘルパーへ記録する。

---

### 2. Requirements & Domain Model（要件・契約・ドメインモデル）

| 要件 ID | 対象責務部品 / 資産 | コアドメインモデル・契約要約 | 対応 AC |
| :---: | :--- | :--- | :---: |
| **`REQ-194`** | `D-33 Rev.19`, `U-18 Rev.2`, `U-25` | `AnchoredPopoverPlacement = 'bottom-start' \| 'bottom-end' \| 'top-start' \| 'top-end'`、`POPOVER_VIEWPORT_MARGIN_PX = 8`、`POPOVER_TRIGGER_GAP_PX = 4`、`POPOVER_MIN_HEIGHT_PX = 96`、`POPOVER_MAX_VIEWPORT_HEIGHT_RATIO = 0.7`、`computeAnchoredPopoverLayout(input): Result<AnchoredPopoverLayout>`。`U-18`（`UiDropdownMenu` / `UiPopoverPanel`）および `U-25`（`UiHelpPopover`）を `triggerRef.current.ownerDocument.body` ポータル（`position: fixed`・同一 `WORKSPACE_LAYER_Z_INDEX` 定数・z-index 算術ゼロ・`data-popover-portal`/`layer`/`placement`）＋`defaultView` リサイズ/スクロール/Esc 追従＋フォーカス復帰へ刷新。グローバル `window.`/`document.` 参照ゼロ。 | `AC-01`, `AC-02`, `AC-08` |
| **`REQ-195`** | `U-22 Rev.2`, `U-24 Rev.2`, `U-11 Rev.5`, `AppShell`, `NodeGraphView`, `AiConsultantPanel`, `ModelessWindowContext` / `Host` | ①`U-22` `UiDrawerPanel` へ必須 `layer: UiDrawerLayer`（`'middle'`=`25` / `'foreground'`=`45` 単一 `fixed inset-0` ラッパー＋バックドロップ・`data-drawer-layer`・`primitives/index.ts` 再公開）を追加し全 6 呼出元へ配線。②`U-24` シート `⋯` / `＋ シート追加` を `layer="foreground"`・`placement="top-start"` 化。③`U-11` に `tabIndex={-1}`・`Escape` 閉鎖（内側メニュー優先保護）・配置メニュー `layer="foreground"` 化。④`NodeGraphView` ノード 1 回クリック下部コンテキストアクションバーを右下ズーム HUD（`U-14`）および狭幅 `375×812` と物理非重複化。 | `AC-02`, `AC-03`, `AC-08` |
| **`REQ-196`** | `e2e/helpers/qualityMetrics.ts`, `e2e/helpers/visualReportBuilder.ts`, `e2e/popup-sweep.e2e.ts`, `docs/TEST_DESIGN.md` | ポップアップ専用 DOM 自動異常検知メトリクス `M-08`（`M-08a` 実測サイズ `>= 80×40px`、`M-08b` 祖先 `overflow` 非クリッピング可視率 `>= 0.98`、`M-08c` ビューポート 4 辺収容、`M-08d` 最前面 `elementFromPoint` 非遮蔽ヒットテスト、`M-08e` 閉鎖後消失＆残骸ゼロ）を新設。100% 合成デモデータ限定で既存 28＋新規 32＝全 60 シナリオを統合 `manifest.json` ＆ GitHub Pages ギャラリーへ出力。 | `AC-04`, `AC-05`, `AC-06` |
| **`REQ-197`** | 全対象共通部品・親コンテナ・CI ゲート | 全 60 シナリオ `passed === expectedTotal`・`failed === 0`・`skipped === 0`・`unexecuted === 0`・`M-01〜M-08` 全違反 `0` 件・AI 実 PNG 目視崩れ `0` 件・ローカル＆CI 品質ゲート全通過を達成。 | `AC-07`, `AC-08` |

---

### 3. State Machine & Decision Table（状態遷移と判定表）

#### 3.1 `D-33 Rev.19` `computeAnchoredPopoverLayout` 上下反転（Flip）・高さ上限・4 辺クランプ判定表

| 希望 `placement` | 余白条件（`desiredHeight = min(popoverSize.height, globalMaxHeight)`） | `resolvedPlacement` | `flippedVertically` | `maxHeight` 決定式 | 水平基準 `rawLeft` |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `bottom-start` | `spaceBelow >= desiredHeight \|\| spaceBelow >= spaceAbove` | `bottom-start` | `false` | `spaceBelow >= min(96, globalMaxHeight) ? min(globalMaxHeight, spaceBelow) : globalMaxHeight` | `triggerRect.left` |
| `bottom-start` | `spaceBelow < desiredHeight && spaceAbove > spaceBelow` | `top-start` | `true` | `spaceAbove >= min(96, globalMaxHeight) ? min(globalMaxHeight, spaceAbove) : globalMaxHeight` | `triggerRect.left` |
| `bottom-end` | `spaceBelow >= desiredHeight \|\| spaceBelow >= spaceAbove` | `bottom-end` | `false` | `spaceBelow` 基準（同上） | `triggerRect.left + triggerRect.width - effectiveWidth` |
| `bottom-end` | `spaceBelow < desiredHeight && spaceAbove > spaceBelow` | `top-end` | `true` | `spaceAbove` 基準（同上） | `triggerRect.left + triggerRect.width - effectiveWidth` |
| `top-start` | `spaceAbove >= desiredHeight \|\| spaceAbove >= spaceBelow` | `top-start` | `false` | `spaceAbove` 基準（同上） | `triggerRect.left` |
| `top-start` | `spaceAbove < desiredHeight && spaceBelow > spaceAbove` | `bottom-start` | `true` | `spaceBelow` 基準（同上） | `triggerRect.left` |
| `top-end` | `spaceAbove >= desiredHeight \|\| spaceAbove >= spaceBelow` | `top-end` | `false` | `spaceAbove` 基準（同上） | `triggerRect.left + triggerRect.width - effectiveWidth` |
| `top-end` | `spaceAbove < desiredHeight && spaceBelow > spaceAbove` | `bottom-end` | `true` | `spaceBelow` 基準（同上） | `triggerRect.left + triggerRect.width - effectiveWidth` |

#### 3.2 `U-18`（ポータル開閉）＆ `U-11`（モーダレス窓 `Escape` 協調）状態遷移表

| 現在状態 | ユーザー操作 / イベント | 次状態 | 期待副作用 |
| :--- | :--- | :--- | :--- |
| `U-18` 閉 | トリガー押下 | 開（ポータル展開） | `ownerDocument.body` 直下にバックドロップ＋パネルを同一 `WORKSPACE_LAYER_Z_INDEX`（`28` or `45`）・`position: fixed` で描画、`data-popover-portal="true"`・`data-popover-layer`・`data-popover-placement` を付与 |
| `U-18` 開 | `defaultView` `resize` または capture `scroll` | 開（座標再計算） | `triggerRef.current.getBoundingClientRect()` を再計測し `D-33.computeAnchoredPopoverLayout` で `left`/`top`/`maxWidth`/`maxHeight` 更新 |
| `U-18` 開 | `Escape` キー押下 | 閉 | `event.stopPropagation()` で親 `U-11` 窓への波及を遮断し、パネル＆バックドロップを除去し、トリガー要素へフォーカス復帰 |
| `U-18` 開 | バックドロップクリック / 項目選択（`closeOnSelect !== false`） | 閉 | パネル＆バックドロップを除去（残骸ゼロ）、必要に応じて `onSelect()` 発火・フォーカス復帰 |
| `U-11` 窓フォーカス中（内側 `U-18` 閉） | `Escape` キー押下 | 窓閉鎖要求 | `onClose(instance.id)` を 1 回呼出 |
| `U-11` 窓フォーカス中（内側 `U-18` 配置メニュー開） | `Escape` キー押下 | 配置メニューのみ閉鎖（窓維持） | 内側 `U-18` が先に閉じ `stopPropagation` するため、`U-11` の `onClose` は 0 回 |

#### 3.3 `U-22` `UiDrawerPanel` レイヤー判定表

| `open` | `layer` | ルート配置・ラッパー | 適用 `zIndex` 定数（算術ゼロ） | `aria-modal` | 外側バックドロップクリック |
| :---: | :---: | :--- | :--- | :---: | :--- |
| `false` | 任意 | `null`（DOM 非描画） | — | — | — |
| `true` | `'middle'` | `aside` 単独（中間層） | `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel` (`25`) | `false`（未設定可） | なし（キャンバス操作を遮らない） |
| `true` | `'foreground'` | 単一 `fixed inset-0` ラッパー（バックドロップ先・ドロワー本体後） | `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover` (`45`) | `'true'` | `closeOnBackdropClick !== false` なら `onClose()` 呼出 |

---

### 4. Confirmation Test Matrix（仕様準拠・AC 1 対 1 テストマトリクス — 全 28 ケース）

#### 4.1 `D-33 Rev.19`（`WorkspaceFlowAndWindowPolicy.computeAnchoredPopoverLayout` — 8 ケース）

| Test ID | 対象契約メソッド / 定数 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`D33-V27-C01`** | `POPOVER_*` 契約 4 定数 | 4 定数を検査 | `POPOVER_VIEWPORT_MARGIN_PX === 8`, `POPOVER_TRIGGER_GAP_PX === 4`, `POPOVER_MIN_HEIGHT_PX === 96`, `POPOVER_MAX_VIEWPORT_HEIGHT_RATIO === 0.7` であること | `AC-01` |
| **`D33-V27-C02`** | `computeAnchoredPopoverLayout`（全 4 配置・余裕あり） | `1280×800` 中央付近トリガー（`left: 500, top: 360, width: 120, height: 44`）、`popoverSize: { width: 260, height: 220 }` で `it.each(['bottom-start', 'bottom-end', 'top-start', 'top-end'])` 実行 | 全 4 配置で `ok`・`flippedVertically === false`・`resolvedPlacement === placement`、`bottom-*` は `top === 408`、`top-*` は `top === 136`、`*-start` は `left === 500`、`*-end` は `left === 360` であること | `AC-01` |
| **`D33-V27-C03`** | `computeAnchoredPopoverLayout`（下部余白不足 → 上へ Flip） | `1280×800` 最下部シートバー位置トリガー（`top: 756, height: 44`）、`placement: 'bottom-start'`、`popoverSize: { width: 240, height: 260 }` | `ok`・`resolvedPlacement === 'top-start'`・`flippedVertically === true`・`top === 756 - 4 - 260 = 492`・`top + 260 <= 800` であること | `AC-01`, `AC-02` |
| **`D33-V27-C04`** | `computeAnchoredPopoverLayout`（上部余白不足 → 下へ Flip） | `1280×800` 最上部ヘッダー位置トリガー（`top: 4, height: 44`）、`placement: 'top-end'`、`popoverSize: { width: 280, height: 240 }` | `ok`・`resolvedPlacement === 'bottom-end'`・`flippedVertically === true`・`top === 52`・`top + 240 <= 800` であること | `AC-01`, `AC-02` |
| **`D33-V27-C05`** | `computeAnchoredPopoverLayout`（左右端 Clamp） | ①右端トリガー（`left: 1180, width: 80`、`placement: 'bottom-start'`、`popoverSize.width: 300`）、②左端トリガー（`left: 8, width: 44`、`placement: 'bottom-end'`、`popoverSize.width: 300`） | ①`left === 1280 - 8 - 300 = 972`（右端収容）、②`left === 8`（左端収容）でいずれも `left >= 0 && left + effectiveWidth <= 1280` であること | `AC-01`, `AC-02` |
| **`D33-V27-C06`** | `computeAnchoredPopoverLayout`（モバイル `375×812` 幅収容） | `viewport: { width: 375, height: 812 }`、`popoverSize: { width: 420, height: 320 }`、`placement: 'bottom-end'` | `ok`・`maxWidth === 359`（`375 - 16`）・`left === 8`・`left + maxWidth <= 375` であること | `AC-01`, `AC-02` |
| **`D33-V27-C07`** | `computeAnchoredPopoverLayout`（高身長メニューの `maxHeight` 制限） | `1280×800`、`popoverSize: { width: 280, height: 900 }`、`triggerRect: { left: 100, top: 60, width: 100, height: 44 }`、`placement: 'bottom-start'` | `ok`・`maxHeight === Math.floor(800 * 0.7) = 560`（`globalMaxHeight` 上限遵守）・`top + maxHeight <= 800` であること | `AC-01` |
| **`D33-V27-C08`** | `computeAnchoredPopoverLayout`（カスタム `marginPx` / `gapPx` / `maxHeightRatio`） | `marginPx: 12`, `gapPx: 8`, `maxHeightRatio: 0.5` を指定して実行 | `maxWidth === viewport.width - 24`、`top` に `gap = 8`、`maxHeight <= Math.floor(viewport.height * 0.5)` が正確に反映されること | `AC-01` |

#### 4.2 `U-18 Rev.2`（`UiDropdownMenu` ＆ `UiPopoverPanel` ポータル描画・追従・閉鎖 — 7 ケース）

| Test ID | 対象契約要素 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`U18-V27-C01`** | `UiDropdownMenu` ポータル描画（`ownerDocument.body`） | jsdom 環境で親に `overflow: hidden` コンテナを配置し、その内部に `UiDropdownMenu`（`layer="foreground"`, `placement="top-start"`）を描画してトリガーをクリック | `role="menu"` パネルが親コンテナ外かつ `document.body` 直下のポータル要素として描画され、`data-popover-portal="true"`・`data-popover-layer="foreground"`・`data-popover-placement`・`position: fixed`・`z-index: 45` が付与されること | `AC-01`, `AC-02` |
| **`U18-V27-C02`** | `UiPopoverPanel` ポータル描画 ＆ `layer` 分離 | jsdom 環境で `UiPopoverPanel`（`layer="middle"` と `layer="foreground"`）を展開描画 | 双方とも `document.body` ポータル＋`position: fixed` で描画され、`middle` は `z-index: 28`（`canvasMiddlePopover`）・`data-popover-layer="middle"`、`foreground` は `z-index: 45`（`foregroundGlobalPopover`）・`data-popover-layer="foreground"` であること | `AC-01`, `AC-02` |
| **`U18-V27-C03`** | バックドロップ ＆ パネルの z-index 算術ゼロ DOM 順序 | 展開中のポータル要素を検査 | バックドロップとパネル双方が同一の `WORKSPACE_LAYER_Z_INDEX` 定数値を持ち、DOM 順序でバックドロップがパネル本体より前に配置されていること | `AC-01`, `AC-08` |
| **`U18-V27-C04`** | `D-33` 連動自動 Flip / Clamp 座標適用 | トリガーの `getBoundingClientRect()` を最下部右端へモックし、`placement="bottom-start"` で開く | パネルの `style.top` / `style.left` / `style.maxWidth` / `style.maxHeight` が `D-33.computeAnchoredPopoverLayout` の出力と一致し、`data-popover-placement="top-start"` へ自動反転すること | `AC-01`, `AC-02` |
| **`U18-V27-C05`** | `defaultView` `resize` / capture `scroll` 追従再計算 | 展開中にトリガーの `getBoundingClientRect()` を変更し、`defaultView` で `resize` および `scroll` イベントを発火 | パネルの `style.left` / `style.top` が新しいトリガー位置へ追従更新されること | `AC-01` |
| **`U18-V27-C06`** | `Escape` 閉鎖・`stopPropagation`・フォーカス復帰 | 展開状態で `Escape` キーを押下（親要素に `onKeyDown` スパイ配置） | メニューが閉じ、バックドロップが DOM から完全消失し、親の `onKeyDown` へ波及せず（または `stopPropagation` 済）、トリガーボタンへフォーカスが復帰すること | `AC-01`, `AC-03` |
| **`U18-V27-C07`** | バックドロップクリック・項目選択閉鎖・`UiHelpPopover`（`U-25`）継承 | ①バックドロップクリック、②`closeOnSelect: true` 項目クリック、③`UiHelpPopover` 展開→`Escape` 閉鎖 | いずれも確実に閉鎖して残骸バックドロップ 0 件、かつ `UiHelpPopover` も `data-popover-portal="true"` でポータル展開されること | `AC-01`, `AC-02` |

#### 4.3 `U-22 Rev.2`（`UiDrawerPanel` 必須 `layer: UiDrawerLayer` ＆ 2 層分離 — 4 ケース）

| Test ID | 対象契約要素 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`U22-V27-C01`** | `UiDrawerPanel` `layer="middle"`（3 辺対応） | `it.each(['left', 'right', 'bottom'])` で `layer="middle"` 描画 | `z-index: 25`（`canvasMiddlePanel`）・`data-drawer-layer="middle"`・`overscroll-contain`・`data-overlay-scroll-container="true"` が付与され、前面バックドロップを生成しないこと | `AC-03` |
| **`U22-V27-C02`** | `UiDrawerPanel` `layer="foreground"`（単一 `fixed inset-0` ラッパー） | `it.each(['left', 'right', 'bottom'])` で `layer="foreground"` 描画 | 単一 `fixed inset-0` ラッパーに `z-index: 45`（`foregroundGlobalPopover`・算術ゼロ）が適用され、`role="dialog"`・`aria-modal="true"`・`data-drawer-layer="foreground"` が付与されること | `AC-03` |
| **`U22-V27-C03`** | `layer="foreground"` バックドロップクリック ＆ `Escape` 閉鎖 | jsdom 環境で `layer="foreground"` 展開 → バックドロップクリック／`Escape` キー押下 | `onClose` が各 1 回呼ばれること | `AC-03` |
| **`U22-V27-C04`** | `primitives/index.ts` バレル再公開 | `src/components/primitives/index.ts` から `UiDrawerPanel`・`UiDropdownMenu`・`UiPopoverPanel` および型 `UiDrawerLayer` がインポート可能であることを確認 | 型・ランタイムエクスポートともに欠落ゼロであること | `AC-08` |

#### 4.4 `U-24 Rev.2`（`UiSheetTabBar` シートメニュー前面ポータル化 — 3 ケース）

| Test ID | 対象契約要素 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`U24-V27-C01`** | 永続シート `⋯` 操作メニューの前面ポータル展開 | jsdom 環境で `UiSheetTabBar` を描画し、シート `⋯` メニューボタンをクリック | `document.body` 直下へ `data-popover-portal="true"`・`data-popover-layer="foreground"`（`z-index: 45`）で展開し、「名前を変更」「複製」「削除」全項目が操作可能であること | `AC-02` |
| **`U24-V27-C02`** | `＋ シート追加` メニューの前面ポータル展開 | jsdom 環境で「シート追加」ボタンをクリックし、任意のシート種別を選択 | `document.body` 直下へ `data-popover-portal="true"`・`data-popover-layer="foreground"`（`z-index: 45`）で全 12 種カタログが展開し、選択で `onAddSheet(sheetKind)` が呼ばれ閉じること | `AC-02` |
| **`U24-V27-C03`** | 最後 1 枚削除保護 ＆ 仮名維持 | 1 枚のみの状態で `⋯` メニュー展開 | 「削除」項目が `disabled` で選択不可、`formatSheetTitle` が反映され実名漏洩ゼロであること | `AC-02` |

#### 4.5 `U-11 Rev.5`（`UnifiedModelessWindowFrame` `Escape` 閉鎖＆配置メニューポータル — 3 ケース）

| Test ID | 対象契約要素 | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`U11-V27-C01`** | 窓ルート `tabIndex={-1}` ＆ `Escape` キー閉鎖 | jsdom 環境で `UnifiedModelessWindowFrame` を描画・フォーカスし、`Escape` キーを押下 | `data-modeless-window="true"` に `tabIndex={-1}` があり、`onClose(instance.id)` が 1 回呼ばれること | `AC-03` |
| **`U11-V27-C02`** | ヘッダー「ウィンドウ配置」メニューの前面ポータル展開 | jsdom 環境でヘッダーの「ウィンドウ配置」トリガーをクリックし、`viewport` / `dock-right` を選択 | 窓本体の `overflow-hidden` 外（`document.body` ポータル・`data-popover-layer="foreground"`）へ 5 配置オプションが展開し、選択で `onChangePlacement(instance.id, nextPlacement)` が呼ばれること | `AC-03` |
| **`U11-V27-C03`** | 内側配置メニュー展開中の `Escape` 優先閉鎖保護 | 配置メニューを開いた状態で `Escape` キーを押下 | 配置メニューのみが閉じ、`U-11` の `onClose` は `0` 回（窓は維持）であること。続けて 2 回目の `Escape` で `onClose` が 1 回呼ばれること | `AC-03` |

#### 4.6 実ブラウザ `M-08` ＆ マニフェスト集計ヘルパー確認（`V27-E2E` — 3 ケース）

| Test ID | 対象モジュール | 入力・操作（Arrange / Act） | 期待結果（Assert） | 対応 AC |
| :--- | :--- | :--- | :--- | :---: |
| **`V27-E2E-C01`** | `e2e/helpers/visualReportBuilder.ts` | 7 カテゴリ（既存 4＋新 3: `popup` / `sheet` / `node-overlay`）全 60 件 Pass レコードで `buildVisualManifestV2`・HTML 生成を実行 | `summary.expectedTotal === 60`・`passed === 60`・`failed === 0`・`unexecuted === 0`・`allPassed === true`、全 7 カテゴリの集計が一致し、HTML に 7 カテゴリ見出しが含まれること | `AC-05`, `AC-06` |
| **`V27-E2E-C02`** | `e2e/helpers/qualityMetrics.ts`（`M-08` 判定純粋関数） | 正常なポップアップ幾何スナップショット（幅 `>= 80`・高 `>= 40`・祖先交差率 `1.0`・ビューポート 4 辺収容・全ヒット点 OK・閉鎖確認済）を評価 | `M-08` 失敗配列が空（`0` 件）かつメトリクススナップショットへ `popupCheckCount` / `popupViolationCount: 0` が記録されること | `AC-04` |
| **`V27-E2E-C03`** | `e2e/helpers/qualityMetrics.ts`（`M-08` 要素非重複判定） | ノードコンテキストアクションバーと右下ズーム HUD の非重複矩形を評価 | 重なり面積 `0px²` として Pass すること | `AC-03`, `AC-04` |

#### 4.7 受け入れ条件（`AC-01〜AC-08`）1 対 1 トレーサビリティ表

| AC ID | 対応要件 | Phase 4A Confirmation カバー Test ID | Phase 4B / 4C / 9 / 10 補完範囲 |
| :---: | :---: | :--- | :--- |
| **`AC-01`** | `REQ-194` | `D33-V27-C01〜C08`, `U18-V27-C01〜C07` | Phase 4B 境界破壊＋Phase 4C 層 4 `[UI/PURE-COMPONENT]` / `[HARDCODE/Z-INDEX]` `grep` 0 件 |
| **`AC-02`** | `REQ-194` | `D33-V27-C03〜C06`, `U18-V27-C01〜C07`, `U24-V27-C01〜C03` | Phase 4C 層 2 親コンテナ実配線＋層 5 Playwright `popup-*` / `sheet-*` 17 シナリオ `M-08` |
| **`AC-03`** | `REQ-195` | `U18-V27-C06`, `U22-V27-C01〜C03`, `U11-V27-C01〜C03`, `V27-E2E-C03` | Phase 4C 層 2 `NodeGraphView`/`AppShell`/`AiConsultantPanel` 配線＋層 5 `node-overlay` 15 シナリオ |
| **`AC-04`** | `REQ-196` | `V27-E2E-C02`, `V27-E2E-C03` | Phase 4B `M-08a〜e` 違反検知破壊テスト＋`docs/TEST_DESIGN.md §42` 正式明記 |
| **`AC-05`** | `REQ-196` | `V27-E2E-C01` | Phase 4C 層 5 `e2e/popup-sweep.e2e.ts`（32 新規＋28 既存＝全 60 シナリオ） |
| **`AC-06`** | `REQ-196` | `V27-E2E-C01` | Phase 9 停止ゲート②-V 後の統合 `ShokoBan CI` 全 3 ジョブ `success`＋公開 `manifest.json` 確認 |
| **`AC-07`** | `REQ-197` | —（CI 全 60 件 Pass＋AI 実 PNG 目視専用） | Phase 10 検収（`60/60 Pass`・`M-01〜M-08` 0 違反・AI 実 PNG 全数目視崩れ 0 件） |
| **`AC-08`** | `REQ-194〜197` | `U18-V27-C03`, `U22-V27-C04` | Phase 9 ローカル全 4 ゲート＋CI `verify` 全 Pass（既存 193 要件デグレ 0 件） |

---

### 5. Missing Requirements（仕様の曖昧さと明示した仮定／差戻要否判定）

Phase 2 再監査 Pass（11/11）済みの確定 SSOT を精査した結果、**ブロッキングとなる仕様未定義・矛盾は 0 件（Phase 0B / Phase 0C / Phase 1 への差戻不要）** である。設計上の明示仮定を以下に記録する。

1. **仮定 A-01（SSR / `renderToStaticMarkup` 環境の後方互換フォールバック）**: `U-18`（`UiDropdownMenu` / `UiPopoverPanel`）はブラウザ・jsdom 環境で `triggerRef.current?.ownerDocument.body` が取得できる場合は常に `createPortal`（`position: fixed` ＋ `data-popover-portal="true"`）で描画し、SSR（`renderToStaticMarkup`）で `triggerRef.current === null` の場合のみ安全にインライン描画へフォールバックすることで既存 SSR テスト群の非破壊互換を保つ。
2. **仮定 A-02（`viewport` 寸法の下限）**: `D-33.computeAnchoredPopoverLayout` は `viewport.width >= 1` かつ `viewport.height >= 1`（有限正数）を前提とし、極小値（例：`20×20` や `1×1`）でも `1 <= maxWidth <= viewport.width` かつ `1 <= maxHeight <= viewport.height` を維持する（`0` 以下・`NaN`・`Infinity` は `INVALID_INPUT`）。
3. **仮定 A-03（Playwright `visual-smoke.e2e.ts` と `popup-sweep.e2e.ts` の単一マニフェスト統合）**: `playwright.config.ts`（L1・編集禁止）は `testMatch: '**/*.e2e.ts'` かつ `workers: 1` で順次実行されるため、`visual-smoke.e2e.ts`（28 件）と `popup-sweep.e2e.ts`（32 件）は共通の進捗レコード JSONL / 集計ヘルパー（`e2e/helpers/visualReportBuilder.ts`）へ追記し、`expectedCaseIds` を全 60 件として `visual-site/latest/manifest.json` ＆ `visual-site/index.html` を毎回決定論的に再構築する（先頭実行スイートの開始時のみ前回一時ファイルをクリア）。

---

## Stage B（Phase 4B: Black-Box Falsification テスト設計）: 契約・仕様の破壊

> **担当ペルソナ**: Black-Box Falsification 担当（Adversarial Tester / シニア QA）
> **思考原則**: 実装コードを見ず・書かず、Phase 2 確定 IF 定義書（`D-33 Rev.19` / `U-18 Rev.2` / `U-22 Rev.2` / `U-24 Rev.2` / `U-11 Rev.5`）・`M-08` 仕様・[`security_spec.md`](../../security_spec.md) の契約境界を悪意を持って破る入力・境界・状態遷移・攻撃ベクトルを 11 項目チェックリストと Mutation 観点で網羅設計する。

### 6. Edge Cases & Failure Scenarios（11 項目エッジケースチェックリスト監査 ＆ 外部コンテキスト除外境界）

#### 6.1 11 項目エッジケースチェックリスト（全項目監査）

- [x] **#1 Null / Empty / Blank**: `items: []` 空ドロップダウン、幅/高さ `0` の `triggerRect`（テスト環境 `getBoundingClientRect()` 既定 `0×0`）、`null`/`undefined` 入力、`ownerDocument.body` 未取得 SSR 環境（`D33-V27-F01`, `U18-V27-F01`, `U18-V27-F02`, `V27-E2E-F01`）
- [x] **#2 最小値 / 最大値 / 範囲外**: `viewport` `<= 0` / 極小 `20×20` / `320×480`、`popoverSize` `<= 0` / 画面超過 `2000×2000`、`marginPx < 0` / `marginPx * 2 >= viewport.width`、`gapPx < 0`、`maxHeightRatio <= 0` / `> 1`、`NaN` / `Infinity` / `-Infinity`、画面外トリガー（`left: -500`, `top: 5000`）（`D33-V27-F01〜F05`, `V27-E2E-F01`）
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**: 不正 `placement` 文字列（`'center'`, `'left'`, `''`）、超長文日本語タイトル・連続英数文字列による幅膨張、絵文字・サロゲートペア含むシート名/メニュー項目（`D33-V27-F02`, `U18-V27-F03`, `U24-V27-F01`）
- [x] **#4 重複データ / 一意性制約違反**: 同名ケース ID 集計重複、複数 `UiDropdownMenu` の同時展開/連続切替、重複 `M-08` 違反サンプル上限制御（`U18-V27-F04`, `V27-E2E-F03`）
- [x] **#5 競合状態（Race Condition） / 同時更新**: 高速開閉連打・展開中連続 `resize`＋`scroll`＋アンマウント（リスナーリークゼロ）、`U-11` モーダレス窓内で配置メニュー開→`Escape` 連打のイベント伝播競合、`closeOnSelect={false}` での連続項目選択（`U18-V27-F04`, `U11-V27-F01`, `U11-V27-F02`）
- [x] **#6 リトライ / タイムアウト / 部分失敗**: `U-22` `closeOnBackdropClick={false}` 時の誤閉鎖抑止、`disabled={true}` トリガー／項目クリック時の無発火、`M-08` 閉鎖後も DOM 残骸が残るケースの確実検出（`U18-V27-F02`, `U22-V27-F01`, `V27-E2E-F02`）
- [x] **#7 トランザクションロールバック / 整合性破綻**: `U-18` アンマウント後の透明バックドロップ残存ゼロ・`defaultView` リスナー解除確認、`U-24` 空白のみインライン改名キャンセル時の元タイトル完全復元、`U-24` 最後 1 枚削除強制拒否（`U18-V27-F04`, `U24-V27-F01`）
- [x] **#8 外部サービス障害 / 遅延**: ブラウザ DOM 計測不能（`getBoundingClientRect` 全 `0` / `defaultView: null`）時の例外ゼロ・安全フォールバック描画（`U18-V27-F01`, `U18-V27-F02`）
- [x] **#9 権限エラー / 期限切れデータ / 論理削除データ**: `U-11` `canPlaceOnCanvas={false}` 時の `'canvas'` 選択肢無効化強制、`U-22` `open={false}` 時の完全非描画、`security_spec.md` 5 大不変条件・Dirty Dozen 12 攻撃非回帰（`U11-V27-F02`, `U22-V27-F02`, `V27-E2E-F04`）
- [x] **#10 大容量データ / メモリ枯渇**: 100 件超メニュー項目を含む `UiDropdownMenu` の `maxHeight` 制限と `overflow-y-auto` 収容、60 シナリオ全件集計での `manifest.json` 欠損ゼロ検証（`D33-V27-F04`, `U18-V27-F03`, `V27-E2E-F03`）
- [x] **#11 セキュリティ攻撃ベクトル（XSS / 純粋性違反 / Z-Index 算術 / 仮名漏洩 / Dirty Dozen）**: メニュー項目・タイトルへの `<script>` / `<img onerror>` XSS テキスト無害化、ライブ仮名 ON 時のシートメニュー・ポップオーバー実名 0 漏洩、`U-18`/`U-22`/`U-24`/`U-11` のグローバル `window.`/`document.`・`WORKSPACE_LAYER_Z_INDEX.* +/- N`・内部 ID・生色コード 0 件、`firestore.rules` Dirty Dozen 12 攻撃非回帰（`U18-V27-F05`, `U22-V27-F03`, `U24-V27-F01`, `V27-E2E-F04`）

#### 6.2 外部コンテキスト除外境界（IF 定義書 §3.1 準拠）
- `D-33`: 実ブラウザ DOM の `getBoundingClientRect()` 計測やポータル先要素の取得は `U-18` 側の責務のため `D-33` 単体テストの対象外。
- `U-18`: メニュー項目実行後の業務データ更新・フィルタ状態永続化・仮名辞書変換本体は呼び出し元の責務のため `U-18` 単体テストの対象外。
- `U-22`: モーダル/ドロワーの開閉状態管理・`middle` vs `foreground` の用途選択自体は親コンテナ責務のため `U-22` 単体テストの対象外（Phase 4C 層 2 で全 6 呼出元を検証）。
- `U-24` / `U-11`: 暗号化永続化・`D-37` シート遷移計算・最大 6 窓上限計算は上位ストア/`D-33`/`D-37` の責務のため各純粋部品単体テストの対象外。

---

### 7. Black-Box Falsification Test Matrix（破壊的テストマトリクス — 全 22 ケース）

#### 7.1 `D-33 Rev.19` 破壊テスト（5 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`D33-V27-F01`** | #1/#2 非有限・非正の寸法入力 | `computeAnchoredPopoverLayout` へ `viewport.width/height` が `0`, `-10`, `NaN`, `Infinity`、`popoverSize.width/height` が `0`, `-1`, `NaN`、`triggerRect.width/height` が `-1`, `NaN`、`triggerRect.left/top` が `NaN`, `Infinity` を `it.each` で投入 | 全件 `err('INVALID_INPUT')` を返し、対応する `error.field`（`viewport` / `popoverSize` / `triggerRect`）が設定されていること |
| **`D33-V27-F02`** | #2/#3 不正 `placement` / `marginPx` / `gapPx` / `maxHeightRatio` | `placement: 'center' as never`, `marginPx: -1`, `marginPx: Number.NaN`, `gapPx: -4`, `maxHeightRatio: 0`, `maxHeightRatio: -0.2`, `maxHeightRatio: 1.01`, `maxHeightRatio: Number.POSITIVE_INFINITY` を `it.each` で投入 | 全件 `err('INVALID_INPUT')`（`field: 'placement' / 'marginPx' / 'gapPx' / 'maxHeightRatio'`）を返し、境界ちょうど値 `marginPx: 0`, `gapPx: 0`, `maxHeightRatio: 1` は `ok` であること |
| **`D33-V27-F03`** | #2 極小ビューポート（`20×20` / `320×480` / `margin*2 >= viewport`） | ①`viewport: { width: 20, height: 20 }`, `marginPx: 8`, `popoverSize: { width: 300, height: 300 }`、②`viewport: { width: 10, height: 10 }`, `marginPx: 8`、③`viewport: { width: 320, height: 480 }`, `popoverSize: { width: 360, height: 500 }` | 全件 `ok` で例外ゼロ。かつ `0 <= left`, `left + Math.min(popoverSize.width, maxWidth) <= viewport.width`, `0 <= top`, `top + Math.min(popoverSize.height, maxHeight) <= viewport.height`, `1 <= maxWidth`, `1 <= maxHeight` の全収容不変条件を 100% 満たすこと |
| **`D33-V27-F04`** | #2/#10 画面外トリガー（負座標・超過座標）＆ 巨大ポップオーバー | `triggerRect` が `left: -500, top: -300`（左上外）、`left: 3000, top: 2000`（右下外）で `popoverSize: { width: 2000, height: 2000 }` を投入 | 全件 `ok` で 4 辺厳密クランプ（`0 <= left`, `left + effectiveWidth <= viewport.width`, `0 <= top`, `top + effectiveHeight <= viewport.height`）が成立すること |
| **`D33-V27-F05`** | #2 Flip 境界タイブレーク（`spaceBelow === spaceAbove`・両方 `< desiredHeight`） | `viewport: { width: 1280, height: 400 }` 中央トリガーで ①`spaceBelow === spaceAbove < desiredHeight`、②`spaceBelow === desiredHeight - 1` かつ `spaceAbove === desiredHeight`、③両側とも `< 96px` の狭小上下境界を検証 | ①同率時は無用な Flip を行わず希望側維持（`flippedVertically === false`）、②反対側が厳密に広い場合のみ Flip（`flippedVertically === true`）、③両側 `< 96px` 時は `maxHeight === globalMaxHeight` へフォールバックし潰れ（`< 96px`）を回避すること |

#### 7.2 `U-18 Rev.2` 破壊テスト（5 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`U18-V27-F01`** | #1/#8 `getBoundingClientRect` 全 `0`（テスト環境既定）＆ SSR フォールバック | ①jsdom で `getBoundingClientRect()` が `{ left:0, top:0, width:0, height:0, right:0, bottom:0 }` を返す状態で展開、②`renderToStaticMarkup` で `open={true}` 描画 | 双方とも例外ゼロでメニュー・パネルが正常描画され、非有限 `NaNpx` が `style` に一切出現しないこと |
| **`U18-V27-F02`** | #1/#6 空 `items: []`・`disabled` トリガー・`disabled` 項目 | ①`items: []` 展開、②`disabled={true}` でトリガークリック、③`disabled: true` 項目クリック | ①「選択できる項目がありません」表示かつ `Escape` 閉鎖可、②パネル非展開、③`onSelect` 呼出 0 回かつメニュー維持 |
| **`U18-V27-F03`** | #3/#10 超長文・XSS 文字列・100 件大量項目 | 100 件の項目＋`<script>alert(1)</script>` ラベル・連続 120 文字英数タイトルを投入 | XSS タグはテキストエスケープされ DOM 注入ゼロ、`overflow-y-auto overscroll-contain`・`maxHeight` 適用で 100 件でもクラッシュ・横溢れなし |
| **`U18-V27-F04`** | #4/#5/#7 高速開閉連打・アンマウント時クリーンアップ・`closeOnSelect={false}` | ①開閉 10 連打＋展開中に `resize`/`scroll` 発火後にアンマウント、②`closeOnSelect={false}` 項目クリック | ①アンマウント後に `document.body` にバックドロップ・パネル残骸が `0` 件かつ再度の `resize`/`scroll`/`Escape` でエラー 0 件、②`closeOnSelect={false}` 時は項目クリック後も開維持 |
| **`U18-V27-F05`** | #11 純粋性・z-index 算術禁止・内部 ID 禁止ソース監査 | `src/components/primitives/UiDropdownMenu.tsx` を静的検査 | グローバル `window.` / `document.` / `localStorage` / `Date.now` / `Math.random` 0 件、`WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]` 算術 0 件、`rounded-full` 0 件、内部管理 ID 0 件 |

#### 7.3 `U-22 Rev.2` 破壊テスト（3 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`U22-V27-F01`** | #6 `closeOnBackdropClick={false}` 制御（`layer="foreground"`） | `layer="foreground"` かつ `closeOnBackdropClick={false}` で展開し、バックドロップをクリック → 続けて `Escape` キー押下 | バックドロップクリックでは `onClose` 呼出 `0` 回、`Escape` または閉じるボタン押下で `onClose` が 1 回呼ばれること |
| **`U22-V27-F02`** | #9 `open={false}` 完全非描画（`middle` / `foreground` 両方） | `layer="middle"` および `layer="foreground"` の双方で `open={false}` 描画 | DOM 出力が完全に空（バックドロップ・`role="dialog"` 残骸 0 件）であること |
| **`U22-V27-F03`** | #11 純粋性・z-index 算術禁止ソース監査 | `src/components/primitives/UiOverlayContainers.tsx` を静的検査 | `WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]` 算術 0 件、生数値 `zIndex` 0 件、グローバル `window.`/`document.` 0 件、`rounded-full` 0 件 |

#### 7.4 `U-24 Rev.2` ＆ `U-11 Rev.5` 破壊テスト（4 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`U24-V27-F01`** | #3/#7/#11 シート空白改名拒否・XSS・仮名ゼロ漏洩・最後 1 枚削除強制拒否 | ①インライン改名へ `'   '` 入力確定、②`<img src=x onerror=alert(1)>` タイトル、③実名入りタイトル＋`formatSheetTitle` 仮名変換下での `⋯` メニュー展開、④1 枚時「削除」クリック | ①`onRenameSheet` 0 回＆元タイトル復元、②XSS エスケープ、③ポータル内にも実名 0 出現、④`onDeleteSheet` 0 回 |
| **`U11-V27-F01`** | #5 複数 `Escape` 連打 ＆ `U-18` 協調競合 | 窓内フォーカス中に「ウィンドウ配置」メニュー展開 → `Escape` 1 回目 → 再度メニュー展開 → 外側クリック → `Escape` 2 回目 | メニュー展開中の `Escape` では `onClose` 0 回、メニュー閉鎖後の `Escape` でのみ `onClose(instance.id)` が 1 回呼ばれること |
| **`U11-V27-F02`** | #5/#9 `canPlaceOnCanvas={false}` 強制無効 ＆ `canvasScale` 境界 | ①`canPlaceOnCanvas={false}` 時に配置メニューを展開し `'canvas'` 項目をクリック、②`canvasScale: undefined` でドラッグ移動 | ①`'canvas'` 項目が `disabled` で `onChangePlacement` 呼出 0 回、②例外ゼロで `scale = 1` 補正動作 |
| **`U11-V27-F03`** | #11 純粋性・z-index・生 `<button>` 禁止ソース監査 | `src/components/pure/UnifiedModelessWindowFrame.tsx` を静的検査 | 生 `<button>` 0 件、z-index 直書き・算術 0 件、グローバル `window.`/`document.` 0 件 |

#### 7.5 `M-08` ＆ マニフェスト集計 ＆ セキュリティ非回帰破壊テスト（5 ケース）

| Test ID | 攻撃カテゴリ | 破壊入力・攻撃シナリオ | 期待契約結果（Assert） |
| :--- | :--- | :--- | :--- |
| **`V27-E2E-F01`** | #1/#2 `M-08a`（潰れサイズ）＆ `M-08b`（祖先 `overflow` 切り取り）検知 | ①幅 `60px` または高さ `28px` の潰れたポップアップ、②祖先 `overflow-x-auto` 枠により可視交差率 `0.45`（`< 0.98`）に切り取られたポップアップを `M-08` 評価関数へ投入 | ①`[M-08]` 非潰れ違反を検出、②`[M-08]` 祖先 `overflow` 切り取り違反（可視率実測値付）を確実に検出すること |
| **`V27-E2E-F02`** | #2/#6 `M-08c`（ビューポート外はみ出し）・`M-08d`（背面遮蔽）・`M-08e`（閉鎖後残骸）検知 | ①`rect.right = 1320 > 1280` または `rect.bottom = 840 > 800` または `rect.left = -20`、②`elementFromPoint` が他要素（ヘッダー/サイドバー）を返却、③`Esc` 後にポップアップまたはバックドロップが残存 | 3 種すべて `[M-08]` 失敗メッセージとして確実に検出され、1 件でも Pass と誤判定されないこと |
| **`V27-E2E-F03`** | #4/#10 `buildVisualManifestV2` 未実行・失敗検知（60 件基準） | 60 件の `expectedCaseIds` に対し 59 件しか実行されなかった場合、および 1 件が `M-08` 失敗した場合で `buildVisualManifestV2` を実行 | ①未実行時 `unexecuted === 1`・`allPassed === false`・`unexecutedCaseIds` に欠損 ID 記録、②失敗時 `failed === 1`・`allPassed === false`・HTML 先頭へ失敗カードがピン留めされること |
| **`V27-E2E-F04`** | #9/#11 `security_spec.md` 非回帰 ＆ 合成データ限定保証 | ①既存 `firestore.rules` 5 大不変条件・Dirty Dozen 12 攻撃テストを実行、②`e2e/` 配下に実 PII・API キー・秘密鍵が含まれず `syntheticDataOnly: true` であることを確認 | 全件 Pass かつセキュリティ・プライバシー回帰 0 件であること |
| **`V27-E2E-F05`** | #2 ノードアクションバー ⇄ ズーム HUD 重なり検知 | アクションバー矩形と右下ズーム HUD 矩形が `30×20px` 重なっているスナップショットを評価 | 非重複チェックが失敗（重なり面積 `600px²`）を検出すること |

---

### 8. Risk Assessment（Mutation Testing 観点による設計漏れ自己レビュー）

主要コードに対して想定されるミュータント（欠陥変異）を列挙し、Phase 4A + 4B マトリクスで確実に殺傷できることを検証した。

| # | 想定ミュータント（実装で起こり得る欠陥変異） | 殺傷するテスト ID |
| :-: | :--- | :--- |
| 1 | `D-33.computeAnchoredPopoverLayout` で `spaceBelow >= spaceAbove` を `spaceBelow > spaceAbove` へ反転し、同率時に不要 Flip を起こす変異 | `D33-V27-F05` |
| 2 | `D-33.computeAnchoredPopoverLayout` で `minLeft` / `maxLeft` クランプを省略し、右端/左端トリガーで `left < 0` や `left + width > viewport.width` になる変異 | `D33-V27-C05`, `D33-V27-C06`, `D33-V27-F03`, `D33-V27-F04` |
| 3 | `D-33.computeAnchoredPopoverLayout` で `maxHeightRatio <= 0` や `> 1` の境界チェックを `< 0` / `>= 1` へ緩める/誤る変異 | `D33-V27-F02` |
| 4 | `U-18` で `createPortal` を使わず `position: absolute` のまま親コンテナ内に描画する変異 | `U18-V27-C01`, `U18-V27-C02`, `U24-V27-C01` |
| 5 | `U-18` の `Escape` ハンドラで `event.stopPropagation()` を省略し、モーダレス窓（`U-11`）ごと閉じてしまう変異 | `U18-V27-C06`, `U11-V27-C03`, `U11-V27-F01` |
| 6 | `U-18` の `useEffect` クリーンアップで `defaultView.removeEventListener` を忘れる／閉鎖時にバックドロップ DOM が残る変異 | `U18-V27-C05`, `U18-V27-F04` |
| 7 | `U-22` `UiDrawerPanel` で `layer === 'foreground'` 時に `canvasMiddlePanel(25)` を誤適用する、または `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover - 1` の禁止算術を書く変異 | `U22-V27-C02`, `U22-V27-F03` |
| 8 | `U-22` で `closeOnBackdropClick={false}` を無視してバックドロップクリックで `onClose` を呼ぶ変異 | `U22-V27-F01` |
| 9 | `U-24` でシート `⋯` または `＋ シート追加` メニューの `layer` を `'middle'` のまま残す変異 | `U24-V27-C01`, `U24-V27-C02` |
| 10 | `M-08` 評価関数で祖先 `overflow` 交差率閾値 `0.98` や `elementFromPoint` 遮蔽チェックをスキップする変異 | `V27-E2E-F01`, `V27-E2E-F02` |

---

## Stage B-2（Phase 4C: UX/UI 検証テスト＆チェックリスト設計）: 5 層全画面 UI 網羅 ＆ 56 行＋32 シナリオ検収表

> **担当ペルソナ**: UX/UI 品質検証アーキテクト（UX/UI Verification Designer）
> **入力 SSOT**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（読取専用）・承認済 [`CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md`](../changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation-ux-ui.md)（5 領域 UX ジャーニー・全 56 UI コンポーネント影響インベントリ・導線対称性・8 状態マトリクス・全 60 実ブラウザシナリオ・`M-08` メトリクス）・確定ロック済 `D-33 Rev.19` / `U-18 Rev.2` / `U-22 Rev.2` / `U-24 Rev.2` / `U-11 Rev.5`

### 9. Automated UX/UI Test Matrix（Phase 5 Red で全件コード化する 5 層テスト仕様）

#### 9.1 層 1：純粋 UI 部品（`U-18` / `U-22` / `U-24` / `U-25` / `U-11`）単体テスト（全 8 状態網羅）

| Layer ID | 対象純粋部品 | 検証する 8 状態区分 ＆ 契約（Normal / Flip&Clamp / Empty / Overflow / Disabled / Pseudonym / Light&Dark+文字サイズ / Mobile 44px & Keyboard） | 実装先テストファイル |
| :--- | :--- | :--- | :--- |
| **`UXL1-01`** | `U-18` (`UiDropdownMenu` / `UiPopoverPanel`) | ①通常（`ownerDocument.body` `createPortal`・`position: fixed`・`data-popover-portal="true"`・`layer` 別 `WORKSPACE_LAYER_Z_INDEX` `28`/`45`・算術ゼロ DOM 順）、②画面端（`D-33` 上下自動 Flip・左右 Clamp・`defaultView` `resize`/capture `scroll` 追従）、③空（`items: []` で「選択できる項目がありません」表示＆`Escape` 閉鎖）、④大量/長文（100 件項目＋超長文で `maxHeight`＋`overflow-y-auto`＋`[overflow-wrap:anywhere]`）、⑤無効（`disabled` トリガー/項目無発火・`closeOnSelect={false}` 維持）、⑥仮名/安全（XSS エスケープ・内部 ID ゼロ・`window.`/`document.` ゼロ）、⑦明暗/文字サイズ（`document.body` ポータル継承による `html.dark`・14/16/19px 同期）、⑧44px/キーボード（`min-h-[44px]`・`Escape` 閉鎖＆`stopPropagation`・フォーカス復帰） | `src/components/primitives/__tests__/UiDropdownMenu.test.tsx`（SSR 互換維持＋jsdom 実 DOM スイート拡張） |
| **`UXL1-02`** | `U-22` (`UiDrawerPanel` / `UiModalDialog`) | ①通常（必須 `layer: 'middle' | 'foreground'`・3 辺 `left`/`right`/`bottom`）、②画面端（`foreground` 単一 `fixed inset-0` ラッパー `z=45`・`middle` `z=25`）、③空（`open={false}` 完全空 DOM）、④長文/スクロール（`overscroll-contain`・`data-overlay-scroll-container="true"`）、⑤無効（`closeOnBackdropClick={false}` 誤閉鎖抑止）、⑥安全（z-index 算術 0・`window.`/`document.` 0・`rounded-full` 0）、⑦明暗/文字サイズ（セマンティックトークン）、⑧キーボード（`aria-modal="true"`・`Escape` 閉鎖・閉じるボタン 44px） | `src/components/primitives/__tests__/UiOverlayContainers.test.tsx`（既存 2 箇所 `layer="middle"` 同期＋`foreground` jsdom スイート追加） |
| **`UXL1-03`** | `U-24` (`UiSheetTabBar`) | ①通常（永続シート `⋯` / `＋ シート追加` が `layer="foreground"`・`placement="top-start"` で `document.body` ポータル展開）、②画面端（`overflow-x-auto` タブバー外へ切り取りゼロ展開）、③空/空白（空白改名キャンセル時元タイトル復元）、④大量（4 カテゴリ 12 種カタログ・多シート横スクロール＋一時ページタブ右ゾーン）、⑤無効（最後 1 枚時「削除」`disabled`）、⑥仮名/安全（`formatSheetTitle` 経由でポータル内実名 0 件・XSS エスケープ）、⑦明暗/文字サイズ（トークン継承）、⑧44px/キーボード（`Escape`・外側クリック閉鎖・44px） | `src/components/primitives/__tests__/UiSheetTabBar.test.tsx`（jsdom ポータル＆メニュー開閉検証追加） |
| **`UXL1-04`** | `U-25` (`UiHelpPopover`) | ①通常（`U-18` ポータル継承で `data-popover-portal="true"` 展開）、②画面端（右下ズーム HUD 内から上/左自動 Flip&Clamp）、③空/最小（タイトル＋本文のみ）、④長文（折り返し収容）、⑤操作状態（開閉切替・残骸ゼロ）、⑥安全（内部 ID ゼロ・`window.`/`document.` ゼロ）、⑦明暗/文字サイズ、⑧44px/キーボード（`Escape`・外側クリック閉鎖・`aria-expanded`） | `src/components/primitives/__tests__/UiDropdownMenu.test.tsx`（`UiHelpPopover` ポータル継承ケース `U18-V27-C07`） |
| **`UXL1-05`** | `U-11` (`UnifiedModelessWindowFrame`) | ①通常（`tabIndex={-1}`・ヘッダー「ウィンドウ配置」メニューが `layer="foreground"` ポータル展開）、②画面端（窓 `overflow-hidden` に切り取られず 5 配置選択肢展開）、③最小化/最大化（全 6 配置切替 `onChangePlacement` 到達）、④長文タイトル（`min-w-0 truncate`）、⑤無効（`canPlaceOnCanvas={false}` 時 `'canvas'` 選択肢 `disabled`）、⑥安全（生 `<button>` 0・z-index 算術 0・`window.`/`document.` 0）、⑦明暗/文字サイズ、⑧キーボード（`Escape` 閉鎖・内側 `U-18` 展開中は内側優先閉鎖で窓維持） | `src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx`（jsdom `Escape` 協調＆ポータル配置メニュー検証追加） |

#### 9.2 層 2：全対象親コンテナ実配線・実描画テスト（Phase 0C 対象コンテナ 100% 網羅・代表抜粋禁止）

`Phase 0C` の全 56 ファイル影響インベントリで「対象」と分類された **全親コンテナ・モーダレス基盤・モーダル・純粋 UI 連携箇所** を 1 件も漏らさずテストする。

| Layer ID | 対象親コンテナ / モジュール | 必須配線検証内容（実 DOM 描画・Props 結線・クリック到達・非重複） | 実装先テストファイル |
| :--- | :--- | :--- | :--- |
| **`UXL2-01`** | `src/components/AppShell.tsx` | ①モバイル 2 ドロワー（`mobile-quick-drawer` / `mobile-sidebar-drawer`）に `UiDrawerPanel` `layer="foreground"` が配線され `z=45`（モバイル上部ヘッダー/下部タブバー `z=40` より前面）＋バックドロップ閉鎖が機能すること。②ヘッダー 7 ポップオーバー（ロック／仮名表示／再認証／自動ロック／ワークスペース／現在画面／表示・環境設定）および左サイドバー「ワークスペース切替」が `U-18` ポータル経由で展開・`Escape` 閉鎖すること。③`UiGlobalMessageDock` 展開時もヘッダー/下部バーと非重複であること。 | `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx` ＋ Playwright `popup-header-*`, `popup-sidebar-*`, `modal-mobile-quick-register-drawer-light` |
| **`UXL2-02`** | `src/components/NodeGraphView.tsx` | ①ノード 1 回クリック下部コンテキストアクションバーが右下ズーム HUD（`U-14`）と物理非重複の配置契約（PC/モバイルともズーム HUD 上方または安全分離＋`375×812` で横溢れ 0・44px 折り返し）を満たすこと。②下ドロワー 3 種（ノード一覧／立証構造自動監査／チェックリスト・法令・AI）すべてへ `UiDrawerPanel` 必須 `layer="middle"` が配線されていること。③コマンドバー 3 メニュー（`追加`/`作業台`/`ツール`）が `U-18` ポータルで `<main>` の `overflow-hidden` を超えて展開すること。 | `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx` ＋ Playwright `popup-graph-*`, `node-click-action-bar-*`, `node-bottom-drawers-all-three-pc-light` |
| **`UXL2-03`** | `src/components/AiConsultantPanel.tsx` | `UiDrawerPanel` へ必須 `layer="middle"` が配線され、内包する `U-13`（`AiComposerSettingsBar`）の「仮名化解除の確認」ポップオーバーがポータル展開し右端/下端からはみ出さず `Escape` で閉鎖すること。 | `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx` ＋ Playwright `popup-ai-pseudonym-popover-pc-light` |
| **`UXL2-04`** | `src/components/OutputAndShareView.tsx` | 対面提示フルスクリーンオーバーレイが最前面表示・4 辺収容・`Esc` または終了ボタンで確実に閉鎖し残骸を残さないこと。 | Playwright `modal-message-dock-and-face-to-face-pc-light` |
| **`UXL2-05`** | `src/components/TrashPermanentDeleteModal.tsx` / `WorkspaceDeepCopyModal.tsx` | 両モーダルが `foregroundModal(50)` 相当の最前面・ビューポート 4 辺収容・`Esc`/キャンセル閉鎖で残骸ゼロとなること。 | Playwright `modal-trash-permanent-delete-pc-light`, `modal-workspace-deep-copy-pc-light` |
| **`UXL2-06`** | `src/components/modeless/ModelessWindowContext.tsx` / `ModelessWindowHost.tsx` / `ModelessWindowForms.tsx` | ①キャンバス配置・ビューポート配置モーダレス窓の初期座標が可視作業領域内へ安全クランプされること。②最小化トレイが最下部シートタブバー・モバイル下部バーと干渉しないこと。③ノード上 3 小窓（`node-connections`/`node-detail`/`node-flag`）、完全編集窓（`U-02`）、エッジ編集窓（`U-03`）の全 5 種が開閉・配置メニュー展開・`Esc` 閉鎖まで `M-08` 合格すること。 | `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx` ＋ Playwright `node-oncard-*`, `node-dblclick-full-editor-pc-light`, `node-edge-click-editor-pc-light`, `node-modeless-placement-menu-pc-light` |
| **`UXL2-07`** | `U-04` (`CanvasNodeCardAndOnNodeMenu`) / `U-05` (`MultiEdgeSvgLayer`) | ノード上 3 アイコン（接続関係／詳細・編集／要確認フラグ）および関係線クリックヒット領域から対応モーダレス窓が確実に起動すること。 | Playwright `node-oncard-*`, `node-edge-click-editor-pc-light` |
| **`UXL2-08`** | `U-06` (`CanvasDualFilterBar`) / `U-07` (`TimelinePerspectiveView`) / `U-08` (`ActorRelationPerspectiveView`) | 関係マップ絞り込み、時系列 3 ポップアップ（絞り込み／前提事情・背景／追加）、人物相関「書き出し」メニューのすべてが `U-18` ポータル経由で切り取りゼロ展開・`Esc` 閉鎖すること。 | Playwright `popup-graph-add-and-filter-pc-light`, `popup-timeline-and-actor-menus-pc-light` |
| **`UXL2-09`** | `U-14` (`UnifiedInteractiveCanvasViewport`) / `U-13` (`AiComposerSettingsBar`) / `U-01` (`CreateWorkspaceModal`) / `U-23` (`UiGlobalMessageDock`) | ズーム HUD 内 `U-25` 操作ガイド、`U-13` 仮名解除確認、`U-01` 新規ワークスペースモーダル、`U-23` 通知ドック展開/折畳みのすべてが `M-08` 合格すること。 | Playwright `popup-canvas-help-popover-pc-light`, `popup-ai-pseudonym-popover-pc-light`, `modal-create-workspace-pc-light`, `modal-message-dock-and-face-to-face-pc-light` |
| **`UXL2-10`** | `U-28` (`StandaloneTopBar`) | 未解錠 `/` の `Aa` 文字サイズポップオーバーが PC（`1280×800` ライト）およびモバイル（`375×812` ダーク）の双方で `U-18` ポータル展開・左方向 Clamp・`M-08` 合格すること。 | Playwright `popup-standalone-fontsize-pc-light`, `popup-standalone-fontsize-mobile-dark` |

#### 9.3 層 3：UX ジャーニー貫通テスト（Phase 0C 全 5 領域 A〜E 網羅）

| Layer ID | 対象領域 | 貫通検証フロー | 検証手段 |
| :--- | :---: | :--- | :--- |
| **`UXL3-01`** | **A. 最上部ヘッダー・サイドバー・未解錠トップバー** | 未解錠 `Aa`（PC/モバイル）→ 解錠後ヘッダー左 6 メニュー＋右端設定（ダーク）→ 左サイドバーワークスペース切替を順次展開・`M-08a〜e` 検証・閉鎖。 | Playwright `popup-standalone-fontsize-*`, `popup-header-*`, `popup-sidebar-workspace-switcher-pc-light` |
| **`UXL3-02`** | **B. 最下部シートタブバー（`U-24`）** | シート `⋯` メニュー（上方向ポータル・サイドバー非遮蔽）→ `＋ シート追加`（12 種カタログ・PC＆モバイル）→ 時系列/人物相関/争点シート追加・切替・複製・削除（最後 1 枚保護）→ 一時ページタブ追加・切替・`×` 閉鎖。 | Vitest `UiSheetTabBar.test.tsx` ＋ Playwright `sheet-*` 全 5 シナリオ |
| **`UXL3-03`** | **C. ノード/エッジクリック ＆ モーダレス窓** | ノード 1 回クリック（PC/モバイル下部バー＆ズーム HUD 非重複）→ ノード上 3 アイコン小窓（接続/詳細/フラグ）→ ノードダブルクリック完全編集（`U-02`）→ エッジクリック編集（`U-03`）→ 窓ヘッダー「ウィンドウ配置」メニュー展開＆配置切替→`Esc` 閉鎖。 | Vitest `UnifiedModelessWindowFrame.test.tsx` ＋ Playwright `node-*` 8 シナリオ |
| **`UXL3-04`** | **D. コマンドバー・絞り込み・ヘルプ・下ドロワー・AI 相談** | 関係マップ 4 メニュー（追加/絞り込み/作業台/ツール）→ 右下操作ガイド（`U-25`）→ 下ドロワー 3 種順次展開 → 時系列 3 メニュー＋人物相関書き出し → 右ドック AI 相談内 `U-13` 仮名化解除ポップオーバー。 | Playwright `popup-graph-*`, `popup-canvas-help-*`, `popup-timeline-and-actor-*`, `popup-ai-pseudonym-*`, `node-bottom-drawers-all-three-pc-light` |
| **`UXL3-05`** | **E. モーダル・モバイルドロワー・通知ドック・対面提示** | 新規ワークスペース（`U-01`）・事案まるごと複製・一時プライバシーカバー（ダーク）・ゴミ箱完全削除確認・モバイル下部「＋記録」ドロワー（`layer="foreground"`）・通知ドック展開/折畳み・対面提示全画面オーバーレイ。 | Vitest `v27PopupOverlayAndWiring.test.tsx` ＋ Playwright `modal-*` 6 シナリオ |

#### 9.4 層 4：横断 UI ルール機械スキャン仕様（`grep` / 静的監査 — Phase 6 完了時全数消込み）

| Layer ID | 検査対象 | 正確なスキャン対象 ＆ 正規表現 / 検証ルール | 許可例外基準 |
| :--- | :--- | :--- | :--- |
| **`UXL4-01`** | 純粋 UI 部品のグローバル `window.`/`document.` 禁止（`[UI/PURE-COMPONENT]`） | `grep -rnE "\b(window|document)\." src/components/primitives/ src/components/pure/` → **0 件**（`U-18` は `triggerRef.current?.ownerDocument` / `.defaultView` のみ使用） | 例外なし（`npm run lint` アーキテクチャガードで自動検証） |
| **`UXL4-02`** | Z-Index 算術 ＆ 生数値禁止（`[HARDCODE/Z-INDEX]`） | `grep -rnE "WORKSPACE_LAYER_Z_INDEX\.[A-Za-z0-9_]+\s*[+-]" src/` → **0 件**、かつ対象ファイルに `zIndex:\s*[1-9][0-9]*` / 生 `z-\[?[1-9][0-9]*\]?` が **0 件** | 例外なし |
| **`UXL4-03`** | `UiDrawerPanel` 必須 `layer` 結線全数監査 | `src/` 全ファイルで `<UiDrawerPanel` 呼出箇所すべて（全 6 箇所：`AppShell`×2=`"foreground"`、`NodeGraphView`×3=`"middle"`、`AiConsultantPanel`×1=`"middle"`）に明示 `layer=` Prop が指定され、`tsc --noEmit` エラー **0 件** | 例外なし |
| **`UXL4-04`** | `U-18` 旧インライン絶対配置（`top-full`）残存禁止 | `src/components/primitives/UiDropdownMenu.tsx` にポータル非経由の `top-full` 固定配置が回帰していないこと（SSR フォールバック時のみ許可）かつ `createPortal` と `computeAnchoredPopoverLayout` を使用していること | SSR フォールバック分岐のみ |
| **`UXL4-05`** | `U-24` シートメニュー `layer="foreground"` 統一 | `src/components/primitives/UiSheetTabBar.tsx` の `UiDropdownMenu` 2 箇所（シート `⋯` / `＋ シート追加`）がともに `layer="foreground"` を指定していること | 例外なし |
| **`UXL4-06`** | ゼロピル・生色・生タグ・禁止ブラウザ API 0 件 | 変更対象の `primitives/`・`pure/`・`AppShell`・`NodeGraphView`・`AiConsultantPanel` で `rounded-full`・`#[0-9a-fA-F]{3,8}`・`rgba(`・`window.(alert\|confirm\|prompt\|open)`・`dangerouslySetInnerHTML` が **0 件** | 例外なし |
| **`UXL4-07`** | 内部管理 ID 非露出（`REQ-117`） | `e2e/` 公開ギャラリー表示文言（7 カテゴリ見出し・全 60 ケースタイトル・説明文）および変更 UI 表示文字列に `REQ-\d+\|U-\d+\|D-\d+\|M-0[1-8]\|Phase\s+\d+` が **0 件** | 技術 JSON メタデータキー・テストログ/コードコメントのみ除外 |
| **`UXL4-08`** | 合成データ限定 ＆ `visual-site/` 未コミット保証 | ①`git ls-files visual-site/` → **0 件**、②`e2e/popup-sweep.e2e.ts` が 100% 合成デモデータのみを使用（実 PII/API キー 0 件） | 例外なし |

#### 9.5 層 5：Playwright 実ブラウザ視覚＆DOM 実測検証仕様（`e2e/`・100% 合成データ限定・全 60 シナリオ）

> **公開プライバシー絶対規約**: 全 60 シナリオ（既存 28＋新規 32）は `e2e/helpers/syntheticDemoSeed.ts` 定義の **100% 合成デモデータのみ** を投入する。`visual-site/` は Git コミット厳禁。

##### (a) 新設メトリクス `M-08`（Popup/Overlay Visibility & Anti-Clipping Guard — `e2e/helpers/qualityMetrics.ts`）

| サブ指標 | 名称 | 厳密合否条件（1 件でも違反で FAIL＋詳細サンプルを `manifest.json` へ記録） |
| :---: | :--- | :--- |
| **`M-08a`** | 実在 ＆ 非潰れ | 対象ポップアップ要素が可視（`display !== 'none' && visibility !== 'hidden' && opacity > 0`）かつ `rect.width >= 80 && rect.height >= 40` |
| **`M-08b`** | 祖先 `overflow` 非クリッピング | 対象要素から `document.body` までの全祖先のうち `overflowX`/`overflowY` が `hidden` / `clip` / `auto` / `scroll` である要素群の矩形と対象矩形の交差領域を算出し、可視面積比率 `visibleArea / totalArea >= 0.98` |
| **`M-08c`** | ビューポート 4 辺収容 | `rect.left >= -1 && rect.right <= viewportWidth + 1 && rect.top >= -1 && rect.bottom <= viewportHeight + 1` |
| **`M-08d`** | 最前面ヒットテスト（非遮蔽） | 対象ポップアップ内の複数代表点（中央および可視インタラクティブ子要素またはパネル内安全点の上端/下端/左右端）で `document.elementFromPoint(x, y)` を実行し、全点が対象要素自身またはその子孫であること（他要素による前面遮蔽 0 件） |
| **`M-08e`** | 確実な閉鎖 ＆ 残骸ゼロ | 閉鎖操作（`Escape` / 閉じるボタン / 外側クリック / 背景クリック）後に対象ポップアップ要素が非存在または非表示（`count === 0 || !isVisible`）であり、不要な透明バックドロップ（`data-popover-backdrop="true"` 等）が残存 `0` 件であること |
| **付帯検査** | 要素間非重複チェック | `node-click-action-bar-*` で、下部コンテキストノードアクションバー矩形と右下ズーム HUD（`U-14`）矩形の交差面積が `0px²` であること |

##### (b) 全 60 シナリオ構成（既存 28 完全維持 ＋ 新規 32 ポップアップスイープ）

- **既存 28 シナリオ（`UXL5-01〜UXL5-28` / `e2e/visual-smoke.e2e.ts`）**: v2.6 確定済の 4 カテゴリ（`standalone: 10` / `workspace: 11` / `overlay: 5` / `quality: 2`）を 1 件も削除・緩和せず完全維持し、60 件統合マニフェストへ参加させる。
- **新規 32 シナリオ（`UXL5-29〜UXL5-60` / `e2e/popup-sweep.e2e.ts`）**: Phase 0C §6.2 と 1 対 1 完全一致する 3 新カテゴリ（`popup: 12` / `sheet: 5` / `node-overlay: 15`）：

| Layer ID | Case ID | カテゴリ | Viewport / Theme | 適用指標 |
| :--- | :--- | :---: | :---: | :--- |
| **`UXL5-29`** | `popup-standalone-fontsize-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-30`** | `popup-standalone-fontsize-mobile-dark` | `popup` | `375×812` Dark | `M-01, 02, 03, 04, 06, 07, 08` |
| **`UXL5-31`** | `popup-header-name-display-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-32`** | `popup-header-reauth-and-autolock-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-33`** | `popup-header-workspace-and-menu-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-34`** | `popup-header-settings-pc-dark` | `popup` | `1280×800` Dark | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-35`** | `popup-sidebar-workspace-switcher-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-36`** | `popup-graph-add-and-filter-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-37`** | `popup-graph-workbench-and-tools-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-38`** | `popup-canvas-help-popover-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-39`** | `popup-timeline-and-actor-menus-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-40`** | `popup-ai-pseudonym-popover-pc-light` | `popup` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-41`** | `sheet-context-menu-pc-light` | `sheet` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-42`** | `sheet-add-menu-pc-light` | `sheet` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-43`** | `sheet-add-and-switch-all-categories-pc-dark` | `sheet` | `1280×800` Dark | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-44`** | `sheet-page-tab-open-and-close-pc-light` | `sheet` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-45`** | `sheet-add-menu-mobile-light` | `sheet` | `375×812` Light | `M-01, 02, 03, 04, 06, 07, 08` |
| **`UXL5-46`** | `node-click-action-bar-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08`＋HUD非重複 |
| **`UXL5-47`** | `node-click-action-bar-mobile-dark` | `node-overlay` | `375×812` Dark | `M-01, 02, 03, 04, 06, 07, 08`＋HUD非重複 |
| **`UXL5-48`** | `node-oncard-connections-window-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-49`** | `node-oncard-detail-window-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-50`** | `node-oncard-flag-window-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-51`** | `node-dblclick-full-editor-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-52`** | `node-edge-click-editor-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-53`** | `node-modeless-placement-menu-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-54`** | `node-bottom-drawers-all-three-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-55`** | `modal-create-workspace-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-56`** | `modal-workspace-deep-copy-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-57`** | `modal-privacy-cover-pc-dark` | `node-overlay` | `1280×800` Dark | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-58`** | `modal-trash-permanent-delete-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |
| **`UXL5-59`** | `modal-mobile-quick-register-drawer-light` | `node-overlay` | `375×812` Light | `M-01, 02, 03, 04, 06, 07, 08` |
| **`UXL5-60`** | `modal-message-dock-and-face-to-face-pc-light` | `node-overlay` | `1280×800` Light | `M-01, 03, 04, 06, 07, 08` |

##### (c) 公開 GitHub Pages ギャラリー ＆ 60 件統合 `manifest.json`（`schemaVersion: 2`）仕様
- `VisualCaseCategory = 'standalone' | 'workspace' | 'overlay' | 'quality' | 'popup' | 'sheet' | 'node-overlay'`（全 7 カテゴリ）。
- `summary`: `expectedTotal: 60`, `executed`, `passed`, `failed`, `skipped`, `unexecuted`, `unexecutedCaseIds`, `allPassed`, `byCategory`（全 7 カテゴリ）。
- 各ケース `metrics` へ `popupCheckCount` / `popupViolationCount` / `popupViolationSamples` を追加記録し、`visual-site/index.html` の 7 カテゴリナビ（未解錠画面／ワークスペース／開閉 UI／品質・プライバシー保護状態／メニュー・ポップオーバー／シートタブ操作／ノード・小窓・モーダル）および失敗先頭ピン留め帯へ統合表示する（内部管理 ID 非露出・合成デモデータ注記維持）。

---

### 10. UX/UI Acceptance Checklist（Phase 7 攻撃 ＆ Phase 10 検収公式採点表）

#### 10.1 全 56 UI コンポーネント 1 対 1 消込みチェックリスト（Phase 0C 全数インベントリ完全一致）

> **Phase 10 検収鉄則**: 全 56 行を 1 行ずつ消込み確認すること（要約合否禁止・実 PNG 目視未確認での Pass 宣言禁止）。

| # | ファイルパス / 部品 ID | Phase 0C 判定 | 期待 UI / 変更内容（対象外時は理由） | 自動テスト ID | `grep` / コード監査 | 実ブラウザ DOM 実測 / AI 実 PNG 目視（Phase 10 記入） |
| :-: | :--- | :-: | :--- | :--- | :--- | :--- |
| 1 | `src/App.tsx` | 対象外 | 除外：ルート状態配線不変 | 既存維持 | 非改変確認 | —（対象外） |
| 2 | `src/components/AppShell.tsx` | **対象** | モバイル 2 ドロワー `layer="foreground"` 結線・ヘッダー 7 ポップオーバー＋サイドバー切替＋通知ドック `M-08` | `UXL2-01`, `UXL5-31〜35, 59, 60` | `UXL4-03, 06` | `[ ]` `popup-header/sidebar-*`, `modal-mobile-quick-register-*` PNG 目視 |
| 3 | `src/components/NodeGraphView.tsx` | **対象** | ノード下部アクションバー ⇄ ズーム HUD 非重複（PC/モバイル）・下ドロワー 3 種 `layer="middle"`・コマンドバー 3 メニューポータル | `UXL2-02`, `UXL5-36, 37, 46, 47, 54` | `UXL4-03, 06` | `[ ]` `popup-graph-*`, `node-click-action-bar-*`, `node-bottom-drawers-*` PNG 目視 |
| 4 | `src/components/EvidenceWorkspaceView.tsx` | 対象外 | 除外：既存モーダル構造維持（`U-18` 透過継承） | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 5 | `src/components/TimelinePersonOrgView.tsx` | 対象外 | 除外：`U-07`/`U-08`/`U-18` 改修透過継承 | `UXL5-39` | 非改変確認 | `[ ]` `popup-timeline-and-actor-menus-pc-light` PNG 目視 |
| 6 | `src/components/PaymentsLedgerView.tsx` | 対象外 | 除外：独自ポップアップなし | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 7 | `src/components/AiAndLawView.tsx` | 対象外 | 除外：既存固定モーダル維持 | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 8 | `src/components/OutputAndShareView.tsx` | **対象** | 対面提示フルスクリーンオーバーレイ `M-08`・`Esc`/終了閉鎖検証（不備時是正） | `UXL2-04`, `UXL5-60` | `UXL4-06` | `[ ]` `modal-message-dock-and-face-to-face-pc-light` PNG 目視 |
| 9 | `src/components/CrossScopeManagementHub.tsx` | 対象外 | 除外：独自ポップアップ変更なし | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 10 | `src/components/LibrarySettingsGuideView.tsx` | 対象外 | 除外：`TrashPermanentDeleteModal` 起動元として検証のみ | `UXL5-58` | 非改変確認 | `[ ]` `modal-trash-permanent-delete-pc-light` 経由確認 |
| 11 | `src/components/AiConsultantPanel.tsx` | **対象** | `UiDrawerPanel` 必須 `layer="middle"` 結線＋内包 `U-13` ポップオーバー `M-08` | `UXL2-03`, `UXL5-40` | `UXL4-03, 06` | `[ ]` `popup-ai-pseudonym-popover-pc-light` PNG 目視 |
| 12 | `src/components/AiConsultantLogViewer.tsx` | 対象外 | 除外：履歴ビューア（構造変更なし） | 既存維持 | 非改変確認 | —（対象外） |
| 13 | `src/components/LandingPage.tsx` | 対象外 | 除外：`U-28` 透過継承 | `UXL5-29, 30` | 非改変確認 | `[ ]` `popup-standalone-fontsize-*` PNG 目視 |
| 14 | `src/components/VaultGateScreen.tsx` | 対象外 | 除外：`U-28` 透過継承 | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 15 | `src/components/ShareGuestViewer.tsx` | 対象外 | 除外：`U-28` 透過継承 | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 16 | `src/components/BuiltInUserGuide.tsx` | 対象外 | 除外：静的ガイドのみ | 既存維持 | 非改変確認 | —（対象外） |
| 17 | `src/components/HelpPage.tsx` | 対象外 | 除外：`U-28` 透過継承 | 既存維持 | 非改変確認 | —（既存 28 非回帰） |
| 18 | `src/components/TrashPermanentDeleteModal.tsx` | **対象** | 完全削除モーダル `M-08`・4 辺収容・`Esc`/キャンセル閉鎖確認 | `UXL2-05`, `UXL5-58` | `npm run lint` | `[ ]` `modal-trash-permanent-delete-pc-light` PNG 目視 |
| 19 | `src/components/WorkspaceDeepCopyModal.tsx` | **対象** | 事案複製モーダル `M-08`・4 辺収容・`Esc`/キャンセル閉鎖確認 | `UXL2-05`, `UXL5-56` | `npm run lint` | `[ ]` `modal-workspace-deep-copy-pc-light` PNG 目視 |
| 20 | `src/components/BacklinkInspectorPanel.tsx` | 対象外 | 除外：独自ポップアップなし | 既存維持 | 非改変確認 | —（`node-detail` 窓内表示） |
| 21 | `src/components/PwaInstallControl.tsx` | 対象外 | 除外：iOS UA 条件限定（既存構造維持） | 既存維持 | 非改変確認 | —（対象外） |
| 22 | `src/components/WorkspaceSkeleton.tsx` | 対象外 | 除外：スケルトン表示のみ | 既存維持 | 非改変確認 | —（対象外） |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | **対象** | 初期オープン座標の可視作業領域内クランプ整合確認 | `UXL2-06`, `UXL5-48〜53` | `npm run lint` | `[ ]` 全モーダレス窓 PNG 目視 |
| 24 | `src/components/modeless/ModelessWindowForms.tsx` | **対象** | ノード 3 小窓・完全編集・エッジ編集の 5 窓実ブラウザ `M-08` | `UXL2-06`, `UXL5-48〜52` | `npm run lint` | `[ ]` `node-oncard-*`, `node-dblclick-*`, `node-edge-*` PNG 目視 |
| 25 | `src/components/modeless/ModelessWindowFrame.tsx` | 対象外 | 除外：`U-11` 透過互換ラッパー | 既存維持 | `tsc --noEmit` | —（`U-11` 経由確認） |
| 26 | `src/components/modeless/ModelessWindowHost.tsx` | **対象** | 最小化トレイ非干渉・最前面 `Esc` 閉鎖連動・`M-08` 整合 | `UXL2-06`, `UXL5-48〜53` | `npm run lint` | `[ ]` 全モーダレス窓 PNG 目視 |
| 27 | `U-01` `CreateWorkspaceModal.tsx` | **対象** | `UiModalDialog` 利用モーダル `M-08`・`Esc` 閉鎖検証 | `UXL2-09`, `UXL5-55` | `npm run lint` | `[ ]` `modal-create-workspace-pc-light` PNG 目視 |
| 28 | `U-02` `EntityFullEditorForm.tsx` | **対象** | ノードダブルクリック完全編集窓 `M-08` 検証 | `UXL2-06`, `UXL5-51` | `npm run lint` | `[ ]` `node-dblclick-full-editor-pc-light` PNG 目視 |
| 29 | `U-03` `GraphEdgeEditorForm.tsx` | **対象** | エッジクリック編集窓 `M-08` 検証 | `UXL2-06`, `UXL5-52` | `npm run lint` | `[ ]` `node-edge-click-editor-pc-light` PNG 目視 |
| 30 | `U-04` `CanvasNodeCardAndOnNodeMenu.tsx` | **対象** | ノード上 3 アイコン＋関与者バッジ操作性・`M-08` 検証 | `UXL2-07`, `UXL5-48〜50` | `UXL4-01, 02` | `[ ]` `node-oncard-*` 3 枚 PNG 目視 |
| 31 | `U-05` `MultiEdgeSvgLayer.tsx` | **対象** | 関係線クリックヒット領域の実ブラウザ確実到達確認 | `UXL2-07`, `UXL5-52` | `UXL4-01, 02` | `[ ]` `node-edge-click-editor-pc-light` PNG 目視 |
| 32 | `U-06` `CanvasDualFilterBar.tsx` | **対象** | 絞り込み `UiPopoverPanel` ポータル展開・`M-08` 検証 | `UXL2-08`, `UXL5-36` | `UXL4-01, 02` | `[ ]` `popup-graph-add-and-filter-pc-light` PNG 目視 |
| 33 | `U-07` `TimelinePerspectiveView.tsx` | **対象** | コマンドバー 3 ポップアップのポータル展開・`M-08` 検証 | `UXL2-08`, `UXL5-39` | `UXL4-01, 02` | `[ ]` `popup-timeline-and-actor-menus-pc-light` PNG 目視 |
| 34 | `U-08` `ActorRelationPerspectiveView.tsx` | **対象** | コマンドバー「書き出し」ドロップダウンのポータル展開・`M-08` 検証 | `UXL2-08`, `UXL5-39` | `UXL4-01, 02` | `[ ]` `popup-timeline-and-actor-menus-pc-light` PNG 目視 |
| 35 | `U-09` `ClaimsMatrixPerspectiveView.tsx` | 対象外 | 除外：独自ポップアップなし（シート切替表示のみ） | `UXL5-43` | 非改変確認 | `[ ]` `sheet-add-and-switch-all-categories-pc-dark` 経由確認 |
| 36 | `U-10` `EgovCachedLawsPanel.tsx` | 対象外 | 除外：キャッシュ一覧のみ | 既存維持 | 非改変確認 | —（対象外） |
| 37 | `U-11` `UnifiedModelessWindowFrame.tsx` | **対象** | `tabIndex={-1}`・`Escape` 閉鎖（内側 `U-18` 優先保護）・配置メニュー `layer="foreground"` ポータル | `U11-V27-C01〜03`, `F01〜03`, `UXL1-05`, `UXL5-53` | `UXL4-01, 02, 06` | `[ ]` `node-modeless-placement-menu-pc-light` PNG 目視 |
| 38 | `U-12` `AiProposalBatchQueueView.tsx` | 対象外 | 除外：承認キュー一覧のみ | 既存維持 | 非改変確認 | —（対象外） |
| 39 | `U-13` `AiComposerSettingsBar.tsx` | **対象** | 「仮名化解除の確認」`UiPopoverPanel` ポータル展開・`M-08` 検証 | `UXL2-09`, `UXL5-40` | `UXL4-01, 02` | `[ ]` `popup-ai-pseudonym-popover-pc-light` PNG 目視 |
| 40 | `U-14` `UnifiedInteractiveCanvasViewport.tsx` | **対象** | 右下ズーム HUD 内 `U-25` 操作ガイドのポータル展開・`M-08` 検証 | `UXL2-09`, `UXL5-38` | `UXL4-01, 02` | `[ ]` `popup-canvas-help-popover-pc-light` PNG 目視 |
| 41 | `U-15` `HumanFirstEntityTitle.tsx` | 対象外 | 除外：見出し表示専用 | 既存維持 | 非改変確認 | —（対象外） |
| 42 | `U-16` `UnifiedTemporalExpressionPicker.tsx` | 対象外 | 除外：フォーム内時期入力専用 | 既存維持 | 非改変確認 | —（`U-02` 内で表示） |
| 43 | `U-28` `StandaloneTopBar.tsx` | **対象** | 未解錠 `Aa` ポップオーバーの PC/モバイル `M-08` 検証 | `UXL2-10`, `UXL5-29, 30` | `UXL4-01, 02` | `[ ]` `popup-standalone-fontsize-*` 2 枚 PNG 目視 |
| 44 | `U-17` `primitives/UiButton.tsx` | 対象外 | 除外：ボタン基礎部品（既存契約維持） | 既存維持 | 非改変確認 | —（対象外） |
| 45 | `U-18` `primitives/UiDropdownMenu.tsx` | **対象（中核）** | `ownerDocument.body` ポータル＋`D-33` Flip/Clamp＋追従＋`Escape`＆フォーカス復帰・`window.`/`document.` 0・z-index 算術 0 | `U18-V27-C01〜07`, `F01〜05`, `UXL1-01`, `UXL5-29〜45, 53` | `UXL4-01, 02, 04, 06` | `[ ]` 全 `popup-*` / `sheet-*` / `node-modeless-placement-*` PNG 目視 |
| 46 | `U-19` `primitives/UiSegmentedTabs.tsx` | 対象外 | 除外：タブ部品のみ | 既存維持 | 非改変確認 | —（対象外） |
| 47 | `U-20` `primitives/UiCommandBar.tsx` | 対象外 | 除外：`U-18` ポータル化透過継承 | 既存維持 | 非改変確認 | —（コマンドバー撮影で確認） |
| 48 | `U-21` `primitives/UiFormControls.tsx` | 対象外 | 除外：入力部品のみ | 既存維持 | 非改変確認 | —（対象外） |
| 49 | `U-22` `primitives/UiOverlayContainers.tsx` | **対象（中核）** | `UiDrawerPanel` 必須 `layer: UiDrawerLayer`（`middle:25` / `foreground:45` 単一 `fixed inset-0` ラッパー＋バックドロップ・算術ゼロ） | `U22-V27-C01〜04`, `F01〜03`, `UXL1-02`, `UXL5-54, 59` | `UXL4-01, 02, 03, 06` | `[ ]` `node-bottom-drawers-*`, `modal-mobile-quick-register-*` PNG 目視 |
| 50 | `U-23` `primitives/UiGlobalMessageDock.tsx` | **対象** | 展開/折畳み/非表示操作の `M-08` 検証 | `UXL2-09`, `UXL5-60` | `UXL4-01, 02` | `[ ]` `modal-message-dock-and-face-to-face-pc-light` PNG 目視 |
| 51 | `U-24` `primitives/UiSheetTabBar.tsx` | **対象（中核）** | シート `⋯` / `＋ シート追加` を `layer="foreground"`（`z=45`）統一＋ポータル展開 | `U24-V27-C01〜03`, `F01`, `UXL1-03`, `UXL5-41〜45` | `UXL4-01, 02, 05, 06` | `[ ]` 全 `sheet-*` 5 枚 PNG 目視 |
| 52 | `U-25` `primitives/UiFeedbackPrimitives.tsx` | **対象** | `UiHelpPopover` の `U-18` ポータル移行追従・`M-08` 検証 | `U18-V27-C07`, `UXL1-04`, `UXL5-38` | `UXL4-01, 02` | `[ ]` `popup-canvas-help-popover-pc-light` PNG 目視 |
| 53 | `U-26` `primitives/UiSurfaceCard.tsx` | 対象外 | 除外：カード基礎部品のみ | 既存維持 | 非改変確認 | —（対象外） |
| 54 | `U-27` `primitives/UiBadgeAndSvgText.tsx` | 対象外 | 除外：バッジ/SVG テキスト基礎部品のみ | 既存維持 | 非改変確認 | —（対象外） |
| 55 | `src/components/ui/MaskedSecretInput.tsx` | 対象外 | 除外：秘密入力専用 | 既存維持 | 非改変確認 | —（対象外） |
| 56 | `src/components/ui/SafeMarkdownContent.tsx` | 対象外 | 除外：安全 Markdown 描画専用 | 既存維持 | 非改変確認 | —（対象外） |

#### 10.2 新規 32 ポップアップスイープ ＆ 既存 28 非回帰 実ブラウザ目視確認表（Phase 10 記入）

| # | Case ID | カテゴリ | DOM 実測（`M-01〜M-08`） | AI 実 PNG 目視（見切れ/重なり/遮蔽/配色/文字） |
| :-: | :--- | :---: | :---: | :--- |
| 0 | 既存ベースライン全 28 件（`standalone:10` / `workspace:11` / `overlay:5` / `quality:2`） | 既存 4 | `[ ]` 28/28 Pass | `[ ]` 非回帰確認（代表・変更波及画面目視） |
| 1 | `popup-standalone-fontsize-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 2 | `popup-standalone-fontsize-mobile-dark` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 3 | `popup-header-name-display-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 4 | `popup-header-reauth-and-autolock-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 5 | `popup-header-workspace-and-menu-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 6 | `popup-header-settings-pc-dark` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 7 | `popup-sidebar-workspace-switcher-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 8 | `popup-graph-add-and-filter-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 9 | `popup-graph-workbench-and-tools-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 10 | `popup-canvas-help-popover-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 11 | `popup-timeline-and-actor-menus-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 12 | `popup-ai-pseudonym-popover-pc-light` | `popup` | `[ ]` Pass | `[ ]` 目視 OK |
| 13 | `sheet-context-menu-pc-light` | `sheet` | `[ ]` Pass | `[ ]` 目視 OK |
| 14 | `sheet-add-menu-pc-light` | `sheet` | `[ ]` Pass | `[ ]` 目視 OK |
| 15 | `sheet-add-and-switch-all-categories-pc-dark` | `sheet` | `[ ]` Pass | `[ ]` 目視 OK |
| 16 | `sheet-page-tab-open-and-close-pc-light` | `sheet` | `[ ]` Pass | `[ ]` 目視 OK |
| 17 | `sheet-add-menu-mobile-light` | `sheet` | `[ ]` Pass | `[ ]` 目視 OK |
| 18 | `node-click-action-bar-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 19 | `node-click-action-bar-mobile-dark` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 20 | `node-oncard-connections-window-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 21 | `node-oncard-detail-window-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 22 | `node-oncard-flag-window-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 23 | `node-dblclick-full-editor-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 24 | `node-edge-click-editor-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 25 | `node-modeless-placement-menu-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 26 | `node-bottom-drawers-all-three-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 27 | `modal-create-workspace-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 28 | `modal-workspace-deep-copy-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 29 | `modal-privacy-cover-pc-dark` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 30 | `modal-trash-permanent-delete-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 31 | `modal-mobile-quick-register-drawer-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |
| 32 | `modal-message-dock-and-face-to-face-pc-light` | `node-overlay` | `[ ]` Pass | `[ ]` 目視 OK |

#### 10.3 横断 UX/UI 品質チェック項目（`UXQ-01〜UXQ-10` — Phase 10 必須判定）

- [ ] **`UXQ-01`（共通ポップオーバー非クリッピング＆自動 Flip/Clamp）**: 全 `UiDropdownMenu` / `UiPopoverPanel` / `UiHelpPopover` が `ownerDocument.body` ポータル＋`D-33` 計算により祖先 `overflow` 切り取り 0 件・ビューポート 4 辺収容 100% であること
- [ ] **`UXQ-02`（シートタブバー前面展開）**: `UiSheetTabBar` の `⋯` および `＋ シート追加` が `layer="foreground"`（`z=45`）で上方向へ展開し、左サイドバー・モバイル下部バーに遮蔽されないこと
- [ ] **`UXQ-03`（ドロワー 2 層型強制＆モバイル前面展開）**: `UiDrawerPanel` 必須 `layer` が全 6 呼出元へ結線され、モバイル 2 ドロワーが上下固定バー（`z=40`）より前面に表示されバックドロップ/`Esc` で閉鎖できること
- [ ] **`UXQ-04`（ノードアクションバー ⇄ ズーム HUD 物理非重複）**: PC・モバイル双方でノード 1 回クリック下部アクションバーが右下ズーム HUD（`U-14`）と重なり面積 `0px²` であること
- [ ] **`UXQ-05`（モーダレス窓 `Escape` 協調＆配置メニュー前面展開）**: `U-11` で `Escape` 閉鎖が機能し、内側「ウィンドウ配置」メニュー展開中の `Escape` は内側のみ閉鎖して窓を誤閉鎖せず、配置メニューが窓 `overflow-hidden` に切り取られないこと
- [ ] **`UXQ-06`（`M-08a〜e` 自動検知 ＆ 60 シナリオ完走）**: 統合 `ShokoBan CI` 全 3 ジョブ `success`、公開 `manifest.json` が `expectedTotal: 60` / `passed: 60` / `failed: 0` / `skipped: 0` / `unexecuted: 0`・`M-01〜M-08` 全 0 違反であること
- [ ] **`UXQ-07`（AI 実 PNG 目視確認 0 崩れ）**: Phase 10 で AI が GitHub Pages の最新コミット実 PNG を直接取得・目視し、新規 32 シナリオおよび波及画面に見切れ・重なり・遮蔽・配色断絶・崩れが 0 件であることを確認したこと
- [ ] **`UXQ-08`（アーキテクチャガード無緩和 0 違反）**: `scripts/check-architecture.mjs`（`[UI/PURE-COMPONENT]` / `[HARDCODE/Z-INDEX]` / `[UI/FOUNDATION-ONLY]`）を 1 行も緩めず `npm run lint` が 0 違反通過すること
- [ ] **`UXQ-09`（仮名保護・セキュリティ・合成データ限定）**: ライブ仮名 ON 時のポップアップ内実名 0 漏洩、`security_spec.md` 非回帰、公開ギャラリー 100% 合成データ限定・`visual-site/` 未コミット・内部 ID 非露出を満たすこと
- [ ] **`UXQ-10`（既存 193 要件 ＆ 既存 28 シナリオ非回帰）**: ローカル全 4 ゲートおよび CI `verify`・`visual-verify`・`deploy-pages` がオールグリーンで既存機能デグレ 0 件であること

#### 10.4 Phase 5〜6 実装・テスト対象ファイル一覧（規模見積り）

- **新規・更新テスト ＆ E2E 基盤ファイル（Phase 5 Red — 計 10 ファイル）**:
  1. `src/domain/config/__tests__/workspaceFlowAndWindowPolicy.test.ts`（拡張：`D33-V27-C01〜08`, `D33-V27-F01〜05`）
  2. `src/components/primitives/__tests__/UiDropdownMenu.test.tsx`（拡張：`U18-V27-C01〜07`, `U18-V27-F01〜05`, `UXL1-01`, `UXL1-04`）
  3. `src/components/primitives/__tests__/UiOverlayContainers.test.tsx`（改修・拡張：既存 2 箇所 `layer="middle"` 同期＋`U22-V27-C01〜04`, `U22-V27-F01〜03`, `UXL1-02`）
  4. `src/components/primitives/__tests__/UiSheetTabBar.test.tsx`（拡張：`U24-V27-C01〜03`, `U24-V27-F01`, `UXL1-03`）
  5. `src/components/pure/__tests__/UnifiedModelessWindowFrame.test.tsx`（拡張：`U11-V27-C01〜03`, `U11-V27-F01〜03`, `UXL1-05`）
  6. `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx`（新規：`UXL2-01〜03, 06`, `UXL4-01〜08` 横断配線＆静的スキャン）
  7. `e2e/helpers/__tests__/v27QualityAndReport.test.ts`（新規：`V27-E2E-C01〜03`, `V27-E2E-F01〜03, F05`）
  8. `e2e/helpers/qualityMetrics.ts`（拡張：`M-08a〜e` 計測・純粋評価関数・ノードバー⇄ズーム HUD 非重複判定）
  9. `e2e/helpers/visualReportBuilder.ts`（拡張：7 カテゴリ 60 件統合 `manifest.json`＆`visual-site/index.html`＋ファイル間共有進捗記録）
  10. `e2e/popup-sweep.e2e.ts`（新規：全 32 シナリオ `UXL5-29〜60`）＋ `e2e/visual-smoke.e2e.ts`（60 件共有集計フック接続のみ・既存 28 シナリオ完全維持）
- **新規・更新プロダクションコード（Phase 6 Green — 約 11〜13 ファイル・推定合計約 1,200〜1,800 行）**:
  - `src/domain/config/workspaceFlowAndWindowPolicy.ts`（`D-33 Rev.19`）
  - `src/components/primitives/UiDropdownMenu.tsx`（`U-18 Rev.2` ポータル全面刷新）
  - `src/components/primitives/UiOverlayContainers.tsx`（`U-22 Rev.2` 必須 `layer: UiDrawerLayer`）
  - `src/components/primitives/UiSheetTabBar.tsx`（`U-24 Rev.2` `layer="foreground"` 統一）
  - `src/components/primitives/index.ts`（`UiDrawerLayer` 型再公開）
  - `src/components/pure/UnifiedModelessWindowFrame.tsx`（`U-11 Rev.5` `Escape` 協調＆配置メニュー前面ポータル）
  - `src/components/AppShell.tsx`（モバイル 2 ドロワー `layer="foreground"`＋テスト識別子整合）
  - `src/components/NodeGraphView.tsx`（ノードアクションバー ⇄ ズーム HUD 非重複化＋下ドロワー 3 種 `layer="middle"`）
  - `src/components/AiConsultantPanel.tsx`（`UiDrawerPanel` `layer="middle"` 結線）
  - `src/components/modeless/ModelessWindowContext.tsx` / `ModelessWindowHost.tsx`（初期座標クランプ・`Esc` 連動・最小化トレイ非干渉確認＆必要最小修正）
  - 必要時最小是正：`OutputAndShareView.tsx` / `TrashPermanentDeleteModal.tsx` / `WorkspaceDeepCopyModal.tsx` / `U-04` / `U-05`

---

## Stage D: Phase 7 — White-Box Falsification テスト設計 ＆ 攻撃監査記録

> **原則（Read White-Box, Assert Black-Box）**: Phase 6 Green 実装コード・全親コンテナ呼び出し箇所・`e2e/popup-sweep.e2e.ts` を精読し、実装固有の死角・イベント経路・セレクタ不整合・小数ビューポート境界を突く敵対的攻撃テスト（`WB-V27-01〜WB-V27-06`）を `src/components/__tests__/v27PopupOverlayAndWiring.test.tsx` へ追加する。攻撃成功（Red）時は直接実装修正を行わず、問題種別ごとの手戻りルールに従いプロダクション不具合は `Phase 6`、E2E テスト不具合は `Phase 5` へ正式差戻しを行う。

| ID | 攻撃対象 | 発見した構造的死角 / 攻撃仮説 | 判定・差戻し結果 |
| :--- | :--- | :--- | :--- |
| `WB-V27-01` | `U-18` `UiDropdownMenu.tsx` | `createPortal` 直下の外側 `<div>` ラッパーにも `data-popover-portal="true"` が付与されており、子が `position: fixed` のため外側ラッパーが `0×0` 矩形となる。`[data-popover-portal="true"]` 探索が `0×0` ラッパーを誤検出するリスクがある。外側ラッパーは `data-popover-portal-root="true"` とし、実パネル（`role="menu"` / `<section>`）のみへ `data-popover-portal="true"`（SSR フォールバックは `"false"`）を付与すること。 | **攻撃成功（Red）→ Phase 6 差戻修正 → Pass 確認済** |
| `WB-V27-02` | `U-22` `UiOverlayContainers.tsx` / `OutputAndShareView.tsx` | モーダル（`UiModalDialog`）・前面ドロワー（`UiDrawerPanel layer="foreground"`）・対面相談プレゼン（`presentMode`）を開いた直後はトリガーボタン等にフォーカスが残ることが多く、要素自身の React `onKeyDown` だけでは `Escape` 閉鎖が発火しない。`U-22` は `ownerDocument`（`window.`/`document.` 参照ゼロ）、`OutputAndShareView` は `window` の `keydown` リスナーと確実な `removeEventListener` 後始末が必要。 | **攻撃成功（Red）→ Phase 6 差戻修正 → Pass 確認済** |
| `WB-V27-03` | `U-18` × `U-11` Portal `Escape` 隔離 | React 19 Portal 経由のイベントバブリングで、モーダレス窓内の「ウィンドウ配置」メニュー展開中に `Escape` を押した際、メニュー閉鎖と同時に親モーダレス窓が誤閉鎖されないこと（`preventDefault` + `stopPropagation` ＆ `!event.defaultPrevented` 確認）。 | **初回 Pass 確認済** |
| `WB-V27-04` | `e2e/popup-sweep.e2e.ts` 実 DOM セレクタ ＆ 状態復元 | 実装ソース精読により E2E シナリオのセレクタ誤りを検出：① `[data-header-menu-id="menu"]` は実 ID `"current-menu"` と不一致、② ノード下ドロワー項目 `/全ノード・主張・接続一覧/`・`/立証構造の自動監査/` は実ラベル `/全ノード一覧/`・`/立証監査・要確認/` と不一致、③ ゴミ箱モーダル手順の `/ゴミ箱へ移動\|削除/` および画面遷移が実 UI（`ゴミ箱へ` ＆ `navigateUnifiedView(p, 'ゴミ箱・削除')`）と不一致。さらに 32 件 1 対 1 一致・ダーク/モバイル状態復元・空 `catch {}` 0 件を機械検証する。 | **攻撃成功（Red）→ Phase 5 差戻修正 → Pass 確認済** |
| `WB-V27-05` | `D-33` `computeAnchoredPopoverLayout` 小数境界攻撃 | `375.4×812.6` 等の小数ビューポート・サブピクセル矩形・極小 `maxHeightRatio: 0.0001`・極端座標（`-9999.5 / 9999.5`）において整数座標かつ厳密 4 辺収容不変条件が破綻しないこと。 | **初回 Pass 確認済** |
| `WB-V27-06` | v2.7 改修 4 プリミティブ内部 ID 非漏洩 | 改修された `U-18` / `U-22` / `U-24` / `U-11` に内部管理 ID（`REQ-*` / `M-0*` / `Phase *`）が混入していないこと。 | **初回 Pass 確認済** |

- **Phase 7 再検証結果**: 関連 8 テストファイル・**207 / 207 テスト Pass**（失敗 0・スキップ 0）。


