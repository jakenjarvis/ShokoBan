# CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui: Phase 0C UX/UI 設計仕様 ＆ 全 41 コンポーネント影響全数インベントリ

> **位置づけ**: 本書は承認済み機能差分仕様 [`CHANGE-v2.4-ui-remediation-and-pure-components.md`](./CHANGE-v2.4-ui-remediation-and-pure-components.md)（`REQ-175〜REQ-180`）に基づく **Phase 0C（UX/UI 設計仕様正本）** である。
> **ステータス**: `Merged（L0 凍結・2026-12-29 Phase 10 最終検収 Pass → Phase 11 docs/UX_UI_SPEC.md v2.1 統合完了）`
> **基準正本（読取専用・Phase 11 で統合）**: [`docs/UX_UI_SPEC.md`](../UX_UI_SPEC.md)（`v2.0`）・[`docs/SPECIFICATION.md`](../SPECIFICATION.md)（`v2.3`）
> **作成日**: `2026-12-28`

---

## 1. UX ジャーニー ＆ 情報優先順位（6 主要フロー）

### 1.1 情報優先順位の不変ルール（全対象画面共通）
- **第 1 視覚要素（主役）**: 人間が識別・記憶する **短い日本語タイトル・名称**（ライブ仮名 ON 時は必ず仮名マスク適用。空時は `'無題の記録'`）。
- **第 2 視覚要素（文脈補助）**: 種別ラベル（例：`出来事` / `前提・背景` / `原本証跡`）・統一時期表現（例：`2025年4月頃` / `契約締結 と 解約通知 の間`）・状態（認否／期限残日数等）。
- **第 3 視覚要素（控えめ AI 照合用補助子）**: 統一 ID（`EVT-` / `CTX-` 等）は **`U-15`（`HumanFirstEntityTitle`）** 経由で極小・低コントラスト・タイトル後置（`text-[10px] font-mono text-ink-faint` 相当）とし、先頭連結・太字・ブランド色強調を全面禁止する。
- **操作領域・視覚文法**: ゼロピル規律（`rounded-full` 乱立禁止）、全操作ボタン `min-h-[44px]`（タッチ 44×44px 基準）、ライト／ダーク 5 秒フェード完全追従、3 段階フォントサイズ（14 / 16 / 19px）崩れゼロ。

### 1.2 6 つの主要 UX ジャーニー（入口 → 操作 → フィードバック → 結果反映 → 回復導線）

| ジャーニー ID | 対象要件 | エンドツーエンド UX フロー | エラー／空／仮名時の回復導線 |
| :--- | :---: | :--- | :--- |
| **UXJ-01** | `REQ-175` / `REQ-177` | **サイドバー時系列からの選択・未配置編集・期限管理**: サイドバー「時系列・人物・組織」を開く → 重複レガシー一覧がないクリーンな `U-07` 時系列を確認 → カードをクリックすると即座に選択ハイライト → 未配置トレイの全 9 種別いずれの「編集」ボタンを押しても対象プリフィル済の `U-02` 完全編集窓が開く → 相対時期／暦日を保存すると即座にトレイから本線へ移動。別枠の「法的期限（`DDL-`）」管理パネルから期限登録・完了・ゴミ箱操作も完結。 | 未配置かつマップ未配置の項目をクリックした場合もサイレント無反応にせず、自動的に `U-02` 完全編集窓を開くフォールバック導線を実行。仮名 ON 時はカード・トレイ・アンカー・窓タイトルすべて仮名マスク。 |
| **UXJ-02** | `REQ-176` | **関係マップ ドッキング ⇄ フロート 統一フィルタ操作**: 関係マップ上部ドッキングバーで検索入力、または「ノード種別（N/11）」「関係線（M/12）」ボタン（44px 押しやすいサイズ）を 1 クリック → 展開パネルで全 11 種別（`CTX-` / `DOC-` / `MSG-` 含む）および全 12 エッジを個別切替／全選択／全解除 → キャンバスが即時フィルタ反映 → フロート化／再ドッキングを切り替えても選択中フィルタ状態が 100% 保持される。 | フィルタ結果 0 件時は「現在のフィルタ条件に一致するノードがありません」と「フィルタをすべて解除」1 クリック回復ボタンを提示。 |
| **UXJ-03** | `REQ-178` | **クイック登録フォームからの統一時期指定（CRUD 対称性）**: 関係マップ「＋追加」またはモバイル下部シートから出来事・前提/背景・期限・主張・原本証跡・作成文書・合意/契約・金銭取引のクイック登録窓を開く → 共通部品 **`U-16`（`UnifiedTemporalExpressionPicker`）** で「暦日（秒/分/日/年月/年）」「A と B の間（日時×全 9 種記録混在可）」「A より後」「B より前」「A と同時期」「時期未指定」を指定して保存 → 保存直後に時系列 `U-07` 本線（または存在可能範囲バー）と関係マップ時系列エッジへ自動同期反映 → 後から `U-02` 完全編集窓を開くとまったく同じ `U-16` UI で初期値が復元され変更・解除できる。 | 循環参照・逆転（下限＞上限）・必須端点未選択時は保存前に `U-16` 内インライン日本語エラーで明確通知（入力値は保持、`window.alert` 不使用）。アンカー選択肢はすべてタイトル最優先＋仮名マスク表示。 |
| **UXJ-04** | `REQ-175` / `REQ-179` | **全画面 タイトル最優先・ID 控えめ認知 ＆ 全 11 種別バックリンク追跡**: `Cmd+K` 横断検索、関係マップのノード一覧ドロワー・モーダレス窓タイトル、逆引きパネル（`CTX-` 含む全 11 種別）、および各専用画面（証跡・文書・金銭・出力・横断ハブ・設定・ゲスト閲覧）で、人間は短いタイトルで目的の項目を一瞬で見分ける → 逆引きパネルの 44px ジャンプボタンで `CTX-` を含む参照元へ 1 タップ遷移。 | ID 文字列を直接 `Cmd+K` へ入力した場合も検索ヒットは 100% 維持。ハッシュ監査・法廷甲/乙号証・AI ツール連携の機械/法務 ID 用途は完全維持。 |
| **UXJ-05** | `REQ-180` | **争点・認否マトリクス片側 0 件時の回復導線**: 関係マップ「争点・認否」視点（`U-09`）で当方または相手方の主張が 0 件のとき、「対立関係を追加」ボタンは理由明示付きで事前ガード（無効）しつつ、すぐ隣に不足側の「当方の主張を起票」／「相手方の主張を起票」ボタン（44px）を直接配置 → 1 クリックで `claim-editor` が起動し、作成完了後に対立関係追加が自動解禁される。 | 双方 0 件時は両側の起票ボタンを案内し、空状態から迷わず作成へ進める。 |
| **UXJ-06** | `REQ-180` | **解錠後組み込み LP のダークモード完全同期**: 解錠後に左サイドバー「証拠番の概要（`overview`）」を開いた状態でヘッダー設定からライト⇄ダーク切替を行うと、組み込み `<LandingPage>` も 5 秒フェード遷移で即座に同期し、LP 側からもテーマ整合が保たれる。 | `prefers-reduced-motion` 環境では即時切替（`REQ-114` 準拠）。 |

---

## 2. 全画面 UI 影響全数インベントリ（全 41 コンポーネント ＋ `src/App.tsx`：代表抜粋禁止・全 42 件）

> **監査規則**: [`docs/UX_UI_SPEC.md §7.1`](../UX_UI_SPEC.md) の全 41 コンポーネントおよびルートシェルホスト `src/App.tsx` の **全 42 件すべて** について「対象／対象外＋具体的理由・変更内容・利用 `U-xx`」を 1 件残らず明記する。`Phase 4C` 検収チェックリストおよび `Phase 10` 最終検収では本表の全行を 1 対 1 で照合する。

| # | ファイルパス | 判定 | 関連 REQ / GAP | 具体的変更内容（対象時）または除外理由（対象外時） | 利用／抽出する `U-xx` |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 0 | `src/App.tsx` | **対象** | `REQ-180` (`GAP-10`, `GAP-11`) | 解錠後組み込み `<LandingPage>` へ `darkMode` / `onToggleDarkMode` を正規結線。`AppShell` の未使用 Props 渡しを除去。 | —（コンテナ） |
| 1 | `src/components/AppShell.tsx` | **対象** | `REQ-179`, `REQ-180` (`GAP-11`, `GAP-12`, `GAP-13`) | ① `Cmd+K` 横断検索結果行を `U-15` へ置換しタイトル最優先・控えめ ID 化（ID 直接検索ヒット維持）。② 旧コピー「全 10 種」を「全 11 種」へ更新。③ 未使用 Props（`_onOpenHelp` / `_onSendToAiConsultant` / `_onOpenAiConsultant`）を削除整理。 | `U-01`, `U-11`, **`U-15`（新規適用）** |
| 2 | `src/components/NodeGraphView.tsx` | **対象** | `REQ-175`, `REQ-176`, `REQ-179`, `REQ-180` (`GAP-02`, `GAP-08`, `GAP-12`, `GAP-14`) | ① ドッキング時 8 種別ハードコード `FILTER_NODE_KIND_OPTIONS` を全廃し、`U-06`（`layoutMode="docked" \| "floating"`）へ完全一本化（全 11 ノード・全 12 エッジ対応）。② ドッキングコマンドバーの `h-7`/`h-8` 極小ボタンを 44px 基準＆統一文法へ是正。③ ノード一覧ドロワー・モーダレス窓タイトル（`L1067/1123/1192/1264/1856/2787`）を `U-15` / タイトル最優先へ統一。④ `U-07` 必須 Props 契約および `U-09` 片側 0 件時「主張を起票」コールバックを結線。 | `U-04`, `U-05`, **`U-06`（拡張適用）**, **`U-07`（必須 Props 結線）**, `U-08`, **`U-09`（拡張結線）**, `U-14`, **`U-15`（新規適用）** |
| 3 | `src/components/EvidenceWorkspaceView.tsx` | **対象** | `REQ-179` (`GAP-12`, `GAP-13`) | ① 原本証跡・文書・チャット一覧および詳細見出しの太字/青字 ID 強調（9 箇所）を `U-15` へ置換（原本 SHA ハッシュ監査・サブアンカー引用表記の例外境界は維持）。② 旧コピー「全 10 種」を「全 11 種」へ修正。 | **`U-15`（新規適用）** |
| 4 | `src/components/TimelinePersonOrgView.tsx` | **対象** | `REQ-175`, `REQ-177`, `REQ-179` (`GAP-01`, `GAP-04`, `GAP-06`, `GAP-12`, `GAP-13`) | ① 未配置トレイ「編集」ボタンへ正規 `payload: { editingEntityKind, editingEntityRefId }` を必須結線（`GAP-01` 根治）。② `<TimelinePerspectiveView>` へ必須化された `selectedNodeId` / `onSelectItem` を結線し、`onOpenActivityItem` 未マップ時は編集窓起動フォールバック（`GAP-04` 根治）。③ 時系列タブ下部の重複レガシー統合タイムライン一覧を撤廃し `U-07` 単一正本化（法的期限専用管理・人物ドシエ＆口座メモ・組織図 4 形式出力は完全維持、`GAP-06`）。④ 太字/青字 ID 強調（9 箇所＋窓タイトル）を `U-15` ＆ タイトル優先へ統一、旧コピー「6 粒度」を一掃（`GAP-12`, `GAP-13`）。 | **`U-07`（必須 Props 結線）**, `U-08`, **`U-15`（新規適用）** |
| 5 | `src/components/PaymentsLedgerView.tsx` | **対象** | `REQ-179` (`GAP-12`) | 入出金（`TX-`）・契約（`AGR-`）・充当一覧に残存する太字/青字 ID 先行強調（6 箇所）を `U-15` へ置換しタイトル最優先・控えめ ID 化。 | **`U-15`（新規適用）** |
| 6 | `src/components/AiAndLawView.tsx` | **対象** | `REQ-179` (`GAP-13`) | 旧コピー「7 大気づき」（`L1528`, `L1542` 等）を「BYO-AI 9 種分析モード」へ統一し、関連表示の ID 強調残存があれば `U-15` 化。 | `U-10`, **`U-15`（必要箇所適用）** |
| 7 | `src/components/OutputAndShareView.tsx` | **対象** | `REQ-179` (`GAP-12`) | 画面上の一覧・選択 UI に残存する太字/青字 ID 強調（5 箇所）を `U-15` へ置換（※法廷提出用の甲/乙号証番号および書面出力本文の法務例外境界は完全維持）。 | **`U-15`（新規適用）** |
| 8 | `src/components/CrossScopeManagementHub.tsx` | **対象** | `REQ-179` (`GAP-12`) | 5 領域 2 ペイン一覧に残存する太字/青字 ID 先行強調（4 箇所）を `U-15` へ置換しタイトル／名称最優先へ統一。 | **`U-15`（新規適用）** |
| 9 | `src/components/LibrarySettingsGuideView.tsx` | **対象** | `REQ-179` (`GAP-12`, `GAP-13`) | ① ゴミ箱一覧等の人間向け見出しに残存する太字/青字 ID 強調（5 箇所）を `U-15` へ置換（原本 SHA ハッシュ監査・完全消去プレビューの監査識別例外は維持）。② 旧コピー「全 10 種」を「全 11 種」へ修正。 | `U-10`, **`U-15`（新規適用）** |
| 10 | `src/components/AiConsultantPanel.tsx` | **対象外** | — | 除外理由：今回の `GAP-01〜14` に該当なし。AI ツール引数・提案検証における機械 ID 用途は `REQ-174` 例外境界として維持し、旧コピー残存のみ `Phase 6` 全数 `grep` で 0 件確認する。 | `U-12`, `U-13` |
| 11 | `src/components/AiConsultantLogViewer.tsx` | **対象外** | — | 除外理由：チャットログ閲覧専用であり `GAP-01〜14` 該当なし（`Phase 6` 全数 `grep` で旧コピー・強調 ID 残存 0 件確認）。 | — |
| 12 | `src/components/LandingPage.tsx` | **対象** | `REQ-180` (`GAP-10`) | `App.tsx` から渡される `darkMode` / `onToggleDarkMode` が組み込みガイドモード（`embedded-guide-document`）でも確実に反映されることを確認・必要時テーマクラス整合。 | — |
| 13 | `src/components/VaultGateScreen.tsx` | **対象外** | — | 除外理由：未解錠ゲート画面であり `GAP-01〜14` の不具合・ID 表示・時期入力・旧コピーの対象外（`Phase 6` `grep` 確認のみ）。 | `U-01` |
| 14 | `src/components/ShareGuestViewer.tsx` | **対象** | `REQ-179` (`GAP-12`) | ゲスト閲覧画面に残存する太字/青字 ID 先行強調（2 箇所）を `U-15` へ置換しタイトル最優先・控えめ ID 化。 | **`U-15`（新規適用）** |
| 15 | `src/components/BuiltInUserGuide.tsx` | **対象** | `REQ-179` (`GAP-13`) | 旧コピー「全 10 種」（`L118`）を「全 11 種」へ、「7 大気づき」（`L437`）を「9 種分析モード」へ修正。 | — |
| 16 | `src/components/HelpPage.tsx` | **対象** | `REQ-179` (`GAP-13`) | `Phase 6` 全数 `grep` で旧コピー（「全 10 種」「6 粒度」「7 大気づき」）残存有無を確認し、該当あれば最新正本表記へ統一。 | — |
| 17 | `src/components/TrashPermanentDeleteModal.tsx` | **対象外** | — | 除外理由：ゴミ箱完全消去時の現物目視確認プレビューは `REQ-174` §5.8 により監査用 ID 明示が正当例外として維持必須であるため対象外。 | — |
| 18 | `src/components/WorkspaceDeepCopyModal.tsx` | **対象外** | — | 除外理由：事案複製専用モーダルであり `GAP-01〜14` 該当なし。 | — |
| 19 | `src/components/BacklinkInspectorPanel.tsx` | **対象** | `REQ-175`, `REQ-179`, `REQ-180` (`GAP-03`, `GAP-09`, `GAP-12`) | ① `activeCase.contexts`（`CTX-`）をバックリンク収集対象へ完全追加（`GAP-03`）。② 各参照行の太字青字 `entry.sourceId` 先行表示を `U-15` へ置換（`GAP-12`）。③ ジャンプボタンを `min-h-[44px] min-w-[44px]` へ是正（`GAP-09`）。 | **`U-15`（新規適用）** |
| 20 | `src/components/PwaInstallControl.tsx` | **対象外** | — | 除外理由：PWA 導入ガイド専用であり `GAP-01〜14` 該当なし。 | — |
| 21 | `src/components/WorkspaceSkeleton.tsx` | **対象外** | — | 除外理由：読込中スケルトン表示のみであり `GAP-01〜14` 該当なし。 | — |
| 22 | `src/components/modeless/ModelessWindowForms.tsx` | **対象** | `REQ-178`, `REQ-179` (`GAP-07`, `GAP-12`) | ① 全時系列対象クイック登録フォーム（`EventQuickRecordForm` / `ContextQuickRecordForm` / `DeadlineQuickRecordForm` / `EvidenceQuickIngestForm` / `AgreementQuickRegisterForm` / `TransactionQuickRecordForm` / `DocQuickCreateForm` / `ClaimEditorForm`）へ共通純粋部品 **`U-16`（`UnifiedTemporalExpressionPicker`）** を統合組み込みし、保存時に `temporalExpression` 永続化＋時系列エッジ同期を実行（`GAP-07`）。② フォーム見出し・ボタンラベル・コンパクト窓（`node-detail` / `node-connections` / `existing-entity-place`）の前面 ID 表記を `U-15` ＆ 人間向けタイトル優先表現へ統一（`GAP-12`）。 | `U-02`, `U-03`, **`U-15`（新規適用）**, **`U-16`（新規適用）** |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | **対象** | `REQ-175` (`GAP-05`) | 旧タブ遷移 `onNavigateTab('settings', 'ai-pseudo')`（`L489`）を現行 22 ビュー ID（`cross-pseudonyms`）へ是正。 | — |
| 24 | `src/components/modeless/ModelessWindowFrame.tsx` | **対象外** | — | 除外理由：`U-11` への薄いラッパーであり `GAP-01〜14` 該当なし（窓タイトル文言は起動元側でタイトル優先化）。 | `U-11` |
| 25 | `src/components/modeless/ModelessWindowHost.tsx` | **対象外** | — | 除外理由：ポータル描画ホストであり `GAP-01〜14` 該当なし。 | `U-11` |
| 26 | `src/components/pure/CreateWorkspaceModal.tsx` (`U-01`) | **対象外** | — | 除外理由：新規事案作成モーダルであり、全 21 類型カタログ対応済・`GAP-01〜14` 該当なし。 | `U-01` |
| 27 | `src/components/pure/EntityFullEditorForm.tsx` (`U-02`) | **対象** | `REQ-178`, `REQ-179` (`GAP-07`, `GAP-12`) | 内部に直書きされていた統一 `TemporalExpression` 入力セクションを新設純粋部品 **`U-16`** へ置換委譲し、`U-02` と全クイック登録フォームの入力体験・検証ロジックを単一正本化。ヘッダー部の控えめ ID 表示を `U-15` へ統一。 | `U-02`, **`U-15`**, **`U-16`** |
| 28 | `src/components/pure/GraphEdgeEditorForm.tsx` (`U-03`) | **対象外** | — | 除外理由：v2.3 でタイトル最優先・全 12 エッジ対応済であり `GAP-01〜14` 該当なし（`Phase 6` `grep` で ID 強調残存 0 件確認のみ）。 | `U-03` |
| 29 | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04`) | **対象** | `REQ-179` (`GAP-12`) | カード見出しのタイトル最優先・控えめ ID 表示を `U-15` へ統一（v2.3 準拠表示の部品一元化・退行防止）。 | `U-04`, **`U-15`** |
| 30 | `src/components/pure/MultiEdgeSvgLayer.tsx` (`U-05`) | **対象外** | — | 除外理由：SVG 関係線描画専用であり `GAP-01〜14` 該当なし。 | `U-05` |
| 31 | `src/components/pure/CanvasDualFilterBar.tsx` (`U-06`) | **対象** | `REQ-176` (`GAP-02`, `GAP-08`) | `layoutMode: 'docked' \| 'floating'`（必須 Props）を導入し、ドッキング時の省スペースバー（検索＋選択件数付き『ノード全 11 種』『関係線全 12 種』展開パネル＋人物ノード表示トグル＋一括解除）とフロート時を単一正本化。全ボタン `min-h-[44px]` ＆ ゼロピル規律準拠。 | **`U-06`（拡張）** |
| 32 | `src/components/pure/TimelinePerspectiveView.tsx` (`U-07`) | **対象** | `REQ-175`, `REQ-179` (`GAP-01`, `GAP-04`, `GAP-12`) | ① `selectedNodeId` / `onSelectItem` / `onEditItem` 等の主要 Props を **必須（non-optional）** へ厳格化し親コンテナ渡し忘れを型レベル封殺。② カード／未配置トレイのタイトル・控えめ ID 表示を `U-15` へ統一。 | **`U-07`（必須 Props 化）**, **`U-15`**, `U-14` |
| 33 | `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08`) | **対象外** | — | 除外理由：v2.3 でタイトル最優先・4 モード出力対応済であり `GAP-01〜14` 該当なし（`Phase 6` `grep` 確認のみ）。 | `U-08`, `U-14` |
| 34 | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` (`U-09`) | **対象** | `REQ-180` (`GAP-14`) | 片側主張 0 件時に「対立関係を追加」を理由付きで事前ガードしつつ、不足側の主張起票ボタン（44px）を隣接表示し必須コールバック `onCreateClaimForSide` で `claim-editor` を直接起動可能にする。 | **`U-09`（拡張）**, **`U-15`（必要箇所）** |
| 35 | `src/components/pure/EgovCachedLawsPanel.tsx` (`U-10`) | **対象外** | — | 除外理由：e-Gov キャッシュ管理パネルであり `GAP-01〜14` 該当なし。 | `U-10` |
| 36 | `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11`) | **対象外** | — | 除外理由：4 配置切替窓フレーム本体は正常稼働中・`GAP-01〜14` 該当なし。 | `U-11` |
| 37 | `src/components/pure/AiProposalBatchQueueView.tsx` (`U-12`) | **対象外** | — | 除外理由：AI 提案承認キュー本体は正常稼働中・`GAP-01〜14` 該当なし。 | `U-12` |
| 38 | `src/components/pure/AiComposerSettingsBar.tsx` (`U-13`) | **対象外** | — | 除外理由：AI コンポーザー設定バーは正常稼働中・`GAP-01〜14` 該当なし。 | `U-13` |
| 39 | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14`) | **対象外** | — | 除外理由：共通キャンバス操作基盤は正常稼働中・`GAP-01〜14` 該当なし。 | `U-14` |
| 40 | `src/components/ui/SafeMarkdownContent.tsx` | **対象外** | — | 除外理由：安全な Markdown レンダラ基盤であり `GAP-01〜14` 該当なし。 | — |
| 41 | `src/components/ui/MaskedSecretInput.tsx` | **対象外** | — | 除外理由：秘密情報伏字入力欄であり `GAP-01〜14` 該当なし。 | — |
| **新1** | `src/components/pure/HumanFirstEntityTitle.tsx`（**`U-15` 新設**） | **対象（新規）** | `REQ-179` (`GAP-12`, `GAP-15`) | 短いタイトル最優先・種別ラベル・極小低コントラスト後置 ID（`text-[10px] font-mono text-ink-faint`）を一元描画する純粋 UI 部品。全 10+ 画面で共通利用。 | **`U-15`（新規抽出）** |
| **新2** | `src/components/pure/UnifiedTemporalExpressionPicker.tsx`（**`U-16` 新設**） | **対象（新規）** | `REQ-178` (`GAP-07`, `GAP-15`) | 統一 `TemporalExpression`（全 10 種・日時×全 9 種レコード混在端点・タイトル優先アンカー選択・循環/逆転ガード）を一元提供する純粋 UI 部品。`U-02`＋全 8 クイック登録フォームで共通利用。 | **`U-16`（新規抽出）** |

---

## 3. 導線対称性マトリクス（全 7 入口区分）

| 入口区分 | 主な該当ファイル | 本 CHANGE で担保する完全対称性 |
| :--- | :--- | :--- |
| **1. 関係マップ（ノード／エッジ／フィルタ／一覧）** | `NodeGraphView.tsx`, `U-04`, `U-06`, `U-09`, `U-15` | ドッキング時・フロート時ともに同一 `U-06` で全 11 ノード＆全 12 エッジをフィルタ可。ノードカード・一覧ドロワー・窓タイトルすべて `U-15` / タイトル最優先。`U-09` 片側 0 件時は直接主張起票可能。 |
| **2. 時系列ビュー（マップ内 ＆ サイドバー単体）** | `NodeGraphView.tsx`（`U-07`）, `TimelinePersonOrgView.tsx`（`U-07`） | **`U-07` 必須 Props 化により両親コンテナから 100% 同一の選択・編集・詳細・マップ遷移契約を結線**。サイドバー版の重複レガシー一覧を廃止し、未配置トレイ「編集」ボタンも全 9 種別で確実に `U-02` を開く。 |
| **3. 人物・組織ビュー（マップ内 ＆ サイドバー単体）** | `NodeGraphView.tsx`（`U-08`）, `TimelinePersonOrgView.tsx`（`U-08`） | `U-08` 単一正本・4 形式出力・人物ドシエ/口座メモを維持し、人物・活動一覧の ID 強調を `U-15` へ統一。 |
| **4. 完全編集窓 ＆ エッジ編集窓** | `ModelessWindowForms.tsx`, `U-02`, `U-03`, `U-15`, `U-16` | `U-02` は時期入力を `U-16` へ統一委譲し、全 11 種別編集と `U-15` 控えめ ID ヘッダーを提供。 |
| **5. クイック登録フォーム（モーダレス／モバイル）** | `ModelessWindowForms.tsx`, `AppShell.tsx`, `U-16` | 時系列対象全 8 クイック登録フォーム（出来事・前提/背景・期限・主張・原本証跡・作成文書・合意/契約・金銭取引）が `U-02` とまったく同じ **`U-16`** を搭載し、作成時⇄編集時の 100% CRUD 対称性を実現。 |
| **6. 専用ドメイン画面・横断検索・バックリンク・ガイド** | `AppShell.tsx`, `BacklinkInspectorPanel.tsx`, `EvidenceWorkspaceView.tsx`, `PaymentsLedgerView.tsx`, `AiAndLawView.tsx`, `OutputAndShareView.tsx`, `CrossScopeManagementHub.tsx`, `LibrarySettingsGuideView.tsx`, `ShareGuestViewer.tsx`, `BuiltInUserGuide.tsx`, `HelpPage.tsx`, `LandingPage.tsx` | ① `BacklinkInspectorPanel` が `CTX-` 含む全 11 種別＋44px タッチ＋`U-15` 対応。② 全画面で `U-15` タイトル最優先＋旧コピー（「全 10 種」「6 粒度」「7 大気づき」）0 件。③ 解錠後 `<LandingPage>` がテーマ完全同期。 |
| **7. AI 相談パネル ＆ 提案キュー ＆ 履歴** | `AiConsultantPanel.tsx`, `U-12`, `U-13`, `AiConsultantLogViewer.tsx` | AI ツールの機械 ID 精度（`REQ-174` 例外境界）を完全維持しつつ、旧タブ遷移（`GAP-05`）の破綻なし。 |

---

## 4. 標準 UI 状態マトリクス（全 8 状態区分 × 本 CHANGE 対象 UI）

| 状態区分 | `U-15`（タイトル優先・控えめ ID） | `U-16`（統一時期ピッカー） | `U-06`（ドッキング／フロート統合フィルタ） | `U-07` / `U-09` / `Backlink` / 組み込み LP |
| :--- | :--- | :--- | :--- | :--- |
| **通常状態（Normal）** | タイトルを太字/標準色で第 1 表示、種別ラベル＋極小低コントラスト ID を後置（`text-[10px] font-mono text-ink-faint`）。 | 全 10 種のモード切替・暦日入力・日時/記録混在端点選択・即時プレビュー文表示。 | ドッキング時は検索＋「ノード(N/11)」「関係線(M/12)」展開パネル、フロート時は常時展開またはコンパクト切替。 | `U-07` クリック選択ハイライト＆未配置編集成功；`Backlink` は `CTX-` 含め全 11 種表示；`LandingPage` テーマ連動。 |
| **空状態（Empty / Zero）** | タイトル空時は `'無題の記録'` を安全表示（ID をタイトル代わりにして目立たせない）。 | アンカー候補 0 件時は「参照できる記録がまだありません（暦日での範囲指定は利用可能）」と明示案内し暦日境界は利用可。 | フィルタ結果 0 件時は「条件に一致する項目なし」＋「すべて解除」ボタン。 | `U-09` 片側 0 件時は「対立関係を追加」無効理由＋不足側の「主張を起票」直接ボタン隣接表示。`Backlink` 0 件時は中立空案内。 |
| **大量データ状態（Large / Overflow）** | 長文タイトルは `truncate` または `line-clamp-2` で崩れず折返し、極小 ID が折返しで潰れない。 | アンカー候補 100 件以上でも検索絞り込みまたは種別見出し付きスクロール選択で操作破綻しない。 | 展開パネルは最大高さ＋内部スクロールで画面外はみ出しゼロ。 | `U-07` 大量カード・`Backlink` 多件参照でもレイアウト崩れ・スクロール遮断なし。 |
| **エラー・バリデーション状態（Error）** | 不正文字・空 ID でも例外を投げず安全フォールバック描画。 | `between` の下限/上限未指定、自己参照、暦日逆転（下限＞上限）、不正暦日はインライン赤枠エラー表示し保存前ガード（入力値保持）。 | 無効な検索文字でも安全に空一致扱い（正規表現例外なし）。 | `U-07` 編集対象不在という異常入力時は無反応にせず安全エラー通知（通常導線では型契約で発生不可）。 |
| **実行前無効・ローディング（Disabled / Loading）** | `disabled` 親要素内でもコントラスト維持。 | `disabled={submitting}` 時は全入力・種別切替をロックし二重送信防止。 | 全選択済時は「すべて選択」を控えめ表示、フィルタ未適用時は「リセット」無効化。 | `U-09` 片側 0 件時の事前無効＋隣接起票導線。 |
| **ライブ仮名モード（Pseudonym ON）** | 呼び出し元から仮名マスク済タイトルを受領して表示（生実名露出ゼロ）。 | アンカー選択肢ラベル・プレビュー文ともに仮名マスク済タイトルを表示（実名漏洩ゼロ）。 | 検索・表示ともに仮名マスク済データ基準で動作し、実名漏洩ゼロ。 | `Backlink`（`CTX-` 含む）・`Cmd+K`・全クイック登録の自動接続バナーまで仮名マスク徹底。 |
| **ライト／ダーク ＆ フォントサイズ（14/16/19px）** | テーマトークン色のみ使用（Hex/`rgba` 直書きゼロ）。19px でも行重なりゼロ。 | テーマトークン色のみ使用。19px 拡大時は 1 カラム折返し（`@container` 連動）で押し潰れゼロ。 | 展開パネル背景・境界・選択色がライト／ダーク両対応。19px でも折返し崩れなし。 | 解錠後 `<LandingPage>` がシェルの `darkMode` と 5 秒フェード完全同期。 |
| **モバイル狭幅（375px〜）＆ キーボード操作** | 横はみ出しゼロ（`min-w-0` 適用）。 | 全ボタン・入力欄が 44px タッチ基準、Tab / Enter / Esc で完結操作可。 | 全ボタン `min-h-[44px]`、Esc キーおよび外側クリックで展開パネルを安全クローズ、固定 UI 15% 以内維持。 | `Backlink` ジャンプボタン `min-h-[44px] min-w-[44px]`、`U-09` 隣接起票ボタン `min-h-[44px]`。 |

---

## 5. 純粋 UI 部品（`U-xx`）抽出・拡張候補リスト（`Phase 1` 冒頭 3 区分仕分け入力）

### 5.1 新規抽出候補（`Phase 1` で `docs/interfaces/Uxx-*.md` ＆ `*.contract.ts` 新設）

| 候補 ID | 部品名 ＆ 配置先 | 抽出根拠（`UX_UI_SPEC.md §7.4` 基準） | 予定される必須 Props（原則 non-optional） |
| :---: | :--- | :--- | :--- |
| **`U-15`** | **`HumanFirstEntityTitle`**<br>`src/components/pure/HumanFirstEntityTitle.tsx` | **10 ファイル以上**（`AppShell` / `NodeGraphView` / `TimelinePersonOrgView` / `EvidenceWorkspaceView` / `PaymentsLedgerView` / `OutputAndShareView` / `CrossScopeManagementHub` / `LibrarySettingsGuideView` / `ShareGuestViewer` / `BacklinkInspectorPanel` / `ModelessWindowForms` / `U-02` / `U-04` / `U-07`）に重複出現する「タイトル最優先・種別・極小控えめ ID」描画を単一正本化し、将来の太字 ID 再侵入を構造封殺する。 | `title: string`, `entityId: string`, `kindLabel: string \| undefined`, `displayMode: 'inline' \| 'stacked' \| 'compact'`, `showSubtleId: boolean` |
| **`U-16`** | **`UnifiedTemporalExpressionPicker`**<br>`src/components/pure/UnifiedTemporalExpressionPicker.tsx` | `U-02` 完全編集フォームと **8 種のクイック登録フォーム**（合計 9 箇所）で共通出現し、全 10 種モード切替・日時/記録混在端点・アンカー検索・循環/逆転バリデーションという独立した UI 状態と検証ロジックを持つため、抽出による品質・テスト精度向上効果が極めて高い。 | `value: TemporalExpression`, `onChange: (next: TemporalExpression) => void`, `anchorOptions: readonly TemporalAnchorOption[]`, `selfRefId: string \| undefined`, `disabled: boolean`, `validationError: string \| null`, `compact: boolean` |

### 5.2 既存 `U-xx` 拡張・必須 Props 厳格化候補（`Phase 1` で既存 IF 改定）

| 部品 ID | ファイルパス | 拡張・厳格化内容 |
| :---: | :--- | :--- |
| **`U-06`** | `src/components/pure/CanvasDualFilterBar.tsx` | `layoutMode: 'docked' \| 'floating'`（必須）を追加し、ドッキング時コンパクト展開 UI（全 11 ノード・全 12 エッジ・44px 基準）を内包して `NodeGraphView` の 8 種別ハードコード実装を全廃する。 |
| **`U-07`** | `src/components/pure/TimelinePerspectiveView.tsx` | `selectedNodeId: string \| null`、`onSelectItem: (refId: string, nodeId: string \| null) => void`、`onEditItem: (refId: string, kind: TimelineEntityKind) => void` 等を **必須（non-optional）** へ厳格化し、`NodeGraphView` と `TimelinePersonOrgView` 間の結線漏れを型レベルで再発不能にする。 |
| **`U-02`** | `src/components/pure/EntityFullEditorForm.tsx` | 内部時期入力 UI を `U-16` へ委譲統合し、ヘッダー表示を `U-15` へ統一する。 |
| **`U-09`** | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` | 片側 0 件時の直接主張起票ボタン用必須 Props `onCreateClaimForSide: (side: ClaimSide) => void` を追加する。 |

### 5.3 コンテナ留置（例外・理由明記）
- **`App.tsx` / `AppShell.tsx` / `NodeGraphView.tsx` / `TimelinePersonOrgView.tsx` / `ModelessWindowForms.tsx` / `ModelessWindowContext.tsx` / `BacklinkInspectorPanel.tsx` / 各専用ビュー**: いずれも `useVault`・`useModelessWindows` との状態接続・画面遷移・レイアウト配置および上記 `U-06/07/09/15/16` の呼び出し結線・旧文言置換のみを担う薄い調停層（`orchestrator`）のためコンテナへ留置する（※巨大 11 画面のさらなる分割自体は Phase 0A 合意済みの通り次期 `CHANGE-v2.5` 以降へ分離）。

---

*（※ 本書の必須承認ゲート⓪-C 承認後、次の独立フェーズ `Phase 1（IF設計）` にて `U-15`・`U-16` の個別 IF 定義書＆型契約新設および `U-02`・`U-06`・`U-07`・`U-09` の IF 改定を実施する。）*
