# CHANGE-v2.7 UX/UI 設計仕様書：全ポップアップ網羅検証（`M-08`）＆ 共通オーバーレイ表示構造根治

> **メタ情報**
> - **Change ID**: `CHANGE-v2.7`
> - **対応機能差分仕様**: [`docs/changes/CHANGE-v2.7-popup-sweep-and-overlay-remediation.md`](./CHANGE-v2.7-popup-sweep-and-overlay-remediation.md)（`REQ-194〜REQ-197` / `AC-01〜AC-08`）
> - **ステータス**: `Draft（Phase 0C 策定完了・必須承認ゲート⓪-C 待機中）`
> - **起票日**: `2027-01-02`
> - **原本 UX/UI 正本（Phase 0C〜10 読取専用・Phase 11 で統合）**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（`v2.3`）
> - **公開データ安全規約**: 実ブラウザ検証（Playwright）および公開 GitHub Pages には **100% 合成デモデータのみ** を使用し、実データ・個人情報（PII）・認証情報・秘密鍵の混入を絶対禁止する。スクリーンショット画像（`visual-site/`）はリポジトリへコミットしない。

---

## 0. 現行 GitHub Pages 実画面ベースライン確認（2027-01-02 取得）

- **取得元**: `https://jakenjarvis.github.io/ShokoBan/latest/manifest.json`
- **確認済ベースライン**: `commitSha: b626d07761054e14c56e3f6c8b0e3027a66857fa` / `runId: 53279545192`（Run #15）
- **現行カバレッジの事実**: `expectedTotal: 28` / `passed: 28` / `failed: 0` / `skipped: 0`（`standalone: 10`, `workspace: 11`, `overlay: 5`, `quality: 2`）。
- **未検証ギャップ ＆ 実コード調査で特定済の構造的欠陥**:
  1. `UiDropdownMenu` / `UiPopoverPanel`（`U-18`）およびそれを内部利用する `UiHelpPopover`（`U-25`）が、トリガー直下へ `position: absolute` でインライン描画されているため、`UiSheetTabBar`（`overflow-x-auto`）、`UnifiedModelessWindowFrame`（`overflow-hidden`）、左サイドバー（`overflow-y-auto`）、および `AppShell` の `<main style={{ zIndex: 10 }} className="relative overflow-hidden">` スタッキングコンテキストと `overflow` 境界によって切り取られる／背面へ潜る／ビューポート端からはみ出す構造欠陥が存在する。
  2. `AppShell` のモバイル下部クイック登録ドロワー（`mobile-quick-drawer`）およびモバイル左サイドバードロワー（`mobile-sidebar-drawer`）が `UiDrawerPanel`（`U-22`、`z=25` 固定）で描画されており、モバイル上部ヘッダー・下部タブバー（`z=40`）および `UiGlobalMessageDock`（`z=38`）の背面へ潜り込む。
  3. `NodeGraphView` のノード 1 回クリック下部コンテキスト・ノードアクションバー（`bottom-3 left-1/2 -translate-x-1/2`）が、`UnifiedInteractiveCanvasViewport`（`U-14`）の右下ズーム HUD（`bottom-3 right-3`）と同一底辺へ競合配置され、ボタン数・画面幅（特に `375×812`）によって重なり・はみ出しが生じる。
  4. `UnifiedModelessWindowFrame`（`U-11`）にキーボード `Esc` 閉鎖ハンドラが無く、窓内「ウィンドウ配置」メニュー展開時の `overflow-hidden` 切り取りと合わせて閉鎖・配置操作の一貫性が欠けている。

---

## 1. UX ジャーニー ＆ 情報優先順位

### 1.1 5 領域ポップアップ共通インタラクション原則
1. **即時発見・即時視認**: いかなるボタン・タブ・ノード・エッジをクリックしても、展開されたメニュー／ポップオーバー／小窓／ドロワー／モーダルは **親の `overflow` に 1px も切り取られず**、**画面 4 辺の内側** に **他要素に遮蔽されない最前面** で即座に表示されること。
2. **一貫した閉鎖と回復導線**:
   - ドロップダウン・ポップオーバー・ヘルプ・ドロワー・モーダル・モーダレス窓のすべてで、`Esc` キーまたは閉じるボタン（ポップオーバー・ドロップダウン・バックドロップ付モーダル/ドロワーは外側クリックも含む）により確実に閉鎖し、残骸バックドロップを残さず直前の操作文脈へ復帰できること。
3. **情報階層（`UX-01`・`UX-03` 維持）**:
   - ポップアップ内でも短い日本語タイトル・操作動詞を最優先とし、内部管理 ID の露出・ピルバッジ乱立・直書き色コードを禁止する。ライブ仮名 ON 時はメニュー項目・シート名・ワークスペース名・ノードアクションバー・モーダレス窓タイトルすべてで実名ゼロ漏洩を維持する。

### 1.2 領域別 UX ジャーニー
| 領域 | 入口（トリガー） | 展開時の期待体験 | 完了・閉鎖・回復導線 |
| :--- | :--- | :--- | :--- |
| **A. 最上部ヘッダー・サイドバー・未解錠トップバー** | ヘッダー左 6 ボタン（ロック／仮名表示／再認証／自動ロック／ワークスペース／現在画面）、右端設定ボタン、左サイドバー上部ワークスペース切替、未解錠 `U-28` 文字サイズ `Aa` | トリガー直下（下部余白不足時は上へ自動 Flip、左右端はビューポート内へ Clamp、高さ超過時は内部縦スクロール）へ最前面（`foregroundGlobalPopover: 45`）で展開。即時発火せず説明付き選択肢を提示。 | 項目選択・`×`・外側クリック・`Esc` で即閉鎖し設定反映。モバイル狭幅でも横はみ出し 0px・44px タッチ領域維持。 |
| **B. 最下部シートタブバー（`U-24`）** | 永続シートの「…」操作メニュー、「シート追加」ボタン、各シート切替・インライン名称変更、一時ページタブ切替・`×` 閉鎖 | `UiSheetTabBar` の `overflow-x-auto` を超えてポータル描画（`foregroundGlobalPopover: 45`）され、バーの**上側（`top-start` / `top-end` 基準＋左右 Clamp）**へ全項目が切り取りゼロで展開。最後の 1 枚削除時は理由付き disabled。 | 項目選択で即座にシート追加・複製・名称変更入力・削除完了。`Esc` / 外側クリックで安全閉鎖。 |
| **C. ノード・エッジクリック ＆ モーダレス窓操作** | ノード 1 回クリック（下部コンテキストアクションバー）、ノード上 3 アイコン（接続関係／詳細・編集／要確認フラグ）、関与者バッジ、ノードダブルクリック（完全編集）、関係線クリック（エッジ編集）、窓ヘッダー「ウィンドウ配置」メニュー | ①下部アクションバーは右下ズーム HUD（`U-14`）と物理非重複（PC・モバイルとも干渉ゼロ）。②小窓・編集窓は可視作業領域内へ収容配置。③窓内「ウィンドウ配置」ドロップダウンは `<section className="overflow-hidden">` を超えてポータル最前面展開（`foregroundGlobalPopover: 45` または `canvasMiddlePopover: 28` かつ他窓より前面）。 | `×` ボタン・`Esc` で安全閉鎖。4 配置切替（`canvas` / `viewport` / `dock-left` / `dock-right` / `dock-bottom` / `maximized`）後も窓内操作・再閉鎖が破綻しない。 |
| **D. コマンドバー・絞り込み・ヘルプ・下ドロワー・AI 相談** | 関係マップ（`追加`/`絞り込み`/`作業台`/`ツール`・下ドロワー 3 種）、キャンバス右下「キャンバス操作ガイド」（`U-25`）、時系列（`絞り込み`/`前提事情・背景`/`追加`）、人物相関（`書き出し`）、AI 相談内「仮名化解除の確認」 | `<main>` の `overflow-hidden` / `z=10` スタッキングコンテキストに閉じ込められずポータルで最前面展開。下ドロワー 3 種は `UiSheetTabBar` 上部領域内に見切れなく収容。 | 条件変更・起動後は選択完了または `Esc` / `×` で即閉鎖。 |
| **E. シェル＆モバイル＆画面固有モーダル・ドロワー・通知ドック** | 横断検索（`⌘K`）、新規ワークスペース作成（`U-01`）、事案まるごと複製、一時プライバシーカバー、ゴミ箱完全削除確認、モバイル下部「＋記録」シート・左サイドバードロワー、通知ドック展開、対面提示全画面 | モバイルドロワー 2 種は `layer="foreground"`（`z=45` ＋バックドロップ）でモバイル上部ヘッダー・下部タブバー（`z=40`）より前面に完全表示。モーダルは `foregroundModal: 50` で中央収容（`max-h-[90dvh]` 内部スクロール）。 | キャンセル・`×`・`Esc`・バックドロップクリック（保護カバー除く）で確実に閉鎖。 |

---

## 2. UI 影響全数インベントリ（全 56 UI コンポーネント完全掲載）

> `docs/UX_UI_SPEC.md` §7.1 準拠。リポジトリ内の全 56 UI ファイル（`src/App.tsx`＋`src/components/**/*.tsx`）を 1 件残らず掲載し、「対象／対象外」と根拠を確定する。

### 2.1 ルート ＆ トップレベル画面・コンテナ・モーダル（22 ファイル）
| # | ファイルパス | 判定 | 具体的な変更内容 / 除外理由 |
| :-: | :--- | :-: | :--- |
| 1 | `src/App.tsx` | 対象外 | ルート状態配線の変更なし（未解錠 4 画面・`AppShell` への既存 Props を維持）。 |
| 2 | `src/components/AppShell.tsx` | **対象** | ①モバイル 2 ドロワー（`mobile-quick-drawer` / `mobile-sidebar-drawer`）へ `UiDrawerPanel` 必須 `layer="foreground"` を結線し、ヘッダー/下部タブバー（`z=40`）より前面かつバックドロップ閉鎖対応化。②左サイドバー・上部ヘッダー 7 ポップオーバーのテスト識別子（`data-testid` / `panelTestId`）整合と `M-08` スイープ対象化。③`UiGlobalMessageDock` 展開時の非重複維持。 |
| 3 | `src/components/NodeGraphView.tsx` | **対象** | ①ノード 1 回クリック下部コンテキストアクションバーの配置を右下ズーム HUD（`U-14`）および狭幅モバイル（`375×812`）と物理非重複化（PC: ズーム HUD 上側または安全左オフセット・モバイル: 画面幅内折り返し＋44px＋HUD 上方退避）。②下ドロワー 3 種へ `UiDrawerPanel` 必須 `layer="middle"` を結線。③コマンドバー 3 メニュー（`追加`/`作業台`/`ツール`）のポータル展開・`M-08` 検証対応（必要時 `layer` 調整・テスト識別子整備）。 |
| 4 | `src/components/EvidenceWorkspaceView.tsx` | 対象外 | 外部送信確認ダイアログは既に `role="dialog"` 固定オーバーレイ実装済（既存画面描画は維持し、`U-18` 利用箇所は自動でポータル恩恵を受ける）。※スイープで問題検出時は `Phase 6` へ差戻し対象。 |
| 5 | `src/components/TimelinePersonOrgView.tsx` | 対象外 | 時系列（`U-07`）と人物相関（`U-08`）を純粋部品として内包するため、`U-07`/`U-08`/`U-18` 改修で自動整合。親コンテナ配線自体は不変。 |
| 6 | `src/components/PaymentsLedgerView.tsx` | 対象外 | 独自ポップアップ/ドロップダウンを持たない専用タブ画面（既存 28 シナリオで継続検証）。 |
| 7 | `src/components/AiAndLawView.tsx` | 対象外 | 外部送信確認ダイアログは既存固定モーダルで動作しており、今回仕様上の変更不要（既存 28 シナリオ維持）。 |
| 8 | `src/components/OutputAndShareView.tsx` | **対象** | 対面提示フルスクリーンオーバーレイの `M-08` 実ブラウザ検証（最前面表示・4 辺収容・`Esc`/終了ボタン閉鎖）対象として検証し、閉鎖・Z-Index・44px 不備があれば修正。 |
| 9 | `src/components/CrossScopeManagementHub.tsx` | 対象外 | 2 ペイン横断管理ビューであり新規ポップアップ変更なし（既存 28 シナリオ維持）。 |
| 10 | `src/components/LibrarySettingsGuideView.tsx` | 対象外 | ゴミ箱からの `TrashPermanentDeleteModal` 起動元として実ブラウザ検証対象だが、画面本体レイアウト変更なし。 |
| 11 | `src/components/AiConsultantPanel.tsx` | **対象** | `UiDrawerPanel` 必須 `layer` Prop 結線（デスクトップ通常ドックまたはモバイル前面シートの適切な `layer` 指定）および内包 `U-13` ポップオーバーの `M-08` 実ブラウザ検証。 |
| 12 | `src/components/AiConsultantLogViewer.tsx` | 対象外 | `global-ai` 内の履歴ビューア。今回モーダル構造変更なし。 |
| 13 | `src/components/LandingPage.tsx` | 対象外 | `U-28`（`StandaloneTopBar`）の文字サイズポップオーバー改修を透過継承するためコンテナ変更なし。 |
| 14 | `src/components/VaultGateScreen.tsx` | 対象外 | `U-28` 透過継承のみ。認証・暗号ゲート本体の変更なし。 |
| 15 | `src/components/ShareGuestViewer.tsx` | 対象外 | `U-28` 透過継承のみ。共有復号ロジック変更なし。 |
| 16 | `src/components/BuiltInUserGuide.tsx` | 対象外 | 静的ガイド表示のみでポップアップなし。 |
| 17 | `src/components/HelpPage.tsx` | 対象外 | `U-28` 透過継承のみ。ヘルプ本文変更なし。 |
| 18 | `src/components/TrashPermanentDeleteModal.tsx` | **対象** | 実ブラウザスイープ対象（`modal-trash-permanent-delete-pc-light`）。`Esc`/キャンセル閉鎖・4 辺収容・`M-08` 合格確認および必要時の最小是正。 |
| 19 | `src/components/WorkspaceDeepCopyModal.tsx` | **対象** | 実ブラウザスイープ対象（`modal-workspace-deep-copy-pc-light`）。`Esc`/キャンセル閉鎖・4 辺収容・`M-08` 合格確認および必要時の最小是正。 |
| 20 | `src/components/BacklinkInspectorPanel.tsx` | 対象外 | `node-detail` 窓・下ドロワー内インスペクタであり独自ポップアップなし。 |
| 21 | `src/components/PwaInstallControl.tsx` | 対象外 | 設定ポップオーバー内導線（iOS ガイドモーダルは iOS UA 条件限定のため既存構造維持）。 |
| 22 | `src/components/WorkspaceSkeleton.tsx` | 対象外 | 読込中スケルトン表示のみでインタラクティブポップアップなし。 |

### 2.2 モーダレス窓フレームワーク（4 ファイル）
| # | ファイルパス | 判定 | 具体的な変更内容 / 除外理由 |
| :-: | :--- | :-: | :--- |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | **対象** | キャンバス配置・ビューポート配置モーダレス窓の初期オープン座標が可視作業領域内（ヘッダー・コマンドバー・シートバー内側）へ確実に収まることの確認および必要時の安全クランプ整備。 |
| 24 | `src/components/modeless/ModelessWindowForms.tsx` | **対象** | ノード上 3 コンパクト窓（`node-connections` / `node-detail` / `node-flag`）、完全編集窓（`U-02`）、エッジ編集窓（`U-03`）の全実ブラウザスイープ対象（`M-01〜M-08` 合格確認・検出不具合修正）。 |
| 25 | `src/components/modeless/ModelessWindowFrame.tsx` | 対象外 | テスト・レガシー互換ラッパー（`U-11` 変更を透過継承、`U-11` 必須 Props 追加時のみ同期）。 |
| 26 | `src/components/modeless/ModelessWindowHost.tsx` | **対象** | 最小化トレイ位置が最下部シートタブバー・モバイル下部バーと干渉しないこと、および最前面フォーカス窓の `Esc` 閉鎖連動・`M-08` 整合確認。 |

### 2.3 純粋 UI コンポーネント層 `U-01〜U-16`・`U-28`（17 ファイル）
| # | 部品 ID | ファイルパス | 判定 | 具体的な変更内容 / 除外理由 |
| :-: | :-: | :--- | :-: | :--- |
| 27 | `U-01` | `src/components/pure/CreateWorkspaceModal.tsx` | **対象** | `UiModalDialog` 利用モーダルとしてスイープ検証（`modal-create-workspace-pc-light`）＆ `M-08` 合格確認。 |
| 28 | `U-02` | `src/components/pure/EntityFullEditorForm.tsx` | **対象** | ノードダブルクリック完全編集窓（`node-dblclick-full-editor-pc-light`）の中身として `M-01〜M-08` 検証。 |
| 29 | `U-03` | `src/components/pure/GraphEdgeEditorForm.tsx` | **対象** | エッジクリック編集窓（`node-edge-click-editor-pc-light`）の中身として `M-01〜M-08` 検証。 |
| 30 | `U-04` | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` | **対象** | ノード上 3 アイコン（接続関係／詳細・編集／要確認フラグ）および関与者バッジのクリック操作性・テスト識別子/ARIA 整合・`M-08` 実ブラウザ検証。 |
| 31 | `U-05` | `src/components/pure/MultiEdgeSvgLayer.tsx` | **対象** | 関係線（エッジ）クリックヒット領域の実ブラウザ確実到達確認（`node-edge-click-editor-pc-light`）。 |
| 32 | `U-06` | `src/components/pure/CanvasDualFilterBar.tsx` | **対象** | `UiPopoverPanel`（絞り込み）のポータル展開・`M-08` 検証（`popup-graph-add-and-filter-pc-light`）および `layer` 整合。 |
| 33 | `U-07` | `src/components/pure/TimelinePerspectiveView.tsx` | **対象** | コマンドバー内 2 ポップオーバー（絞り込み／前提事情・背景）＋ 1 ドロップダウン（追加）のポータル展開・`M-08` 検証（`popup-timeline-and-actor-menus-pc-light`）。 |
| 34 | `U-08` | `src/components/pure/ActorRelationPerspectiveView.tsx` | **対象** | コマンドバー内「書き出し」ドロップダウンのポータル展開・`M-08` 検証（`popup-timeline-and-actor-menus-pc-light`）。 |
| 35 | `U-09` | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` | 対象外 | 独自ポップアップなし（争点シート切替時の表示のみ `sheet-add-and-switch-all-categories-pc-dark` で確認）。 |
| 36 | `U-10` | `src/components/pure/EgovCachedLawsPanel.tsx` | 対象外 | キャッシュ一覧パネルのみで独自ポップアップなし。 |
| 37 | `U-11` | `src/components/pure/UnifiedModelessWindowFrame.tsx` | **対象** | ①窓ヘッダー「ウィンドウ配置」`UiDropdownMenu` の `overflow-hidden` 非クリッピング化（`U-18` ポータル＋適切な `layer` 整合）。②窓内フォーカス時の `Escape` キー閉鎖対応（内部ドロップダウン展開中はドロップダウン優先閉鎖）。 |
| 38 | `U-12` | `src/components/pure/AiProposalBatchQueueView.tsx` | 対象外 | AI 相談パネル内の承認キュー一覧であり独自ポップアップなし。 |
| 39 | `U-13` | `src/components/pure/AiComposerSettingsBar.tsx` | **対象** | 「仮名化解除の確認」`UiPopoverPanel` のポータル展開・`M-08` 実ブラウザ検証（`popup-ai-pseudonym-popover-pc-light`）。 |
| 40 | `U-14` | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` | **対象** | 右下ズーム HUD 内 `UiHelpPopover`（「キャンバス操作ガイド」）のポータル展開・非クリッピング・`M-08` 検証（`popup-canvas-help-popover-pc-light`）。 |
| 41 | `U-15` | `src/components/pure/HumanFirstEntityTitle.tsx` | 対象外 | 見出し表示専用部品でポップアップなし。 |
| 42 | `U-16` | `src/components/pure/UnifiedTemporalExpressionPicker.tsx` | 対象外 | フォーム内時期入力部品でポップアップなし（`U-02` 内で表示継続検証）。 |
| 43 | `U-28` | `src/components/pure/StandaloneTopBar.tsx` | **対象** | 未解錠画面の文字サイズ `Aa` ポップオーバーのポータル展開・PC/モバイル `M-08` 検証（`popup-standalone-fontsize-*`）。 |

### 2.4 基礎 UI プリミティブ層 `U-17〜U-27`（11 ファイル）
| # | 部品 ID | ファイルパス | 判定 | 具体的な変更内容 / 除外理由 |
| :-: | :-: | :--- | :-: | :--- |
| 44 | `U-17` | `src/components/primitives/UiButton.tsx` | 対象外 | ボタン基礎部品。サイズ・44px 契約は既存維持。 |
| 45 | `U-18` | `src/components/primitives/UiDropdownMenu.tsx` | **対象（中核）** | `UiDropdownMenu` / `UiPopoverPanel` の全面刷新：①トリガー要素 Ref から `ownerDocument.body` へ `createPortal` で固定描画（`position: fixed` ＋ `WORKSPACE_LAYER_Z_INDEX`）。②`D-33` 純粋関数 `computeAnchoredPopoverLayout` で上下 Flip・左右 Clamp・`maxHeight` 動的算出。③展開中のスクロール／リサイズ再計測追従、`Esc`/外側クリック閉鎖（残骸バックドロップゼロ）、閉じ後フォーカス復帰。④グローバル `window.`/`document.` 直参照ゼロ（`[UI/PURE-COMPONENT]` 0 違反）。 |
| 46 | `U-19` | `src/components/primitives/UiSegmentedTabs.tsx` | 対象外 | タブ部品のみでポップアップなし。 |
| 47 | `U-20` | `src/components/primitives/UiCommandBar.tsx` | 対象外 | コマンドバー枠組み。内包する `U-18` がポータル化されるため枠組み変更不要。 |
| 48 | `U-21` | `src/components/primitives/UiFormControls.tsx` | 対象外 | 入力コントロール基礎部品。ポップアップなし。 |
| 49 | `U-22` | `src/components/primitives/UiOverlayContainers.tsx` | **対象（中核）** | `UiDrawerPanel` へ **必須（non-optional）`layer: 'middle' | 'foreground'`** を追加。`layer="foreground"` 時は `position: fixed`（`WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover: 45`）＋クリック閉鎖バックドロップ（`zIndex: 44`）でモバイル上部ヘッダー／下部タブバー（`z=40`）に遮蔽されない前面展開を保証。`UiModalDialog` の `Esc` / バックドロップ閉鎖・フォーカス整合を確認。 |
| 50 | `U-23` | `src/components/primitives/UiGlobalMessageDock.tsx` | **対象** | 展開／折りたたみ／非表示操作の `M-08` 実ブラウザ検証（`modal-message-dock-and-face-to-face-pc-light`）。 |
| 51 | `U-24` | `src/components/primitives/UiSheetTabBar.tsx` | **対象（中核）** | 永続シート「…」メニューおよび「シート追加」ドロップダウンの `layer` を `"foreground"`（`z=45`）へ引き上げ、左サイドバー（`z=35`）や `overflow-x-auto` 枠による遮蔽・切り取りを完全排除。テスト識別子（`menuTestId` 等）整備。 |
| 52 | `U-25` | `src/components/primitives/UiFeedbackPrimitives.tsx` | **対象** | `UiHelpPopover` の `UiPopoverPanel` ポータル移行追従・`layer` 整合・`M-08` 実ブラウザ検証。 |
| 53 | `U-26` | `src/components/primitives/UiSurfaceCard.tsx` | 対象外 | カード・一覧行基礎部品。ポップアップなし。 |
| 54 | `U-27` | `src/components/primitives/UiBadgeAndSvgText.tsx` | 対象外 | バッジ・SVG テキスト基礎部品。ポップアップなし。 |

### 2.5 共通 UI ヘルパー（2 ファイル）
| # | ファイルパス | 判定 | 具体的な変更内容 / 除外理由 |
| :-: | :--- | :-: | :--- |
| 55 | `src/components/ui/MaskedSecretInput.tsx` | 対象外 | パスフレーズ入力専用ヘルパー。ポップアップなし。 |
| 56 | `src/components/ui/SafeMarkdownContent.tsx` | 対象外 | Markdown 安全描画ヘルパー。ポップアップなし。 |

---

## 3. 導線対称性マトリクス

| ポップアップ種別 | 出現箇所（全網羅） | 展開方法 | 非クリッピング / レイヤー | 閉鎖方法（対称性） | 仮名・テーマ・44px |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ドロップダウンメニュー（`UiDropdownMenu`）** | `UiSheetTabBar`（「…」/「シート追加」）、`NodeGraphView`（追加/作業台/ツール）、`UnifiedModelessWindowFrame`（ウィンドウ配置）、`TimelinePerspectiveView`（追加）、`ActorRelationPerspectiveView`（書き出し） | トリガー押下 | `ownerDocument.body` ポータル（`position: fixed`）＋ `D-33` Flip/Clamp、`layer` 準拠 `WORKSPACE_LAYER_Z_INDEX` | 項目選択（`closeOnSelect`）／外側クリック／`Esc`／再クリック | ライブ仮名反映・ライト/ダーク両対応・全メニュー項目 `min-h-[44px]` |
| **ポップオーバー（`UiPopoverPanel` / `UiHelpPopover`）** | `AppShell`（左 6 メニュー・右設定・サイドバー切替）、`StandaloneTopBar`（`Aa`）、`CanvasDualFilterBar`（絞り込み）、`TimelinePerspectiveView`（絞り込み・前提背景）、`AiComposerSettingsBar`（仮名化解除確認）、`UnifiedInteractiveCanvasViewport`（操作ガイド） | トリガー押下 | 同上（ポータル＋Flip/Clamp＋最大高さスクロール） | `×` ボタン／外側クリック／`Esc`／再クリック | ライブ仮名反映・ライト/ダーク両対応・`375×812` でも 4 辺収容 |
| **ノードコンテキストバー ＆ モーダレス窓（`U-11` / `NodeGraphView`）** | ノード 1 回クリック、ノード上 3 ボタン、関与者バッジ、ノードダブルクリック、エッジクリック | クリック / ダブルクリック | 下部バーはズーム HUD と非重複配置。モーダレス窓は可視作業領域内配置＋配置メニューはポータル最前面 | キャンバス背景クリック（バー解除）／窓 `×` ボタン・`Esc` | タイトル最優先（`U-15`）・44px・ライト/ダーク両対応 |
| **ドロワー（`UiDrawerPanel`）** | `NodeGraphView` 下ドロワー 3 種（`layer="middle"`）、`AppShell` モバイル 2 ドロワー（`layer="foreground"`）、`AiConsultantPanel`（右ドック／モバイル） | メニュー / 下部タブ / AI ボタン | `middle`（`z=25`：キャンバス内）と `foreground`（`z=45`＋バックドロップ：モバイル上部/下部バーより前面）を型強制分離 | `×` ボタン／`Esc`／（`foreground` 時は外側バックドロップクリック） | 44px・スクロール独立・横溢れ 0px |
| **モーダル（`UiModalDialog` ＆ 確認モーダル）** | 横断検索、新規ワークスペース（`U-01`）、まるごと複製、プライバシーカバー、ゴミ箱完全削除、外部送信確認、同期競合、対面提示 | メニュー / ボタン / `⌘K` | `foregroundModal: 50`・ビューポート中央 `max-h-[90dvh]` | `×`／キャンセル／`Esc`／外側クリック（保護カバー除く） | 44px・ライト/ダーク・仮名保護 |

---

## 4. 状態マトリクス

| 状態 | 期待されるポップアップ・オーバーレイの振る舞い |
| :--- | :--- |
| **通常状態（Normal）** | トリガー基準の理想位置（`bottom-start` / `bottom-end` / `top-start` / `top-end`）へ余白 `8px`（`POPOVER_VIEWPORT_MARGIN_PX`）を保って開く。 |
| **画面端・狭小空間（Flip ＆ Clamp）** | 下部（シートタブバー・ズーム HUD）で開くメニューは上方向へ自動配置／下方向指定でも下余白不足なら上へ Flip。左右端からはみ出す場合は `[margin, viewportWidth - width - margin]` へ Clamp。上下とも狭い場合は大きい側へ配置し `maxHeight` を自動制限して内部縦スクロールさせる。 |
| **空状態（選択肢 0 件）** | `UiDropdownMenu` の `items: []` は「選択できる項目がありません」を非潰れ高さ（`>= 40px`）で表示し `Esc`/外側クリックで閉鎖可能。 |
| **大量件数・長文（Overflow）** | 「シート追加」12 種・多数ノード一覧・長文事案名でも、メニュー枠自体は `maxHeight` と `maxWidth <= viewportWidth - 16px` 内に収まり、項目内テキストは `[overflow-wrap:anywhere]` で横溢れゼロ。 |
| **エラー・無効状態（Disabled）** | 最後の 1 枚シート「削除」や非キャンバス時の「キャンバス上に配置」は理由説明付き `disabled` で誤操作防止。 |
| **ライブ仮名 ON（`UX-06`）** | ヘッダーワークスペースメニュー、サイドバー切替、シートタブ、ノードアクションバー、モーダレス窓タイトル、検索モーダルのすべてでダミー実名ゼロ漏洩。 |
| **ライト／ダーク ＆ 文字サイズ（14 / 16 / 19px）** | ポータル先（`document.body`）は `html.dark` と `html` ルート `font-size` を継承するため、全ポップアップで明暗・3 段階文字サイズが即座に完全同期。 |
| **モバイル狭幅（`375×812`）＆ キーボード** | 全操作ボタン `>= 44×44px`、横溢れ `0px`、モバイル 2 ドロワーが上下固定バーに隠れず、ノードアクションバーがズーム HUD と重ならないこと。 |

---

## 5. 純粋 UI 部品（`U-xx`）抽出・改修候補リスト（`Phase 1` 入力）

1. **ドメイン純粋契約拡張 `D-33`（`workspaceFlowAndWindowPolicy`）**:
   - 新設純粋関数 `computeAnchoredPopoverLayout(input: AnchoredPopoverLayoutInput): Result<AnchoredPopoverLayout>`
   - 定数化: `POPOVER_VIEWPORT_MARGIN_PX = 8`, `POPOVER_TRIGGER_GAP_PX = 4`, `POPOVER_MIN_HEIGHT_PX = 96`, `POPOVER_MAX_VIEWPORT_HEIGHT_RATIO = 0.7`
2. **既存純粋基礎部品の拡張（新規 `U-xx` 濫造を避け既存責務内で完結）**:
   - **`U-18`（`UiDropdownMenu` / `UiPopoverPanel`）**: React Ref（`ownerDocument.body` / `ownerDocument.defaultView`）＋ `createPortal` ＋ `D-33` `computeAnchoredPopoverLayout` によるポータル＆自動 Flip/Clamp/追従描画へ刷新（`[UI/PURE-COMPONENT]` 0 違反）。
   - **`U-22`（`UiOverlayContainers` / `UiDrawerPanel`）**: **必須（non-optional）Prop `layer: 'middle' | 'foreground'`** を追加し、全呼び出し親コンテナ（`AppShell` / `NodeGraphView` / `AiConsultantPanel`）でのレイヤー指定漏れを `tsc --noEmit` で機械封殺。
   - **`U-24`（`UiSheetTabBar`）**: シート「…」メニューと「シート追加」メニューの `layer="foreground"` 統一とテスト識別子整理。
   - **`U-11`（`UnifiedModelessWindowFrame`）**: `Escape` キー閉鎖および「ウィンドウ配置」メニューのポータル＋前面レイヤー整合。
3. **コンテナ留置（理由明記）**:
   - `NodeGraphView` 下部コンテキストノードアクションバー：現時点では `NodeGraphView` 固有の選択ノード状態＋`launchContextAction` 調停に特化した 40 行未満の薄い HUD 枠のためコンテナ留置とし、配置（ズーム HUD 非重複・モバイル安全配置）を改善する。

---

## 6. 実ブラウザ撮影・網羅スイープ対象リスト（100% 合成デモデータ限定）

### 6.1 自動 DOM 異常検知メトリクス（`M-01〜M-08`）
既存 7 メトリクス（`M-01`: 横溢れ・右端クリップ・バー内ボタン重なり、`M-02`: モバイル 44px・固定ヘッダー `<= 15%`、`M-03`: テーマ・ルート文字サイズ、`M-04`: 状態維持、`M-05`: 仮名ゼロ漏洩、`M-06`: コンソール/ページ/HTTP/画像エラー 0、`M-07`: axe-core critical/serious 0）に加え、新設メトリクス **`M-08`（Popup/Overlay Visibility & Anti-Clipping Guard）** を全ポップアップスイープケースへ強制適用する：
- **`M-08a` 実在＆非潰れ**: 指定ポップアップ要素が可視かつ `width >= 80px`, `height >= 40px`。
- **`M-08b` 祖先 `overflow` 非クリッピング**: 対象要素から `body` までの全祖先 `overflow` クリップ領域（`hidden`/`clip`/`auto`/`scroll`）との交差可視面積比率 `>= 0.98`。
- **`M-08c` ビューポート 4 辺収容**: `rect.left >= -1 && rect.right <= viewportWidth + 1 && rect.top >= -1 && rect.bottom <= viewportHeight + 1`。
- **`M-08d` 最前面ヒットテスト（非遮蔽）**: ポップアップ内の可視主要ポイント（先頭・中央・末尾の可視インタラクティブ要素またはパネル内安全点）で `document.elementFromPoint(x, y)` がポップアップ自身またはその子孫を返すこと。
- **`M-08e` 確実な閉鎖**: 閉鎖操作（`Esc` または閉じるボタン）後に対象ポップアップ要素およびバックドロップが非表示（`count === 0` または `hidden`）となること。

### 6.2 全 60 シナリオ構成（既存 28 シナリオ完全維持 ＋ 新規 32 ポップアップ網羅スイープ）

> 既存 28 シナリオ（`standalone: 10` / `workspace: 11` / `overlay: 5` / `quality: 2`）は 1 件も削除・変更せず完全維持する。以下は新規追加する **32 シナリオ（3 新カテゴリ：`popup` 12件 / `sheet` 5件 / `node-overlay` 15件）** の全数定義である。

#### 新カテゴリ `popup`（上部メニュー・サイドバー・未解錠トップバー・各画面コマンドバー・ヘルプ・AI 相談：12 シナリオ）
| # | ケース ID | 画面・条件 | 主要操作手順 | 期待表示・`M-08` 検証対象 |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `popup-standalone-fontsize-pc-light` | `/`・`1280×800`・ライト | 未解錠 `U-28` 文字サイズ `Aa` ボタン押下 → 検証 → `Esc` 閉鎖 | 3 段階（14/16/19px）ポップオーバーが切り取り・見切れなく展開し `Esc` で閉鎖 |
| 2 | `popup-standalone-fontsize-mobile-dark` | `/`・`375×812`・ダーク | ダーク切替後、`Aa` ボタン押下 → 検証 → `Esc` 閉鎖 | モバイル右端から左方向へ安全 Clamp 収容、44px・ダーク配色一致 |
| 3 | `popup-header-name-display-pc-light` | `/app`・`1280×800`・ライト | 上部ヘッダー「実名・仮名表示切替メニュー」押下 → 検証 → `Esc` 閉鎖 | 仮名保護説明・切替選択肢が最前面展開、見切れゼロ |
| 4 | `popup-header-reauth-and-autolock-pc-light` | `/app`・`1280×800`・ライト | 「再認証の有効時間メニュー」展開・`M-08` 検証・閉鎖 → 「自動ロックタイマーメニュー」展開・`M-08` 検証・撮影 → 閉鎖 | 両メニューとも説明・時間選択肢が欠けなく展開し閉鎖残骸ゼロ |
| 5 | `popup-header-workspace-and-menu-pc-light` | `/app`・`1280×800`・ライト | 「ワークスペースメニュー」展開・`M-08` 検証・閉鎖 → 「現在画面メニュー」展開・`M-08` 検証・撮影 → 閉鎖 | 事案一覧・新規作成・同スコープ画面移動項目が最前面展開 |
| 6 | `popup-header-settings-pc-dark` | `/app`・`1280×800`・ダーク | ダーク切替後、右端「表示・環境設定」ボタン押下 → 検証 → `Esc` 閉鎖 | 右端トリガーでも左内側へ完全収容、テーマ・文字サイズ・稼働モード表示 |
| 7 | `popup-sidebar-workspace-switcher-pc-light` | `/app`・`1280×800`・ライト | 左サイドバー上部「ワークスペース切替」押下 → 検証 → `Esc` 閉鎖 | サイドバー `overflow-y-auto` に切り取られずポータル最前面展開 |
| 8 | `popup-graph-add-and-filter-pc-light` | `/app` 関係マップ・`1280×800`・ライト | コマンドバー「ノードを追加」展開・`M-08` 検証・閉鎖 → 「絞り込み」ポップオーバー展開・`M-08` 検証・撮影 → 閉鎖 | 全 11 ノード・全 12 エッジフィルタが `<main>` に遮蔽/切り取りされず展開 |
| 9 | `popup-graph-workbench-and-tools-pc-light` | `/app` 関係マップ・`1280×800`・ライト | 「作業台」展開・`M-08` 検証・閉鎖 → 「ツール」展開・`M-08` 検証・撮影 → 閉鎖 | 専門作業台・一覧/監査/チェックリスト項目が右端はみ出しゼロで展開 |
| 10 | `popup-canvas-help-popover-pc-light` | `/app` 関係マップ・`1280×800`・ライト | 右下ズーム HUD「キャンバス操作ガイド」（`U-25`）押下 → 検証 → `Esc` 閉鎖 | 画面右下から上・左方向へ自動収容、キャンバス `overflow-hidden` 非クリッピング |
| 11 | `popup-timeline-and-actor-menus-pc-light` | `/app` 時系列＆人物相関・`1280×800`・ライト | 時系列画面の「絞り込み」「前提事情・背景」「追加」3 ポップアップを順次 `M-08` 検証 → 人物相関画面「書き出し」ドロップダウン展開・`M-08` 検証・撮影 → 閉鎖 | 両視点の全コマンドバーポップアップが切り取り・遮蔽ゼロで開閉 |
| 12 | `popup-ai-pseudonym-popover-pc-light` | `/app` AI 相談開・`1280×800`・ライト | 右ドック AI 相談を開き、設定バー（`U-13`）の「仮名化解除の確認」トリガー押下 → 検証 → `Esc` 閉鎖 | 右端ドック内から開いても画面右端・下端をはみ出さず上・左へ収容 |

#### 新カテゴリ `sheet`（最下部シートタブバー・操作メニュー・シート追加・ページタブ：5 シナリオ）
| # | ケース ID | 画面・条件 | 主要操作手順 | 期待表示・`M-08` 検証対象 |
| :-: | :--- | :--- | :--- | :--- |
| 13 | `sheet-context-menu-pc-light` | `/app`・`1280×800`・ライト | 最下部シートタブバーの永続シート「…」ボタン押下 → 検証 → `Esc` 閉鎖 | `overflow-x-auto` バーの上側へポータル展開、サイドバーにも隠れず全 3 項目可視 |
| 14 | `sheet-add-menu-pc-light` | `/app`・`1280×800`・ライト | 最下部シートタブバー「シート追加」ボタン押下 → 検証 → `Esc` 閉鎖 | 4 カテゴリ 12 種シート一覧が上方向へ全辺収容・スクロール可能で展開 |
| 15 | `sheet-add-and-switch-all-categories-pc-dark` | `/app`・`1280×800`・ダーク | 「シート追加」から時系列・人物相関・争点シートを追加・切替し、複製→削除まで確認・撮影 | 追加・切替・複製・削除（および最後 1 枚保護）が破綻なく動作 |
| 16 | `sheet-page-tab-open-and-close-pc-light` | `/app`・`1280×800`・ライト | 左サイドバーから証跡・金銭画面を一時ページタブとして開き切替・撮影 → `×` で閉鎖 | 右側一時ページタブゾーンに破線タブが表示され、`×` で完全閉鎖し永続シートへ復帰 |
| 17 | `sheet-add-menu-mobile-light` | `/app`・`375×812`・ライト | モバイル狭幅で最下部シートバー「シート追加」展開・`M-08` 検証・撮影 → 閉鎖後「…」メニュー展開・`M-08` 検証・閉鎖 | 狭幅でも左右 4 辺完全収容・44px・下部モバイルタブバー非遮蔽 |

#### 新カテゴリ `node-overlay`（ノード/エッジクリック・小窓・編集窓・配置メニュー・下ドロワー・各種モーダル：15 シナリオ）
| # | ケース ID | 画面・条件 | 主要操作手順 | 期待表示・`M-08` 検証対象 |
| :-: | :--- | :--- | :--- | :--- |
| 18 | `node-click-action-bar-pc-light` | `/app` 関係マップ・`1280×800`・ライト | キャンバス上の合成デモノードを 1 回クリック → 下部コンテキストノードアクションバー検証・撮影 → 背景クリック解除 | アクションバーが `M-08` 合格かつ右下ズーム HUD（`U-14`）と重なり面積 `0px²` |
| 19 | `node-click-action-bar-mobile-dark` | `/app` 関係マップ・`375×812`・ダーク | モバイル・ダークでノード 1 回クリック → 下部コンテキストノードアクションバー検証・撮影 → 解除 | 横溢れ 0px・44px・ズーム HUD およびモバイル下部タブバーと非重複 |
| 20 | `node-oncard-connections-window-pc-light` | `/app` 関係マップ・`1280×800`・ライト | ノードカード上「接続関係」アイコン押下 → `node-connections` コンパクト窓検証・撮影 → `Esc`/閉じる | コンパクト窓が可視作業領域内へ完全収容、接続一覧・新規接続ボタン操作可 |
| 21 | `node-oncard-detail-window-pc-light` | `/app` 関係マップ・`1280×800`・ライト | ノードカード上「詳細・逆引き・編集」アイコン押下 → `node-detail` コンパクト窓検証・撮影 → 閉じる | タイトル最優先・バックリンク・完全編集ボタンが切り取りゼロで表示 |
| 22 | `node-oncard-flag-window-pc-light` | `/app` 関係マップ・`1280×800`・ライト | ノードカード上「要確認フラグ」アイコン押下 → `node-flag` コンパクト窓検証・撮影 → 閉じる | フラグ切替操作が遮蔽ゼロで実行・閉鎖可能 |
| 23 | `node-dblclick-full-editor-pc-light` | `/app` 関係マップ・`1280×800`・ライト | ノードカードをダブルクリック → `entity-full-editor`（`U-02`）窓検証・撮影 → 閉じる | タイトル・時期ピッカー・詳細フォームが収容され保存/閉鎖可能 |
| 24 | `node-edge-click-editor-pc-light` | `/app` 関係マップ・`1280×800`・ライト | 合成デモの関係線（エッジ）をクリック → `edge-editor`（`U-03`）窓検証・撮影 → 閉じる | エッジ種別・方向・ラベル編集窓が確実に起動し `M-08` 合格 |
| 25 | `node-modeless-placement-menu-pc-light` | `/app` 関係マップ・`1280×800`・ライト | モーダレス窓を開き、ヘッダー「ウィンドウ配置」メニュー展開・`M-08` 検証・撮影 → `画面固定` / `右ドック` / `最大化` 切替動作検証 → 閉じる | 窓枠 `overflow-hidden` に切り取られず配置 5 選択肢が最前面展開し切替動作正常 |
| 26 | `node-bottom-drawers-all-three-pc-light` | `/app` 関係マップ・`1280×800`・ライト | 「ツール」メニューから下ドロワー 3 種（ノード一覧／立証構造自動監査／チェックリスト・法令・AI）を順次展開・`M-08` 検証（3 種目撮影）→ 閉鎖 | 全 3 種の下ドロワーがシートタブバー上部に見切れなく収容され `Esc`/閉じるで閉鎖 |
| 27 | `modal-create-workspace-pc-light` | `/app`・`1280×800`・ライト | ヘッダー/サイドバーから「新規ワークスペースを作成」（`U-01`）起動 → 検証・撮影 → `Esc` 閉鎖 | タイトル・21 紛争類型・概要モーダルが最前面（`z=50`）中央収容 |
| 28 | `modal-workspace-deep-copy-pc-light` | `/app`・`1280×800`・ライト | ワークスペースメニューから「このワークスペースをコピー（複製）」起動 → 検証・撮影 → `Esc` 閉鎖 | 複製先タイトル・容量案内モーダルが `M-08` 合格・閉鎖正常 |
| 29 | `modal-privacy-cover-pc-dark` | `/app`・`1280×800`・ダーク | ロックメニューから「一時プライバシーカバー」起動 → 検証・撮影 → 解除復帰 | 作業内容を完全遮蔽し「作業に戻る」で即復帰可能 |
| 30 | `modal-trash-permanent-delete-pc-light` | `/app` ゴミ箱・`1280×800`・ライト | 合成項目を論理削除しゴミ箱から「完全削除」モーダル起動 → 検証・撮影 → キャンセル閉鎖 | 視覚プレビュー・パスフレーズ確認モーダルが `M-08` 合格 |
| 31 | `modal-mobile-quick-register-drawer-light` | `/app`・`375×812`・ライト | モバイル下部タブ「＋記録」押下 → `mobile-quick-drawer` 展開・`M-08` 検証・撮影 → `Esc`/閉じる | モバイル下部バー・上部ヘッダー（`z=40`）より前面（`z=45`）に全項目非遮蔽で展開 |
| 32 | `modal-message-dock-and-face-to-face-pc-light` | `/app` 出力・共有・`1280×800`・ライト | `UiGlobalMessageDock` 展開・折りたたみ検証後、出力画面「対面提示モード」全画面表示を展開・`M-08` 検証・撮影 → 終了閉鎖 | 通知ドック・対面提示オーバーレイとも見切れ・遮蔽ゼロで開閉 |
