# CHANGE-v2.4-ui-remediation-and-pure-components: 既存 UI 不具合修復・操作性最適化・共通純粋 UI 部品（`U-xx`）抽出

## 0. メタ情報・ステータス

- **CHANGE ID**: `CHANGE-v2.4-ui-remediation-and-pure-components`
- **対象バージョン**: `v2.4`
- **新規採番予定要件 ID**: `REQ-175` 〜 `REQ-180`（現行最新 `REQ-174` の次番。Phase 11 統合時に `docs/REQUIREMENTS_CHECKLIST.md` へ正式登録）
- **ステータス**: `Merged（L0 凍結・2026-12-29 Phase 10 最終検収 Pass → Phase 11 原本仕様書統合完了）`
- **関連 Phase 0C UX/UI 設計仕様**: [`docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md`](./CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md)
- **作成日 / 更新日**: `2026-12-28` / `2026-12-29`
- **対象原本仕様書（Phase 0A〜10 は完全読取専用・Phase 11 にて統合予定）**:
  - `docs/SPECIFICATION.md`（`§4.14` 末尾へ `v2.4（REQ-175〜180）` 節を追記、`§5` 補記、`§6 仕様改定履歴` へ `v2.4` 行を追加）
  - `docs/UX_UI_SPEC.md`（§7 台帳へ新設 `U-15` / `U-16` を登録、§8 付録の `GAP-01〜GAP-14` 解消・`GAP-15` 進捗を同期）
  - `docs/REQUIREMENTS_CHECKLIST.md`（`REQ-175`〜`REQ-180` の新規登録と監査根拠の反映）
  - ※ `docs/DATA_FORMAT_SPEC.md`: `.shokoban-vault` `1.0.0` のバイナリコンテナ仕様および既存データスキーマの後方互換を 100% 維持するため版上げ・変更なし。
  - ※ `security_spec.md` / `firestore.rules` / `firebase-blueprint.json`: 変更なし（5 大データ不変条件・Dirty Dozen 12 種攻撃防御を 100% 維持）。

---

## 1. Phase 0A: ヒアリング要求・不具合整理（認識合わせ確定）

### 1.1 ユーザー要望の起点
- 既存 UI の全面監査（`docs/UX_UI_SPEC.md v2.0 §8`）で判明した **壊れているボタン・UI レベルダウン・CRUD 非対称・ID 目立ち残存・旧コピー残存・タッチ領域不足** について、新設の 16 独立フェーズワークフロー（`Phase 0A〜11`）に沿って **不具合修正・最適化・純粋 UI 部品化** を進める。

### 1.2 整理済み課題・対象項目一覧（`docs/UX_UI_SPEC.md §8` 準拠）

#### A. P0：押すと壊れる・機能欠落している不具合（5 件・最優先）
1. **`GAP-01`（未配置トレイ「編集」ボタン常時エラー）**: `TimelinePersonOrgView.tsx` から `U-07` 未配置項目の編集ボタンを押すと必須 `payload`（`editingEntityKind` / `editingEntityRefId`）欠落のため必ず「編集対象のエンティティが見つかりません」となる。
2. **`GAP-02`（関係マップ ドッキング時フィルタの 3 種別＋エッジ欠落）**: `NodeGraphView.tsx` のドッキングフィルタバーが 8 種別しか持たず、`context`（`CTX-`）・`document`（`DOC-`）・`message`（`MSG-`）および全 12 種別エッジフィルタへアクセスできない。
3. **`GAP-03`（バックリンクからの `CTX-` 欠落）**: `BacklinkInspectorPanel.tsx` の収集対象に `activeCase.contexts`（前提・背景事情 `CTX-`）が含まれていない。
4. **`GAP-04`（サイドバー版時系列の選択不能 ＆ 無反応クリック）**: `TimelinePersonOrgView.tsx` の `<TimelinePerspectiveView>` に `selectedNodeId` / `onSelectItem` が未結線で選択ハイライトせず、`onOpenActivityItem` も未マップ時に無反応となる。
5. **`GAP-05`（旧タブ ID 遷移バグ）**: `ModelessWindowContext.tsx` に旧識別子 `onNavigateTab('settings', 'ai-pseudo')` が残存している。

#### B. P1：UI レベルダウン・CRUD 非対称・タッチ領域・テーマ断絶（6 件）
6. **`GAP-06`（`TimelinePersonOrgView.tsx` の重複レガシーパネル整理）**: `U-07`（時系列）／`U-08`（組織相関図）の下部に残存する重複した旧タイムライン一覧等を整理し、単一正本へ一本化する（※法的期限の単独管理や組織図 PNG/PDF/Mermaid 出力、人物ドシエ・口座メモ等の固有機能は既存機能非削除制約に基づき 1 つも削減せず保持する）。
7. **`GAP-07`（全クイック登録フォームの統一 `TemporalExpression` 対称対応）**: `ModelessWindowForms.tsx` の `EventQuickRecordForm` / `ContextQuickRecordForm` / `DeadlineQuickRecordForm` 等でも、完全編集フォーム（`U-02`）と同様に「A と B の間」「A より後」「B より前」「A と同時期」等の統一時期表現を作成時に指定できるよう CRUD 対称性を回復する。
8. **`GAP-08`（ドッキング時コマンドバーの極小ボタン＆視覚文法最適化）**: `NodeGraphView.tsx` ドッキングツールバー／フィルタの 28〜32px（`h-7`/`h-8`）極小ボタンおよび箱型トグルを、押しやすいサイズと `UX-03 / UX-04` 準拠の階層へ最適化する。
9. **`GAP-09`（バックリンクジャンプボタン 44px タッチ領域不足）**: `BacklinkInspectorPanel.tsx` の `36px` ボタンを `44×44px` 以上へ是正する。
10. **`GAP-10`（組み込み LP のダークモード断絶）**: `App.tsx` から解錠後 `<LandingPage>` へ `darkMode` / `onToggleDarkMode` を正規結線する。
11. **`GAP-11`（`AppShell.tsx` 未使用 Props の整理）**: `_onOpenHelp` / `_onSendToAiConsultant` / `_onOpenAiConsultant` の死蔵シグナルを整理・正規化する。

#### C. P2：全画面 `REQ-174` 統一・旧コピー一掃・導線改善・純粋 UI 部品化（4 件）
12. **`GAP-12`（全画面「タイトル最優先・ID 控えめ」`UX-01 / REQ-174` 全面統一）**: `AppShell`（`Cmd+K` 検索結果）・`NodeGraphView`（窓タイトル・ドロワー一覧）・`TimelinePersonOrgView`・`EvidenceWorkspaceView`・`PaymentsLedgerView`・`OutputAndShareView`・`CrossScopeManagementHub`・`LibrarySettingsGuideView`・`ShareGuestViewer`・`BacklinkInspectorPanel` の全残存箇所を一掃する。
13. **`GAP-13`（旧仕様コピーの一掃）**: 6 ファイルに残存する「全 10 種」（正：全 11 種）、「6 粒度」（正：統一時期表現）、「7 大気づき」（正：9 種分析モード）を最新正本へ統一する。
14. **`GAP-14`（`ClaimsMatrixPerspectiveView` 片側 0 件時の直接起票導線）**: 「対立関係を追加」が無効な状態でも、不足側の主張起票ボタンへ迷わず遷移できる回復導線を併設する。
15. **`GAP-15`（今回改修に直結する共通純粋 UI 部品 `U-xx` の計画的抽出 ＆ 必須 Props 化）**:
    - 既存 `U-06`（`CanvasDualFilterBar`）のドッキング／フロート両対応統合（`GAP-02` / `GAP-08`）
    - 既存 `U-07`（`TimelinePerspectiveView`）の主要コールバック・選択 Props の必須化（`GAP-01` / `GAP-04` の型レベル再発防止）
    - 新規 **`U-15`** 候補：タイトル最優先・控えめ ID 表示チップ／エンティティ行見出し部品（`GAP-12` 全画面統一の共通基盤）
    - 新規 **`U-16`** 候補：統一 `TemporalExpression` 入力ピッカー部品（`U-02` 完全編集と全クイック登録フォーム `GAP-07` の共通基盤）

### 1.3 Phase 0A ユーザー確定回答（2026-12-28 停止ゲート⓪-A 合意済）
1. **本 CHANGE（`v2.4`）のスコープ**: **推奨案を確定**。`GAP-01〜GAP-14` 全件修復 ＋ 今回に直結する純粋 UI 部品化（`U-06` ドッキング/フロート統合、`U-07` 必須 Props 化、新規 `U-15` タイトル優先・控えめ ID 共通部品、新規 `U-16` 統一時期ピッカー共通部品）を本 `CHANGE-v2.4` で完遂し、巨大 11 画面の全面的な分割リファクタリング（`GAP-15` の残り）は次期 CHANGE（`v2.5` 以降）へ切り分ける。
2. **`TimelinePersonOrgView.tsx` 重複レガシー UI 整理（`GAP-06`）**: **推奨案を確定**。時系列タブ下部の旧タイムライン一覧は `U-07` へ完全一本化して廃止しつつ、法的期限（`DDL-`）の専用管理・人物ドシエ＆口座メモ・組織図 PNG/PDF/SVG/Mermaid 出力などの固有機能は一切削らず正規セクション／ツールバーへ維持する。
3. **関係マップ ドッキング時フィルタバー（`GAP-02` / `GAP-08`）**: **推奨案を確定**。キャンバス上部ドッキング時は「検索入力 ＋ 選択件数付き『ノード全 11 種』『関係線全 12 種』フィルタ展開パネル ＋ 表示切替」の省スペース構成（全ボタン 44px 準拠の押しやすいサイズ）とし、キャンバス領域を圧迫せず全 11 ノード・全 12 エッジへ 1 クリックで到達できるようにする。
4. **品質優先度**: まずは純粋 UI 部品をしっかり作り込み、不具合・無反応ボタン・表示崩れを根絶することを最優先とする。

---

## 2. Phase 0B: CHANGE 機能差分仕様（Before / After）

### 2.1 `REQ-175` P0 重大 UI 不具合 5 件の根治 ＆ `U-07` 必須 Props 型レベル再発防止（`GAP-01` / `GAP-03` / `GAP-04` / `GAP-05`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **サイドバー版時系列の未配置トレイ「編集」ボタン（`GAP-01`）** | `TimelinePersonOrgView` が `openWindow({ kind: 'entity-full-editor', originRefId })` を `payload` なしで呼び出すため、`EntityFullEditorPanel` が対象種別を解決できず常に「編集対象のエンティティが見つかりません」エラーになる。 | 未配置トレイのすべての種別（全 9 種：`EVT` / `CTX` / `CLM` / `DDL` / `AGR` / `TX` / `MSG` / `E` / `DOC`）について、正規の `payload: { editingEntityKind, editingEntityRefId }` を必ず解決して `U-02` 完全編集窓を開く。 |
| **サイドバー版時系列の選択・クリック動作（`GAP-04`）** | `TimelinePersonOrgView` が `<TimelinePerspectiveView>` へ `selectedNodeId` と `onSelectItem` を渡しておらず、カード選択状態が一切反映されない。また `onOpenActivityItem` は未マップ項目または `onJumpToGraph` 不在時に無反応（サイレント no-op）となる。 | ① `U-07`（`TimelinePerspectiveView`）の `selectedNodeId`・`onSelectItem`・編集/詳細/マップ遷移コールバックを **原則必須 Props（non-optional）** とし、親コンテナの渡し忘れをコンパイル時に機械封殺する。<br>② `TimelinePersonOrgView` 側で選択状態を正規保持し、カードクリックで選択ハイライト、マップ未配置項目やジャンプ不可時は無反応にせず対象エンティティの編集窓を開くフォールバックを確実に実行する。 |
| **全 11 種別バックリンク収集の `CTX-` 欠落（`GAP-03`）** | `BacklinkInspectorPanel` が `activeCase.contexts`（前提・背景事情 `CTX-`）を走査しておらず、`CTX-` から他エンティティへの参照リンクが一切表示されない。 | `activeCase.contexts` の `linkedRefs` / `involvedActorIds` 等をバックリンク収集対象へ完全統合し、全 11 種別＋グラフエッジすべての逆引き参照を漏れなく表示・ジャンプ可能にする。 |
| **旧タブ識別子遷移バグ（`GAP-05`）** | `ModelessWindowContext` が旧タブ識別子 `onNavigateTab('settings', 'ai-pseudo')` を呼び出しており、現行 22 統合ビュー体系と不整合。 | 現行 22 統合ビュー ID（仮名管理は `cross-pseudonyms`、AI 設定は `global-ai`）へ正規遷移するよう統一する。 |

---

### 2.2 `REQ-176` 関係マップ ドッキング／フロート両対応フィルタ統合（`U-06` 拡張）＆ コマンドバー操作性最適化（`GAP-02` / `GAP-08`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **ドッキング時フィルタの種別欠落（`GAP-02`）** | `NodeGraphView` がドッキング時だけ独自ハードコード `FILTER_NODE_KIND_OPTIONS`（8 種別のみ）を描画し、`context`（`CTX-`）・`document`（`DOC-`）・`message`（`MSG-`）の 3 種別および全 12 種別エッジフィルタが完全に欠落している。 | ハードコードされた 8 種別配列を完全撤廃し、**`U-06`（`CanvasDualFilterBar`）へ `layoutMode: 'docked' | 'floating'` を導入**してドッキング／フロート双方の単一正本フィルタ部品とする。<br>・ドッキング時は **「検索入力 ＋ 選択件数付き『ノード種別（全 11 種）』＆『関係線（全 12 種）』フィルタ展開パネル ＋ 人物ノード表示切替／全解除」** の省スペース構成とし、キャンバス高さを圧迫せず 1 クリックで全 11 ノード・全 12 エッジを完全制御できる。<br>・フロート時と同一のフィルタ状態・正本カタログ（`GRAPH_NODE_KIND_CATALOG` / `GRAPH_EDGE_KIND_CATALOG`）を共有し、モード切替時の状態喪失・機能差をゼロにする。 |
| **極小ボタン＆視覚文法の最適化（`GAP-08`）** | ドッキングコマンドバー・フィルタバー内に `h-7` / `h-8`（28〜32px）の極小ボタンや箱型トグルが混在し、誤操作しやすく `UX-04` 基準を下回る。 | ドッキング時を含むコマンドバー・フィルタバーの全操作ボタンを **`min-h-[44px]`（タッチ領域 44px 基準準拠）** へ統一し、視点切替はアンダーラインタブ／連結セグメント、フィルタは落ち着いた角丸四角インライン文法（ゼロピル厳守）へ整理する。 |

---

### 2.3 `REQ-177` サイドバー時系列・人物・組織画面（`TimelinePersonOrgView`）の重複レガシー UI 撤廃・単一正本化（`GAP-06`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **時系列タブ下部の重複レガシー一覧** | 時系列タブ（`timeline`）に `U-07`（`TimelinePerspectiveView`）を置いた下部に、旧来の統合時系列フィード（出来事・チャット・契約・取引・期限の重複カード列）が残存し、画面が二重化・レベルダウンしている。 | 旧来の重複タイムライン一覧フィードを完全撤廃し、時系列表示は **`U-07`（`TimelinePerspectiveView`）を唯一の正本** として描画する。 |
| **固有機能の非削除維持** | 法的期限（`DDL-`）の専用登録・一覧管理、人物一覧＆ドシエ（口座メモ含む）、組織図（`U-08`）の PNG/PDF/SVG/Mermaid 出力・組織関係追加が混在配置されている。 | 既存機能非削除制約に基づき、以下すべてを 1 つも削らず正規セクション・タブへ整理維持する：<br>① 法的期限（`DDL-`）の専用登録・一覧・完了/ゴミ箱管理パネル（時系列タブ内の折りたたみまたは専用管理パネルとして重複フィードなしにすっきり配置）<br>② 人物・法人一覧（`actors`）＆ 人物詳細ドシエ・口座メモ（`person-view`）<br>③ 組織・関係図（`org`：`U-08` 単一正本＋組織関係登録＋PNG/PDF/SVG/Mermaid 出力） |

---

### 2.4 `REQ-178` 共通純粋 UI 部品 `U-16`（統一時期ピッカー）抽出 ＆ 全クイック登録フォーム CRUD 対称性回復（`GAP-07`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **統一日時表現（`TemporalExpression`）の入力 UI** | `U-02`（`EntityFullEditorForm`）内部に直接書かれており、`ModelessWindowForms.tsx` のクイック登録フォーム群（`EventQuickRecordForm` / `ContextQuickRecordForm` / `DeadlineQuickRecordForm` / `EvidenceQuickIngestForm` / `AgreementQuickRegisterForm` / `TransactionQuickRecordForm` / `DocQuickCreateForm` / `ClaimEditorForm`）では旧 6 粒度日付や自由文字列 `periodNote` しか入力できず、作成時に「A と B の間」「A より後」「B より前」「A と同時期」を指定できない（CRUD 非対称）。 | ① 統一 `TemporalExpression`（全 10 種：暦日 5 種＋`between` / `after` / `before` / `around`＋`unknown`・日時×全 9 種レコード混在端点・アンカータイトル優先表示・循環/逆転の実行前ガード）の入力 UI を独立した純粋 UI 部品 **`U-16`（`UnifiedTemporalExpressionPicker`）** として新規抽出・IF 設計・単体テスト完備とする。<br>② `U-02` 完全編集フォームの時期入力部を `U-16` へ置換し、さらに時系列対象となる **全クイック登録フォーム（出来事・前提/背景・期限・主張・原本証跡・作成文書・合意/契約・金銭取引）** すべてに `U-16` を共通組み込みする。<br>③ クイック登録で相対・区間時期を設定して保存したとき、ストア保存および時系列エッジ同期（`REQ-171`）が `U-02` と完全対称に動作し、作成直後から時系列 `U-07` へ正しく反映される。 |

---

### 2.5 `REQ-179` 共通純粋 UI 部品 `U-15`（タイトル最優先・控えめ ID 表示）抽出 ＆ 全画面 `REQ-174` 残存ゼロ・旧仕様コピー一掃（`GAP-12` / `GAP-13`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **全画面のタイトル／ID 表示（`GAP-12`）** | `AppShell`（`Cmd+K` 検索結果）・`NodeGraphView`（窓タイトル・ドロワー一覧）・`TimelinePersonOrgView`・`EvidenceWorkspaceView`・`PaymentsLedgerView`・`OutputAndShareView`・`CrossScopeManagementHub`・`LibrarySettingsGuideView`・`ShareGuestViewer`・`BacklinkInspectorPanel`・`ModelessWindowForms` の随所に、太字・青字・先頭配置のモノスペース ID 強調が残存している。 | ① 短いタイトル（仮名マスク済）を主役、種別ラベルと極小低コントラスト ID（`text-[10px] font-mono text-ink-faint`・任意で非表示可）を後置補助表示する共通純粋 UI 部品 **`U-15`（`HumanFirstEntityTitle`）** を新規抽出・IF 設計・単体テスト完備とする。<br>② 上記全画面のエンティティ行・カード見出し・検索結果・逆引き一覧・ドロワー一覧を `U-15`（およびモーダレス窓タイトル・ラベルは `formatHumanFirstEntityLabel` 等のタイトル最優先表現）へ全面統一し、太字・ブランド色での ID 先行表示を 0 件とする。<br>③ 例外境界（維持必須）：AI ツール引数・`Cmd+K` での ID 直接検索ヒット・Markdown 引用 `[E-001#p3]`・原本 SHA ハッシュ監査・ゴミ箱完全消去プレビュー・法廷提出用甲/乙号証番号は完全維持する。 |
| **旧仕様コピーの残存（`GAP-13`）** | 6 ファイルに「全 10 種」「6 粒度」「7 大気づき」の旧仕様文言が残存している。 | 全 UI・内蔵ガイド・ヘルプ知識ベースから旧文言を一掃し、「全 11 種別」「統一日時・相対時期表現」「BYO-AI 9 種分析モード」へ統一する（`src/components/**` 機械スキャン残存 0 件）。 |

---

### 2.6 `REQ-180` 横断面アクセシビリティ・テーマ同期・回復導線・未使用 Props 整理（`GAP-09` / `GAP-10` / `GAP-11` / `GAP-14`）

| 対象 | Before（現状実装の欠陥） | After（本 CHANGE 適用後の正規仕様） |
| :--- | :--- | :--- |
| **バックリンク 44px タッチ領域（`GAP-09`）** | `BacklinkInspectorPanel` のジャンプボタンが `min-h-[36px] min-w-[36px]` で 44px 基準未満。 | `min-h-[44px] min-w-[44px]` へ是正する。 |
| **組み込み LP のダークモード同期（`GAP-10`）** | `App.tsx` から解錠後 `<LandingPage>` へ `darkMode` / `onToggleDarkMode` が渡されず、シェルのテーマ状態と断絶している。 | `darkMode` および `onToggleDarkMode` を正規結線し、ライト／ダーク（5 秒フェード含む）を全画面完全同期する。 |
| **未使用 Props 死蔵シグナル（`GAP-11`）** | `AppShell.tsx` に未使用の `_onOpenHelp` / `_onSendToAiConsultant` / `_onOpenAiConsultant` が残存している。 | 呼び出し元（`App.tsx`）と `AppShellProps` 双方を点検し、不要な死蔵 Props を除去して契約を清潔化する。 |
| **争点・認否マトリクスの回復導線（`GAP-14`）** | `ClaimsMatrixPerspectiveView`（`U-09`）で片側主張が 0 件のとき「対立関係を追加」が無効化されるだけで、不足側の主張起票への直接導線が隣接していない。 | 実行前ガードの理由明示とあわせ、不足している側（当方／相手方）の「主張を起票」ボタンを隣接表示し、1 クリックで主張作成窓（`claim-editor`）を起動できるようにする。 |

---

## 3. セキュリティ・データ不変条件・既存機能非削除の確認

### 3.1 セキュリティ・不変条件への影響（ゼロ緩和保証）
- **暗号・原本不変・データ形式**: `E-` / `MSG-` 原本バイナリ・ハッシュ・3 層鍵階層・`.shokoban-vault 1.0.0` フォーマット仕様には一切影響せず、完全後方互換を維持する。
- **Firestore セキュリティ**: `firestore.rules` / `firebase-blueprint.json` / `security_spec.md` の変更なし。Dirty Dozen 12 種攻撃防御を完全維持。
- **ライブ仮名 5 大実名漏洩ガード**: 新設 `U-15`・`U-16` および拡張 `U-06`・`U-07`・`U-09`、全クイック登録フォーム、全検索結果・バックリンクすべてでライブ仮名マスク（`maskText`）を徹底し、実名漏洩 0 件を保証する。
- **UX/法務規律**: `window.alert` / `confirm` / `open` / `dangerouslySetInnerHTML` 禁止、ゼロピル規律、内部管理 ID（`REQ-*`/`D-*`/`U-*` 等）のユーザー向け UI 非露出、弁護士法 72 条免責の完全維持。

### 3.2 既存機能非削除確認チェック
以下すべての既存機能が 1 つも削減・到達不能化されないことを保証する：
- 全 22 統合シェルビューおよび未解錠 4 画面＋スケルトンの到達性
- 全 27 種モーダレス窓・4 配置切替（`canvas` / `viewport` / `dock` / `maximized`）
- `TimelinePersonOrgView` 内の法的期限（`DDL-`）専用管理・人物ドシエ（口座メモ含む）・組織図（`U-08`）4 形式出力（PNG / PDF / SVG / Mermaid）
- 時系列 3 モード表示・統一 `TemporalExpression` 10 種・時系列エッジ（`timeline-next` / `causes`）双方向同期
- 原本ハッシュ監査・法廷号証（甲/乙）・AI ツール ID 引数・`Cmd+K` ID 検索ヒット

---

## 4. 受け入れ条件（Acceptance Criteria / AC）

| AC ID | 対象要件 | 検証可能な合格条件（Phase 4A / 4C / 10 で 1 対 1 照合） |
| :--- | :---: | :--- |
| **AC-01** | `REQ-175` | サイドバー「時系列・人物・組織」画面の未配置トレイにある全 9 種別いずれの「編集」ボタンを押してもエラーにならず、対象エンティティの `U-02` 完全編集窓が初期値プリフィル済で開く。 |
| **AC-02** | `REQ-175` | サイドバー「時系列・人物・組織」画面で `U-07` カードをクリックすると選択状態がハイライトされ、詳細／編集／マップ遷移の各操作がサイレント無反応にならず確実に応答する（未マップ項目クリック時は編集窓起動等の正規フォールバック動作）。 |
| **AC-03** | `REQ-175` | `U-07` の主要 Props（`selectedNodeId` / `onSelectItem` 等）が型契約上必須（non-optional）化されており、両親コンテナ（`NodeGraphView` / `TimelinePersonOrgView`）から漏れなく渡され `tsc --noEmit` が 0 エラーで通る。 |
| **AC-04** | `REQ-175` | `BacklinkInspectorPanel` が `CTX-`（前提・背景事情）からの参照リンクを含む全 11 種別＋エッジを漏れなく収集・表示し、クリックで対象へ確実に遷移できる。 |
| **AC-05** | `REQ-175` | `ModelessWindowContext` 内に旧タブ ID `'ai-pseudo'` が 0 件となり、現行 22 ビュー ID（`cross-pseudonyms` 等）へ正規遷移する。 |
| **AC-06** | `REQ-176` | 関係マップのドッキング時・フロート時双方で単一純粋部品 `U-06` を使用し、全 11 種別ノード（`CTX-` / `DOC-` / `MSG-` 含む）および全 12 種別エッジを 1 クリック展開パネルからフィルタ切替・全選択・全解除でき、ドッキング⇄フロート切替でフィルタ状態が保持される。 |
| **AC-07** | `REQ-176` | 関係マップのドッキングコマンドバーおよびフィルタバーに `h-7` / `h-8` の極小操作ボタンが残存せず、主要操作ボタンが `44px` タッチ領域基準とゼロピル規律を満たす。 |
| **AC-08** | `REQ-177` | `TimelinePersonOrgView` の時系列タブから重複レガシータイムライン一覧が撤廃されて `U-07` 単一正本化されており、同時に法的期限（`DDL-`）専用管理・人物ドシエ（口座メモ含む）・組織図（`U-08`）4 形式出力がすべて動作する。 |
| **AC-09** | `REQ-178` | 新設純粋 UI 部品 `U-16`（`UnifiedTemporalExpressionPicker`）が独立 IF 定義書・型契約・単体テストを備え、`U-02` 完全編集フォームおよび全時系列対象クイック登録フォーム（出来事・前提/背景・期限・主張・原本証跡・作成文書・合意/契約・金銭取引）で共通利用され、新規作成時にも「A と B の間」「A より後」「B より前」「A と同時期」を指定・保存して時系列へ反映できる。 |
| **AC-10** | `REQ-179` | 新設純粋 UI 部品 `U-15`（`HumanFirstEntityTitle`）が独立 IF 定義書・型契約・単体テストを備え、`Cmd+K` 検索結果・マップドロワー一覧・モーダレス窓タイトル・バックリンク・全専用画面の人間向け表示で「短いタイトル最優先・ID は極小低コントラスト後置」へ統一され、太字・ブランド色の ID 先行強調が 0 件となる（機械・法務例外境界維持）。 |
| **AC-11** | `REQ-179` | `src/components/**` 全体に対する機械スキャンで旧仕様コピー（「全 10 種」「6 粒度」「7 大気づき」）が 0 件となる。 |
| **AC-12** | `REQ-180` | `BacklinkInspectorPanel` のジャンプボタンが `44×44px` 以上であり、解錠後組み込み `<LandingPage>` がシェルのライト／ダークモードと完全同期し、`AppShell` に未使用死蔵 Props が残存しない。 |
| **AC-13** | `REQ-180` | `ClaimsMatrixPerspectiveView`（`U-09`）で片側主張 0 件時に「対立関係を追加」が無効理由付きでガードされ、不足側の主張起票ボタンが隣接表示されクリックで `claim-editor` が起動する。 |
| **AC-14** | 全要件横断 | `npm run format:check` / `npm run lint`（型・Biome・Firestore Rules・アーキテクチャ層＆純粋 UI ガード含む） / `npm run test` / `npm run build` の全機械検証ゲートがエラー 0 件で通過し、ライブ仮名モードで新設・改修全 UI から実名が 1 文字も漏洩しない。 |

---

*（※ Phase 0C の UX/UI 設計仕様・全 41 コンポーネント影響全数インベントリ・状態マトリクスは、必須承認ゲート⓪-B でのユーザー承認受領後に独立したフェーズとして起草する。）*
