# v2.4 UI 不具合修復・操作性最適化・共通純粋 UI 部品（`U-15` / `U-16` / `U-06` / `U-07` / `U-02` / `U-04` / `U-09`）詳細テスト設計書

> **対象バージョン**: `v2.4`（`REQ-175`〜`REQ-180` / `GAP-01`〜`GAP-15`）  
> **対象 CHANGE 正本**: [`docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components.md`](../changes/CHANGE-v2.4-ui-remediation-and-pure-components.md) / [`docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md`](../changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md)  
> **確定ロック済 IF 正本（Phase 2 再監査 11/11 Pass・全 77 部品）**: `00-common-contracts`, `U-15 Rev.1`, `U-16 Rev.1`, `U-02 Rev.5`, `U-04 Rev.5`, `U-06 Rev.3`, `U-07 Rev.7`, `U-09 Rev.5`  
> **親テスト設計台帳**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) §39  
> **構成**: 本書は `Phase 4A（Confirmation テスト設計）` → `Phase 4B（Black-Box Falsification テスト設計）` → `Phase 4C（UX/UI 検証テスト＆チェックリスト設計）` の 3 独立フェーズで順次追記・確定する（`Phase 5` Red 生成前に 3 段階すべてを完結させる）。

---

## Stage A（Phase 4A: Confirmation テスト設計）: 仕様準拠の確認

> **担当ペルソナ**: ドメインアナリスト ＆ テストアーキテクト（Black-Box 仕様確証）  
> **編集境界**: 本フェーズではテスト設計書（`G-08`）のみを記述し、`*.test.ts(x)` およびプロダクションコードは一切作成・編集しない。

### 1. Context & Existing Tests Analysis（Step 1: 既存テスト構造・方針の分析）

- **テストフレームワーク ＆ 環境**: Vitest + Testing Library（`@testing-library/react`, `fireEvent` / `userEvent`）+ `jsdom`（フロントエンド UI / DOM 検証）。静的ルール検査は `node:fs` / `node:path` によるソースコード横断スキャン（`v16RegressionAndStaticGuards.test.ts`・`v19ThemeAndStaticGuards.test.tsx`・`v23TimelineTemporalAndTitleFirst.test.tsx` と同方式）。
- **既存テスト配置と命名規則**:
  - 純粋 UI 部品単体テスト（現在 14 ファイル、`U-01`〜`U-14` に 1 対 1 対応）:
    - `src/components/pure/__tests__/CanvasDualFilterBar.test.tsx`（`U-06`）
    - `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx`（`U-07`）
    - `src/components/pure/__tests__/EntityFullEditorForm.test.tsx`（`U-02`）
    - `src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx`（`U-04`）
    - `src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx`（`U-09`）
    - 新規追加予定（Phase 5 Red）:
      - `src/components/pure/__tests__/HumanFirstEntityTitle.test.tsx`（`U-15`）
      - `src/components/pure/__tests__/UnifiedTemporalExpressionPicker.test.tsx`（`U-16`）
  - 画面コンテナ統合・実 DOM 結線・静的ガードテスト（現在 13 ファイル）:
    - `src/components/ui/__tests__/v22UiActionWiringIntegration.test.tsx`
    - `src/components/ui/__tests__/v23TimelineTemporalAndTitleFirst.test.tsx`
    - 新規追加予定（Phase 5 Red）:
      - `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`（全対象 17 コンテナ実配線・UX ジャーニー `UXJ-01〜06`・横断 `grep` 監査テスト）
- **既存テストとの互換・更新方針**:
  - `U-06`（`layoutMode` 必須化）および `U-07`（`selectedNodeId` / `onSelectItem` / `temporalAnchorOptions` / `onAddDeadline` / `onSetTemporalExpression` 必須化）の契約厳格化に伴い、`Phase 5` で既存 `CanvasDualFilterBar.test.tsx` / `TimelinePerspectiveView.test.tsx` の Fixture に必須 Props を補完したうえで v2.4 新規テストを追加する（既存アサーションの緩和・削除は一切禁止）。

---

### 2. Requirements & Domain Model（Step 2: 仕様解析とドメインモデル化）

| 要件 ID | 対象 GAP / 部品 | 核心契約 ＆ ビジネスルール |
| :---: | :--- | :--- |
| **`REQ-175`** | `GAP-01/03/04/05`, `U-07 Rev.7`, `TimelinePersonOrgView`, `BacklinkInspectorPanel`, `ModelessWindowContext` | ① `U-07` の 5 Props（`selectedNodeId`, `onSelectItem`, `temporalAnchorOptions`, `onAddDeadline`, `onSetTemporalExpression`）を必須化し両親コンテナへ結線強制。② `TimelinePersonOrgView` 未配置トレイ編集で全 9 種（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`）すべてに正規 `payload: { editingEntityKind, editingEntityRefId }` を生成。③ `onOpenActivityItem` 未マップ時は無反応にせず `U-02` 編集窓を起動。④ `BacklinkInspectorPanel` が `activeCase.contexts`（`CTX-`）の `linkedRefs` / `involvedActorIds` を含む全 11 種＋エッジを収集。⑤ `ModelessWindowContext` の旧 `'ai-pseudo'` を撤廃し `'cross-pseudonyms'` へ正規遷移。 |
| **`REQ-176`** | `GAP-02/08`, `U-06 Rev.3`, `NodeGraphView` | ① `U-06` へ必須 `layoutMode: 'docked' \| 'floating'` を追加し、`NodeGraphView` の 8 種別ハードコード `FILTER_NODE_KIND_OPTIONS` を全廃。② ドッキング時は省スペースバー（検索＋「ノード種別（N/11）」展開パネル＋「関係線（M/12）」展開パネル＋案 A 人物ノード表示切替＋リセット）を提供し、2 つの展開パネルは相互排他。③ 案 A 実効ノード選択件数：既定（`showActorNodes === false`）は `actor` 除外の最大 `10/11`、`showActorNodes === true` で最大 `11/11`。④ ドッキング⇄フロート切替で同一 `filterState` を 100% 保持。⑤ 全操作ボタン `min-h-[44px]`・ゼロピル・実在 `WORKSPACE_LAYER_Z_INDEX`（バー `canvasAuxHud`/`floatingHud`［20］、パネル `floatingPopover`［55］）。 |
| **`REQ-177`** | `GAP-06`, `TimelinePersonOrgView` | 時系列タブ下部の重複レガシー統合タイムライン一覧フィードを完全撤廃し `U-07` 単一正本化。一方で既存固有機能（法的期限 `DDL-` 専用登録・完了・ゴミ箱管理パネル、人物ディレクトリ＆ドシエ/口座メモ、組織図 `U-08` 4 形式 PNG/PDF/SVG/Mermaid 出力＆組織関係登録）を 100% 維持。 |
| **`REQ-178`** | `GAP-07/15`, `U-16 Rev.1`, `U-02 Rev.5`, `ModelessWindowForms` | ① 共通純粋部品 `U-16`（全 9 Props 必須＋`CALENDAR_DATE_PRECISIONS`＋`evaluateTemporalExpressionPickerValidation`）を新設。② 全 10 種切替（暦日 5 種＋`between`/`after`/`before`/`around`＋`unknown`）・日時×全 9 種記録ハイブリッド端点・アンカー検索（選択中 `bound.refId` 保持）・自己 `selfRefId` 自動除外・`D-14` 準拠即時プレビュー・保存前検証ガード。③ `U-02` 完全編集フォームおよび `ModelessWindowForms` の時系列対象全 8 クイック登録フォーム（出来事・前提/背景・期限・主張・原本証跡・作成文書・合意/契約・金銭取引）すべてが `U-16` を共有し、保存時に `temporalExpression` 永続化＋時系列エッジ同期（`REQ-171`）を実行。 |
| **`REQ-179`** | `GAP-12/13/15`, `U-15 Rev.1`, `U-02/04/07/09`, 全 13 画面コンテナ | ① 共通純粋部品 `U-15`（全 5 Props 必須：`title`, `entityId`, `kindLabel`, `displayMode`, `showSubtleId`）を新設。タイトル最優先・種別ラベル・極小低コントラスト後置 ID（`text-[10px] font-mono text-ink-faint`）・空タイトル時は `'無題の記録'` へ安全フォールバック（ID 昇格禁止）。② `U-02`/`U-04`/`U-07`/`U-09` および全対象 13 画面で `U-15` / タイトル最優先へ統一（AI ツール・`Cmd+K` ID 検索ヒット・原本 SHA ハッシュ・完全消去プレビュー・法廷甲/乙号証の例外境界は維持）。③ 旧コピー「全 10 種」「6 粒度」「7 大気づき」を全 UI・内蔵ガイド・ヘルプから一掃。 |
| **`REQ-180`** | `GAP-09/10/11/14`, `U-09 Rev.5`, `BacklinkInspectorPanel`, `App`, `AppShell`, `LandingPage` | ① `BacklinkInspectorPanel` ジャンプボタンを `min-h-[44px] min-w-[44px]` へ是正。② `App.tsx` から解錠後 `<LandingPage>` へ `darkMode` / `onToggleDarkMode` を正規結線しテーマ同期。③ `AppShell` 未使用死蔵 Props（`_onOpenHelp` / `_onSendToAiConsultant` / `_onOpenAiConsultant`）を削除整理。④ `U-09` 片側主張 0 件時に「対立関係を追加」を理由付き無効化しつつ、既存必須 `onAddClaim(missingSide)` を発火する 44px 隣接起票ボタンを表示（双方 0 件時は両側表示）。 |

---

### 3. State Machine & Decision Table（Step 2-B: 状態遷移・判定表）

#### 3.1 `U-15`（`HumanFirstEntityTitle`）描画判定表

| `title.trim()` | `kindLabel` | `showSubtleId` | `entityId.trim()` | `displayMode` | 期待描画結果 |
| :---: | :---: | :---: | :---: | :---: | :--- |
| 非空（例: `'賃貸借契約締結'`） | `'出来事'` | `true` | `'EVT-001'` | `'inline'` | 主見出し `'賃貸借契約締結'` → 種別 `'出来事'` → 極小低コントラスト `'EVT-001'`（横並び） |
| 非空 | `null` | `true` | `'CTX-001'` | `'stacked'` | 主見出し（上段）→ 種別なし・極小 `'CTX-001'`（下段） |
| 非空 | `'原本証跡'` | `false` | `'E-001'` | `'compact'` | 主見出し（単行省略 `truncate`）＋種別 `'原本証跡'`、ID 要素は DOM 非描画 |
| 空 `''` / 空白 `'   '` | `'主張'` | `true` | `'CLM-001'` | `'inline'` | 主見出し `'無題の記録'`（`HUMAN_FIRST_EMPTY_TITLE_FALLBACK`）、`CLM-001` は主見出しへ昇格させず控えめ後置のみ |
| 非空 | `null` | `true` | `''` / `'  '` | `'inline'` | 主見出しのみ描画、空の ID `<span>` は描画しない |

#### 3.2 `U-16`（`UnifiedTemporalExpressionPicker`）種別切替 ＆ 検証判定表

| 操作 / 入力 `value` | `anchorOptions`（`selfRefId` 除外後） | `evaluateTemporalExpressionPickerValidation` 結果 | `onChange` / UI 期待振る舞い |
| :--- | :---: | :---: | :--- |
| 暦日 5 種（`second`/`minute`/`day`/`month`/`year`）妥当値 | 任意 | `{ isValid: true, errorMessage: null }` | 該当精度テキスト入力・プレビュー表示。暦日→暦日切替時は既存 `dateText` 引き継ぎ |
| `between`（`entity` × `entity` 相異有効 `refId`） | 2 件以上 | `{ isValid: true, errorMessage: null }` | 下限/上限 2 端点とも選択・日本語プレビュー「A と B の間」 |
| `between`（`date` × `entity` 混在ハイブリッド） | 1 件以上 | `{ isValid: true, errorMessage: null }` | 開始＝暦日（`CALENDAR_DATE_PRECISIONS` 5 精度選択）、終了＝記録選択が独立切替可能 |
| `between`（`date` × `date` で `lower <= upper`） | 0 件可 | `{ isValid: true, errorMessage: null }` | 暦日範囲として妥当判定・日本語プレビュー表示 |
| `after` / `before` / `around` 切替直後（有効アンカー >= 1） | `>= 1` | 初期 `refId: ''` のため未選択ガイド（保存前検証 `isValid: false`） | 決定論 `defaultBound = { kind: 'entity', refId: '' }` を送出 |
| `after` / `before` / `around` 切替直後（有効アンカー === 0） | `0` | 初期 `dateText: ''` のため未入力ガイド | 決定論 `defaultBound = { kind: 'date', dateText: '', precision: 'day' }` を送出＋「参照できる記録がまだありません」案内表示 |
| `unknown` | 任意 | `{ isValid: true, errorMessage: null }` | 「時期未指定」プレビュー表示・エラーなし |

#### 3.3 `U-06`（`CanvasDualFilterBar`）ドッキング状態遷移表

| 現在状態 | イベント | 遷移後状態 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `openPanel: null` | 「ノード種別（N/11）」クリック | `openPanel: 'nodes'` | `aria-expanded="true"`、全 11 種別チェック一覧展開（`floatingPopover` z-index 55） |
| `openPanel: 'nodes'` | 「関係線（M/12）」クリック | `openPanel: 'edges'` | 相互排他でノードパネル閉・全 12 種別エッジ展開 |
| `openPanel: 'nodes'` / `'edges'` | 同一ボタン再クリック or `Escape` キー or 閉じるボタン | `openPanel: null` | パネル閉・`aria-expanded="false"` |
| `showActorNodes: false`, 全 11 種選択済 | 件数算出 | — | 実効ノード件数 `10/11`（`actor` チップ `disabled`）、リセットボタン `disabled` |
| `showActorNodes: true`, 全 11 種選択済 | 件数算出 | — | 実効ノード件数 `11/11`（`actor` チップ有効）、リセットボタン有効（既定 OFF と異なるため） |
| `layoutMode: 'docked'` → `'floating'` | 親コンテナの配置切替 | 同一 `filterState` | 検索語・選択ノード/エッジ・`showActorNodes` が 100% 保持 |

#### 3.4 `U-09`（`ClaimsMatrixPerspectiveView`）片側 0 件回復 CTA 判定表

| 当方主張件数 | 相手方主張件数 | 「対立関係を追加」状態 | 隣接起票ボタン表示 | クリック時発火 |
| :---: | :---: | :---: | :--- | :--- |
| `0` | `0` | `disabled`＋理由明示 | 「当方の主張を起票」＋「相手方の主張を起票」（双方 44px） | `onAddClaim('self-claim')` / `onAddClaim('opponent-allegation')` |
| `0` | `>= 1` | `disabled`＋理由明示 | 「当方の主張を起票」（44px） | `onAddClaim('self-claim')` |
| `>= 1` | `0` | `disabled`＋理由明示 | 「相手方の主張を起票」（44px） | `onAddClaim('opponent-allegation')` |
| `>= 1` | `>= 1` | 有効（クリックで任意ペア選択 UI 展開） | 隣接不足起票ボタン非表示 | `onAddContradictionEdge(selfId, oppId)` |

---

### 4. Confirmation Test Matrix（Step 3: 仕様準拠 ＆ `AC-01〜AC-14` 1 対 1 テストマトリクス）

> 全 34 件の Confirmation ケース（`U15-C01〜04`, `U16-C01〜07`, `U06-C01〜05`, `U07-C01〜03`, `U02-C01〜03`, `U04-C01`, `U09-C01〜02`, `V24-C01〜09`）で `AC-01〜AC-14` を 100% 網羅する。

| Case ID | 対象責務 / コンテナ | 対応 AC / REQ | 配置予定テストファイル | 検証シナリオ（Arrange-Act-Assert 骨子） | 期待結果 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`U15-C01`** | `U-15` (`HumanFirstEntityTitle`) | `AC-10` / `REQ-179` | `src/components/pure/__tests__/HumanFirstEntityTitle.test.tsx` | `displayMode: 'inline'`・`title: '賃貸借契約の締結'`・`entityId: 'EVT-20250401-0001'`・`kindLabel: '出来事'`・`showSubtleId: true` で描画 | タイトルが主見出しとして描画され、種別 `'出来事'` と極小低コントラスト ID（`text-[10px]` / `font-mono` / `text-ink-faint`）が後置。ゼロピル（`rounded-full` 0 件） |
| **`U15-C02`** | `U-15` | `AC-10` / `REQ-179` | `HumanFirstEntityTitle.test.tsx` | `displayMode: 'stacked'` および `'compact'`（長文タイトル＋`kindLabel: null`）で描画 | `stacked` は上段タイトル・下段補助行、`compact` は単行 `truncate` 適用・`kindLabel` バッジ非描画 |
| **`U15-C03`** | `U-15` | `AC-10` / `REQ-179` | `HumanFirstEntityTitle.test.tsx` | `showSubtleId: false` で描画 | タイトルと種別のみ描画され、`entityId` 文字列は DOM に一切描画されない |
| **`U15-C04`** | `U-15` | `AC-10` / `AC-14` | `HumanFirstEntityTitle.test.tsx` | ライブ仮名適用済タイトル（例: `'甲氏との面談'`）と `entityId: 'EVT-0001'` を描画 | 仮名タイトルのみが主表示され、生実名・太字青字 ID 強調なし |
| **`U16-C01`** | `U-16` (`UnifiedTemporalExpressionPicker`) | `AC-09` / `REQ-178` | `src/components/pure/__tests__/UnifiedTemporalExpressionPicker.test.tsx` | `expressionKindOptions`（D-33 全 10 種）と `boundKindOptions`（2 種）を注入して描画し、種別選択肢が全 10 種すべてカタログどおり生成されることを確認 | 10 種すべての `<option>` が Props カタログから描画（内部ハードコード 0 件） |
| **`U16-C02`** | `U-16` | `AC-09` / `REQ-178` | `UnifiedTemporalExpressionPicker.test.tsx` | 暦日 5 種（`second`/`minute`/`day`/`month`/`year`）を順次切替・入力し、`dateText` 引継ぎと `onChange` 通知・日本語プレビュー文を確認 | 全 5 精度で正確な `TemporalExpression` 判別共用体が `onChange` へ通知され `evaluateTemporalExpressionPickerValidation` が `isValid: true` |
| **`U16-C03`** | `U-16` | `AC-09` / `REQ-178` | `UnifiedTemporalExpressionPicker.test.tsx` | `between` を選択し、開始側を `date`（暦日 5 精度が `CALENDAR_DATE_PRECISIONS` で抽出された選択肢＋`'2025-04-01'`）、終了側を `entity`（`'EVT-002'`）へ混在設定 | ハイブリッド端点 `{ kind: 'between', lower: { kind: 'date', ... }, upper: { kind: 'entity', refId: 'EVT-002' } }` が通知され、即時プレビュー文に双方反映 |
| **`U16-C04`** | `U-16` | `AC-09` / `REQ-178` | `UnifiedTemporalExpressionPicker.test.tsx` | `after` / `before` / `around` / `unknown` の各モードへ切替（有効アンカーあり／なし両ケース） | アンカー >= 1 時は `defaultBound: { kind: 'entity', refId: '' }`、0 件時は `{ kind: 'date', dateText: '', precision: 'day' }` を決定論送出。`unknown` は `{ kind: 'unknown' }`＋`isValid: true` |
| **`U16-C05`** | `U-16` | `AC-09` / `REQ-179` | `UnifiedTemporalExpressionPicker.test.tsx` | `anchorOptions` に全 9 種別レコード＋`selfRefId` 一致項目を混ぜて描画 | `selfRefId` 一致項目は候補リストから自動除外され、他候補の `<option>` ラベルはタイトル最優先（`${title}（${kindLabel}）`）で管理 ID が先頭に来ない |
| **`U16-C06`** | `U-16` | `AC-09` / `REQ-178` | `UnifiedTemporalExpressionPicker.test.tsx` | アンカー検索入力へ `'解約'` を入力して候補を絞り込む（現在選択中の `'EVT-001'` が別タイトルのケース含む） | `'解約'` に一致する候補＋現在選択中 `'EVT-001'` が候補に残留し選択見失いゼロ |
| **`U16-C07`** | `U-16` | `AC-09` / `REQ-178` | `UnifiedTemporalExpressionPicker.test.tsx` | `compact: true` / `false` の両密度で全主要コントロールの `min-h-[44px]`・ゼロピル・`externalValidationError` の `role="alert"` 表示を確認 | 両密度で 44px・ゼロピル適合、外部エラーが `role="alert"` へ表示 |
| **`U06-C01`** | `U-06` (`CanvasDualFilterBar`) | `AC-06` / `REQ-176` | `src/components/pure/__tests__/CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` で全 11 ノード・全 12 エッジカタログを注入し、「ノード種別」パネルを展開して `context`/`document`/`message` を含む全 11 種別をクリック切替 | 全 11 種別が表示され `onToggleNodeKind('context' \| 'document' \| 'message')` および「全選択/全解除」(`onSetAllNodeKinds`) が正確に発火 |
| **`U06-C02`** | `U-06` | `AC-06` / `REQ-176` | `CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` で「関係線」パネルを展開して全 12 種別エッジを個別切替・「全選択/全解除」を実行 | 全 12 種別エッジが表示され `onToggleEdgeKind` / `onSetAllEdgeKinds` が正確に発火 |
| **`U06-C03`** | `U-06` | `AC-06` / `REQ-176` | `CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` での案 A 実効ノード選択件数算出（① `showActorNodes: false` ＆ 全 11 種選択 → `10/11`＋`actor` チップ `disabled`、② `showActorNodes: true` ＆ 全 11 種選択 → `11/11`＋`actor` チップ有効） | 案 A 実効件数式と `actor` チップ無効状態が IF §2.1 と 100% 一致 |
| **`U06-C04`** | `U-06` | `AC-06` / `REQ-176` | `CanvasDualFilterBar.test.tsx` | 同一 `filterState` のまま `layoutMode` を `'docked'` → `'floating'` → `'docked'` へ切替再描画 | 検索語・選択ノード/エッジ・`showActorNodes` が完全保持され、`'floating'` では 2 行常時展開が維持される |
| **`U06-C05`** | `U-06` | `AC-07` / `REQ-176` | `CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` のバー本体（`WORKSPACE_LAYER_Z_INDEX.canvasAuxHud`［20］）および展開パネル（`floatingPopover`［55］）と全主要ボタンの `min-h-[44px]`・ゼロピル確認 | 極小 `h-7`/`h-8` ボタン 0 件・`rounded-full` 0 件・z-index 実在キー整合 |
| **`U07-C01`** | `U-07` (`TimelinePerspectiveView`) | `AC-02` / `AC-03` | `src/components/pure/__tests__/TimelinePerspectiveView.test.tsx` | 必須化された 5 Props（`selectedNodeId`, `onSelectItem`, `temporalAnchorOptions`, `onAddDeadline`, `onSetTemporalExpression`）をすべて渡して描画し、カードクリック・期限追加クリック・未配置相対時期設定を実行 | `selectedNodeId` 一致カードが選択ハイライト、`onSelectItem` / `onAddDeadline` / `onSetTemporalExpression` がすべて正確に発火 |
| **`U07-C02`** | `U-07` | `AC-01` / `REQ-175` | `TimelinePerspectiveView.test.tsx` | 未配置トレイに全 9 種別（`unplaced:EVT-1`〜`unplaced:DOC-1`）を配置し、各「編集」ボタンおよび「マップで表示」ボタンをクリック | `onEditItem('unplaced:<refId>')` および `onJumpToMap` が全 9 種別で欠落なく発火 |
| **`U07-C03`** | `U-07` | `AC-10` / `REQ-179` | `TimelinePerspectiveView.test.tsx` | 時系列カード・ピン留め `CTX`・未配置トレイ行のタイトルと ID 描画を確認 | `U-15` 経由でタイトル最優先・極小低コントラスト後置 ID となり太字青字 ID 先行強調 0 件 |
| **`U02-C01`** | `U-02` (`EntityFullEditorForm`) | `AC-09` / `REQ-178` | `src/components/pure/__tests__/EntityFullEditorForm.test.tsx` | 時系列対象 9 種（`fact`/`context`/`claim`/`evidence`/`document`/`message`/`agreement`/`transaction`/`deadline`）それぞれで描画し、`U-16` 統一時期ピッカーが表示され `between` 等を変更すると `onChange` で `draft.temporalExpression` が更新されることを確認（`fact` の暦日変更時は `occurredAt`/`precision` 同期） | 9 種すべてで `U-16` 委譲が動作し `actor`/`law` には非表示。`fact` 暦日同期維持 |
| **`U02-C02`** | `U-02` | `AC-09` / `REQ-178` | `EntityFullEditorForm.test.tsx` | `availableTemporalAnchors`・`catalogs.temporalExpressionKinds`・`catalogs.temporalBoundKinds` を省略した場合でも、D-33 正本定数および空配列フォールバックで `U-16` 必須 9 Props へ安全適合されることを確認 | 後方互換入力でも例外ゼロで `U-16` が正常描画 |
| **`U02-C03`** | `U-02` | `AC-10` / `REQ-179` | `EntityFullEditorForm.test.tsx` | フォームヘッダーで `U-15`（`displayMode: 'inline'`, `showSubtleId: true`）によりタイトル最優先・控えめ ID 表示されることを確認（`E-`/`MSG-` 原本不変監査フィールドは完全維持） | ヘッダー `U-15` 準拠＋原本不変フィールド保全 |
| **`U04-C01`** | `U-04` (`CanvasNodeCardAndOnNodeMenu`) | `AC-10` / `REQ-179` | `src/components/pure/__tests__/CanvasNodeCardAndOnNodeMenu.test.tsx` | ノードカード本体（`compact`/`showSubtleId: false`）・詳細窓ヘッダー（`stacked`/`showSubtleId: true`）・逆引き項目行（`inline`/`showSubtleId: true`）が `U-15` 委譲規約どおり描画されることを確認 | 全 3 領域でタイトル最優先・控えめ ID・`sourceTitle` 未指定時安全表示 |
| **`U09-C01`** | `U-09` (`ClaimsMatrixPerspectiveView`) | `AC-13` / `REQ-180` | `src/components/pure/__tests__/ClaimsMatrixPerspectiveView.test.tsx` | 当方 0 件/相手方 1 件、当方 1 件/相手方 0 件、双方 0 件の 3 パターンで描画し、「対立関係を追加」が理由付き `disabled` でありつつ不足側の 44px「主張を起票」ボタンが隣接表示されクリックで `onAddClaim('self-claim' \| 'opponent-allegation')` が発火することを確認 | 全 3 パターンで事前ガード＋不足側隣接起票 CTA が正確に発火 |
| **`U09-C02`** | `U-09` | `AC-10` / `REQ-179` | `ClaimsMatrixPerspectiveView.test.tsx` | 主張カード見出しおよび裏付けチェックリスト行が `U-15` 経由でタイトル最優先・控えめ ID 描画されることを確認 | `U-15` 統一準拠・太字青字 ID 先行強調 0 件 |
| **`V24-C01`** | `TimelinePersonOrgView` | `AC-01` / `AC-02` / `AC-03` | `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx` | サイドバー「時系列・人物・組織」を描画し、① 未配置トレイ全 9 種別の「編集」クリックで `openWindow` が正規 `payload: { editingEntityKind, editingEntityRefId }` 付きで呼ばれること、② `U-07` カードクリックで `selectedNodeId` が更新されハイライトされること、③ 未マップ活動項目クリック時に無反応にならず `U-02` 編集窓が開くこと | `GAP-01`・`GAP-04` 100% 根治（全 9 種プリフィル済編集窓起動＆選択ハイライト） |
| **`V24-C02`** | `TimelinePersonOrgView` | `AC-08` / `REQ-177` | `v24UiRemediationAndPureComponents.test.tsx` | 時系列タブ下部に旧重複レガシー統合タイムライン一覧が存在せず `U-07` 単一正本であること、かつ固有機能（法的期限 `DDL-` 専用登録/完了/ゴミ箱パネル、人物一覧＆ドシエ/口座メモ、組織図 `U-08` 4 形式出力＆組織関係追加）がすべて操作可能であること | 重複フィード 0 件＋既存固有機能 100% 維持 |
| **`V24-C03`** | `BacklinkInspectorPanel` | `AC-04` / `AC-12` / `AC-10` | `v24UiRemediationAndPureComponents.test.tsx` | `activeCase.contexts`（`CTX-001` が `EVT-001` と `ACT-001` を参照）を含む事案で `BacklinkInspectorPanel` を描画し、`CTX-001` が逆引き一覧へ表示され、`U-15` タイトル最優先表示・ジャンプボタン `min-h-[44px] min-w-[44px]`・クリック遷移が成功すること | `CTX-` 逆引き収集・`U-15` 表示・44px タッチ・遷移すべて成立 |
| **`V24-C04`** | `ModelessWindowContext` | `AC-05` / `REQ-175` | `v24UiRemediationAndPureComponents.test.tsx` | 仮名管理への遷移アクション実行時に旧 `'ai-pseudo'` ではなく現行ビュー ID `'cross-pseudonyms'` が `onNavigateTab` へ渡されること | 旧タブ ID `'ai-pseudo'` 0 件・`'cross-pseudonyms'` 正規遷移 |
| **`V24-C05`** | `NodeGraphView` | `AC-06` / `AC-07` / `AC-13` | `v24UiRemediationAndPureComponents.test.tsx` | ドッキング状態・フロート状態双方で `U-06` が描画され、`CTX-`/`DOC-`/`MSG-` 含む全 11 ノード・全 12 エッジフィルタ切替がキャンバス表示へ反映され、ドッキング⇄フロート切替でフィルタ状態保持、コマンドバーに `h-7`/`h-8` なし、`U-09` 片側 0 件時の起票ボタンで `claim-editor` が起動すること | `GAP-02`/`08`/`14` 実コンテナ結線 100% 成立 |
| **`V24-C06`** | `ModelessWindowForms`（全 8 クイック登録フォーム） | `AC-09` / `REQ-178` | `v24UiRemediationAndPureComponents.test.tsx` | `EventQuickRecordForm` / `ContextQuickRecordForm` / `DeadlineQuickRecordForm` / `ClaimEditorForm` / `EvidenceQuickIngestForm` / `DocQuickCreateForm` / `AgreementQuickRegisterForm` / `TransactionQuickRecordForm` の **全 8 種** すべてで `U-16` が描画され、`between` / `after` を指定して送信すると `temporalExpression` 永続化アクション＋時系列エッジ同期が呼ばれること | 全 8 クイックフォーム 100% CRUD 対称性成立 |
| **`V24-C07`** | `App` / `AppShell` / `LandingPage` | `AC-10` / `AC-12` | `v24UiRemediationAndPureComponents.test.tsx` | ① 解錠後 `overview` タブの `<LandingPage>` へ `darkMode` / `onToggleDarkMode` が渡りテーマ切替が同期すること。② `AppShell` `Cmd+K` 検索結果が `U-15` タイトル最優先表示しつつ ID 直接検索（例: `'EVT-001'`）でもヒットすること。③ `AppShellProps` に未使用 `_onOpenHelp`/`_onSendToAiConsultant`/`_onOpenAiConsultant` が存在しないこと | `GAP-10`・`GAP-11`・`Cmd+K` ID 検索維持＆`U-15` 統一成立 |
| **`V24-C08`** | 全専用画面 8 種（`Evidence` / `Payments` / `AiAndLaw` / `OutputAndShare` / `CrossScope` / `LibrarySettings` / `ShareGuestViewer` / `BuiltInUserGuide`・`HelpPage`） | `AC-10` / `AC-11` | `v24UiRemediationAndPureComponents.test.tsx` | 各専用画面の実描画およびソース検査で、`U-15` によるタイトル最優先表示へ統一され（法廷号証・原本 SHA・完全消去プレビューの例外境界維持）、旧コピー（「全 10 種」「6 粒度」「7 大気づき」）が 0 件であること | 全画面 `REQ-174` / `GAP-12` / `GAP-13` 完遂 |
| **`V24-C09`** | 横断ライブ仮名 5 大漏洩ガード | `AC-14` / 全要件 | `v24UiRemediationAndPureComponents.test.tsx` | ライブ仮名モード ON（実名 `'山田太郎'` → 仮名 `'甲氏'`）の状態で、`U-15`・`U-16`・`U-06`・`U-07`・`U-09`・`BacklinkInspectorPanel`・`Cmd+K`・全 8 クイック登録フォームの描画テキストに生実名 `'山田太郎'` が 1 文字も含まれないこと | ライブ仮名実名漏洩 0 件 |

---

### 5. Missing Requirements（Step 2-C: 仕様の曖昧さ ＆ 差戻要否判定）

- Phase 2 最終再監査（11/11 Pass）で `F-01〜F-06`（`U-16` 暦日 5 精度導出・決定論 `defaultBound`・アンカー検索時選択中値保持、`U-06` 実在 z-index キー・案 A 実効選択件数式・リセット無効条件、`U-02`→`U-16` 適合＆保存抑止、`U-02/04/07/09` の `U-15` 規約）をすべて決定論的に確定済みのため、**仕様未定義・曖昧さ 0 件（Phase 0B / 0C / 1 への差戻不要）**。
- **Phase 4A 完了ゲート判定**: Confirmation テストマトリクス 34 ケースにて `REQ-175〜180` および `AC-01〜AC-14` を 100% カバー確定 → 独立フェーズ **Phase 4B（Black-Box Falsification テスト設計）** へ進行。

---

## Stage B（Phase 4B: Black-Box Falsification テスト設計）: 契約・仕様の破壊

> **担当ペルソナ**: Adversarial Tester ＆ シニア QA エンジニア（実装コード非参照・純粋ブラックボックス契約破壊）  
> **編集境界**: 本フェーズではテスト設計書（`G-08`）のみを追記し、`*.test.ts(x)` およびプロダクションコードは一切編集しない。IF 定義書 §3.1 の「外部コンテキスト事前条件」に属する違反は対象外とし、部品内部不変条件（§3.2）および画面コンテナの回復・防護契約を徹底攻撃する。

### 6. Edge Cases & Failure Scenarios（11 項目エッジケースチェックリスト全項目監査）

- [x] **#1 Null / Empty / Blank**:
  - `U-15`: `title: ''` / `'   \t\n  '`（空白のみ）で `entityId` が主見出しへ昇格しないこと（`'無題の記録'` 固定）。`entityId: ''` / `'   '` で空の ID `<span>` が描画されないこと。
  - `U-16`: `anchorOptions: []`（または `selfRefId` 除外後に有効候補 0 件）時の `defaultBound` が `'date'` へ決定論フォールバックし案内文を表示すること。暦日・`date` 端点の空/空白 `dateText` および `entity` 端点の空/空白 `refId` を `evaluateTemporalExpressionPickerValidation` が必ず `isValid: false` で拒否すること。
  - `U-06`: `nodeTotalCount: 0, edgeTotalCount: 0`（空事案）・空白検索語・全ノード/全エッジ解除状態。
  - `U-09`: 当方 0 件・相手方 0 件・双方 0 件の全 3 組合せ。
  - `BacklinkInspectorPanel`: `activeCase.contexts` が空または `undefined`・`linkedRefs: []` 時の安全空処理。
- [x] **#2 最小値 / 最大値 / 範囲外**:
  - `U-15`: 200 文字連続非改行日本語・英数タイトルが `'compact'` / `'stacked'` / `'inline'` いずれでも例外なく安全省略/折返しされ、後置 ID が潰れないこと。
  - `U-16`: 150 件超の `anchorOptions` 投入時に検索フィルタが遅延・欠落なく動作し、現在選択中 `bound.refId` が検索語に一致しなくても選択肢から消失しないこと。
  - `U-06`: 最小タッチ領域 `min-h-[44px]` 境界、案 A 実効カウント下限 `0/11`・既定上限 `10/11`・人物 ON 上限 `11/11`。
- [x] **#3 フォーマットエラー / 文字コード / タイムゾーン / ロケール**:
  - `U-16`: 暦上存在しない日付（`2025-02-29` 非閏年、`2025-02-30`、`2025-13-01`、`2025-04-31`、`2025-00-10`、`2025-10-01T25:99:00`）、精度不一致（`year` に `'abc'`、`month` に `'2025-13'`）、全角・前後空白混入、異なる精度同士の `between` 逆転（例: `lower: { kind: 'date', precision: 'year', dateText: '2026' }` vs `upper: { kind: 'date', precision: 'day', dateText: '2025-12-31' }`）。
  - `U-06`: 正規表現特殊文字（`[.*+?^${}()|[\]\\]`）を検索入力へ投入しても例外送出ゼロ。
- [x] **#4 重複データ / 一意性制約違反**:
  - `U-16`: 自己参照（`refId === selfRefId`、前後空白付き `' EVT-001 '` 含む）の UI 除外および `evaluateTemporalExpressionPickerValidation` での直接拒否。`between` で両端に同一 `entity.refId`（`lower.refId === upper.refId`）を指定した場合の拒否。
  - `BacklinkInspectorPanel`: 同一 `CTX-001` が `linkedRefs` と `involvedActorIds` の双方で同一対象を参照している場合の重複行暴走抑止／決定的表示。
- [x] **#5 競合状態（Race Condition） / 同時更新 / 連打**:
  - `U-16`: `disabled: true`（送信中）での種別切替・端点変更・検索操作が完全にロックされ `onChange` が 0 回であること。
  - `U-06`: ドッキング展開パネルの連続クリック（`nodes` → `edges` → `nodes` → `Escape`）で両パネルが同時に開く状態（相互排他破綻）が一切起きないこと。`window.` / `document.` 直接イベント登録に頼らず純粋 React ハンドラで動作すること。
  - `U-02`: `U-16` が不正状態のまま保存ボタンを連打しても `onSave` が 0 回であり、入力途中のドラフト内容が初期化・消失しないこと。
- [x] **#6 リトライ / タイムアウト / 部分失敗**:
  - `ModelessWindowForms`: 全 8 クイック登録フォームで、`U-16` 検証失敗時やストア保存が `ok: false` を返した場合に時系列エッジ同期やノード配置へ誤進行せず、入力ドラフトを保持したままインラインエラーを表示すること。
  - `TimelinePersonOrgView`: `onJumpToGraph` が未指定（またはマップ対象ノード不在）でも例外・サイレント no-op にならず編集窓起動フォールバックへ到達すること。
- [x] **#7 トランザクションロールバック / 整合性破綻**:
  - `U-06`: 案 A（`showActorNodes: false`）で `actor` チップを強制クリックしても `onToggleNodeKind('actor')` が誤発火しないこと。既定完全一致状態での `onResetFilters` 強制クリックで `onResetFilters` が呼ばれないこと。
  - `U-07`: 未配置仮想 ID（`unplaced:EVT-1` 等）に対して `onEditItem` が不正な `editingEntityKind` 解決やクラッシュを起こさず、存在しない壊れた ID を受け取った場合も安全通知（例外ゼロ）で処理すること。
- [x] **#8 外部サービス障害 / 遅延 / 純粋性隔離**:
  - `U-15` / `U-16` / `U-06` / `U-07` / `U-02` / `U-04` / `U-09`: すべて `pure-logic-boundary` として Store・Context・Adapter・`fetch`・`Date.now()`・引数なし `new Date()`・`window.alert`/`confirm`/`open`・`document.` 参照ゼロを不変条件として検証。
- [x] **#9 権限エラー / 期限切れデータ / 論理削除データ**:
  - `BacklinkInspectorPanel`: `softDeleted: true` の `CTX-` レコードが逆引き一覧へ誤混入しないこと。
  - `ModelessWindowForms` / `TimelinePersonOrgView`: `softDeleted: true` のエンティティが `U-16` / `U-07` の `anchorOptions` へ誤混入しないこと。
- [x] **#10 大容量データ / メモリ枯渇**:
  - `U-16`: 150 件超の `anchorOptions` でもレンダリング・検索絞り込みが例外なく完了すること。
  - `U-06`: `nodeTotalCount: 5000, edgeTotalCount: 12000` でも数値フォーマット・パネルスクロール制約が破綻しないこと。
- [x] **#11 セキュリティ攻撃ベクトル（XSS / HTML 注入 / 実名 PII 漏洩 / タブ遷移改ざん）**:
  - `U-15` / `U-16` / `U-06`: `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `javascript:alert(1)` を `title` / `entityId` / `anchorOptions[].title` / 検索クエリへ投入しても React 自動エスケープでテキストとしてのみ描画され、実行可能 `<script>` / `onerror` DOM ノードが 0 件であること（`dangerouslySetInnerHTML` 0 件）。
  - 全対象 UI: ライブ仮名モード ON 時に実名文字列が 1 文字も DOM テキスト・`aria-label`・`<option>`・窓タイトルへ漏洩しないこと。
  - `ModelessWindowContext`: 旧タブ ID `'ai-pseudo'` の完全排除。

---

### 7. Black-Box Falsification Test Matrix（破壊的テストマトリクス・26 ケース）

| Case ID | 対象責務 / コンテナ | 攻撃カテゴリ (#1〜#11) | 配置予定テストファイル | 破壊的入力・攻撃シナリオ | 期待防御結果 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`U15-F01`** | `U-15` (`HumanFirstEntityTitle`) | #1 Null/Blank | `HumanFirstEntityTitle.test.tsx` | `title: ''` および `'   \t\n  '` に `entityId: 'EVT-999'` を渡して描画 | 主見出しは `'無題の記録'`（`HUMAN_FIRST_EMPTY_TITLE_FALLBACK`）。`'EVT-999'` が主見出し・太字へ昇格しない。さらに `entityId: '   '` 時は ID 要素自体が非描画 |
| **`U15-F02`** | `U-15` | #2 Overflow | `HumanFirstEntityTitle.test.tsx` | 200 文字の連続日本語/英数タイトルを `inline` / `stacked` / `compact` すべてで描画 | 例外ゼロ・`min-w-0` / 省略クラス維持・`rounded-full` 0 件・生 Hex/`rgba` style 0 件 |
| **`U15-F03`** | `U-15` | #11 XSS/Injection | `HumanFirstEntityTitle.test.tsx` | `title: '<script>alert(1)</script><img src=x onerror=alert(1)>'`, `entityId: 'javascript:alert(1)'` を渡して描画 | `<script>` / `<img>` 要素生成 0 件・文字列としてのみ安全エスケープ描画 |
| **`U16-F01`** | `U-16` (`UnifiedTemporalExpressionPicker`) | #1 / #3 Invalid Date | `UnifiedTemporalExpressionPicker.test.tsx` | `evaluateTemporalExpressionPickerValidation` へ空 `dateText: ''` / `'   '`・非閏年 `'2025-02-29'`・`'2025-02-30'`・`'2025-13-01'`・`'2025-04-31'`・不正時刻 `'2025-10-01T25:99:00'`・不正年 `'abcd'` を投入（`it.each`） | 全件 `{ isValid: false, errorMessage: <非空日本語> }` を返し例外送出 0 件 |
| **`U16-F02`** | `U-16` | #3 / #4 Inverted & Duplicate Bounds | `UnifiedTemporalExpressionPicker.test.tsx` | `between` に対して ① `lower: date('2025-10-20') > upper: date('2025-10-10')`、② 異精度逆転 `lower: year('2026') > upper: day('2025-12-31')`、③ 同一記録 `lower: entity('EVT-1') === upper: entity('EVT-1')`、④ 片側空 `refId: ''` を投入 | 全 4 ケースで `isValid: false`＋日本語エラー文言・UI 上 `role="alert"` 表示 |
| **`U16-F03`** | `U-16` | #4 Self-Reference | `UnifiedTemporalExpressionPicker.test.tsx` | `selfRefId: 'EVT-001'` 時に ① `anchorOptions` に `'EVT-001'` を混入して描画、② `evaluateTemporalExpressionPickerValidation` へ `{ kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } }` および空白付き `' EVT-001 '` や `between` 端点の自己参照を直接投入 | UI `<option>` から `'EVT-001'` 完全除外、検証関数はすべて `isValid: false`（自己参照エラー） |
| **`U16-F04`** | `U-16` | #1 / #2 Empty & 150+ Anchors | `UnifiedTemporalExpressionPicker.test.tsx` | ① `anchorOptions: []`（および `selfRefId` のみ 1 件）で `after` 切替 → `'date'` 既定＋案内文確認。② 150 件の `anchorOptions` 投入＋一致しない検索語 `'ZZZZ'` 入力時に現在選択中 `bound.refId` が `<select>` 候補に残留すること | 空候補クラッシュ 0 件・150 件安全処理・選択中 `bound.refId` 消失 0 件 |
| **`U16-F05`** | `U-16` | #5 Disabled Lock | `UnifiedTemporalExpressionPicker.test.tsx` | `disabled: true` で全 `<select>` / `<input>` / 切替ボタンへ操作を試みる | 全コントロールが `disabled` 属性を持ち `onChange` 呼出 0 回 |
| **`U16-F06`** | `U-16` | #11 XSS & Purity | `UnifiedTemporalExpressionPicker.test.tsx` | `anchorOptions` の `title` や `externalValidationError` へ `<script>alert(1)</script>` を投入。また `U-16` 実装ファイルに `window.` / `document.` / `Date.now` / `useVault` 参照がないこと | DOM 注入 0 件・純粋部品隔離 100% |
| **`U06-F01`** | `U-06` (`CanvasDualFilterBar`) | #5 Panel Mutual Exclusion & Escape | `CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` で「ノード種別」→「関係線」→「ノード種別」と連続切替し、`Escape` キー押下・閉じるボタン押下を実施 | 2 パネル同時展開 0 回・`Escape` で確実クローズ・`aria-expanded` 正確同期 |
| **`U06-F02`** | `U-06` | #7 Plan A & Reset Guard | `CanvasDualFilterBar.test.tsx` | ① `showActorNodes: false` でノードパネル展開し `actor` チップを強制クリック。② 既定状態（全 11 ノード選択・全 12 エッジ選択・`showActorNodes: false`・`searchQuery: ''`）でリセットボタンを確認・クリック | `actor` チップ `disabled` で `onToggleNodeKind` 0 回・リセットボタン `disabled` で `onResetFilters` 0 回 |
| **`U06-F03`** | `U-06` | #1 / #3 / #10 Extreme Counts & Regex Search | `CanvasDualFilterBar.test.tsx` | `nodeShownCount: 0, nodeTotalCount: 0`、さらに `nodeTotalCount: 5000, edgeTotalCount: 12000` と検索語 `'[.*+?^${}()|[\\]\\]'` / `'<script>alert(1)</script>'` を投入 | 例外 0 件・XSS 0 件・0 件案内正常表示 |
| **`U06-F04`** | `U-06` | #8 / #11 Policy Violation Guard | `CanvasDualFilterBar.test.tsx` | `layoutMode: 'docked'` および `'floating'` の双方で `rounded-full`・`h-7`・`h-8`・生 Hex/`rgba` style の残存を走査 | すべて 0 件 |
| **`U07-F01`** | `U-07` (`TimelinePerspectiveView`) | #1 / #11 Empty Title & ID Prominence | `TimelinePerspectiveView.test.tsx` | タイトル空/空白の未配置レコードやカードを含む `viewModel` を描画 | `U-15` 経由で `'無題の記録'` 表示、ID が主見出し・太字青字へ昇格しない |
| **`U07-F02`** | `U-07` | #1 / #7 Unplaced 9 Kinds & Jump Fallback | `TimelinePerspectiveView.test.tsx` | 未配置トレイの非 `fact` 項目を含む全 9 種別で「編集」および「マップで表示」を押下し、すべてコールバックが 1 回ずつ呼ばれ無反応ボタン 0 件であることを確認 | 無反応ボタン 0 件・全 9 種別 100% 発火 |
| **`U02-F01`** | `U-02` (`EntityFullEditorForm`) | #5 / #7 Invalid `U-16` Save Block | `EntityFullEditorForm.test.tsx` | `U-16` へ不正な時期（例: 自己参照 `refId === draft.refId` や逆転 `between`）を入力した状態で保存ボタンをクリック | `evaluateTemporalExpressionPickerValidation` が `isValid: false` のため `onSave` 呼出 0 回、`role="alert"` 表示、入力中ドラフト保持（`window.alert` 0 回） |
| **`U02-F02`** | `U-02` | #1 / #9 Non-Temporal Kinds & Immutable Origin | `EntityFullEditorForm.test.tsx` | `kind: 'actor'` / `'law'` では `U-16` が描画されないこと、`kind: 'evidence'` / `'message'` で原本ハッシュ・発言本文が `readOnly` のまま編集不可であること | 非時系列 2 種へ誤表示 0 件・原本不変 100% 維持 |
| **`U04-F01`** | `U-04` (`CanvasNodeCardAndOnNodeMenu`) | #1 / #11 Missing `sourceTitle` & XSS | `CanvasNodeCardAndOnNodeMenu.test.tsx` | `backlinks` に `sourceTitle: undefined` および `title: '<img src=x onerror=alert(1)>'` を投入 | 例外 0 件・XSS 0 件・`U-15` 安全表示 |
| **`U09-F01`** | `U-09` (`ClaimsMatrixPerspectiveView`) | #1 / #5 Disabled Contradiction vs Active CTA | `ClaimsMatrixPerspectiveView.test.tsx` | 片側 0 件時に無効化された「対立関係を追加」ボタンを強制クリックしても `onAddContradictionEdge` が 0 回であり、隣接起票ボタンは 44px 以上かつ 1 クリックで `onAddClaim` が 1 回発火すること | 誤発火 0 回・回復 CTA 100% 動作・`rounded-full` 0 件 |
| **`V24-F01`** | `TimelinePersonOrgView` | #1 / #6 / #7 Missing Node / Corrupt Unplaced ID | `v24UiRemediationAndPureComponents.test.tsx` | `onJumpToGraph` 未提供時、およびマップ未配置項目クリック・存在しない仮 ID クリック時に、無反応や未処理例外にならず編集窓フォールバックまたは安全通知へ到達すること | 未処理例外 0 件・サイレント無反応 0 件 |
| **`V24-F02`** | `BacklinkInspectorPanel` | #4 / #9 Deleted `CTX-` & Duplicate Refs | `v24UiRemediationAndPureComponents.test.tsx` | `softDeleted: true` の `CTX-DEL` と、同一対象を重複参照する `CTX-001` を混在させて描画 | `CTX-DEL` が 1 件も表示されず、`CTX-001` が安全に重複整理・44px ボタンで表示 |
| **`V24-F03`** | `ModelessWindowContext` | #11 Legacy Tab ID Regression | `v24UiRemediationAndPureComponents.test.tsx` | ソースコードおよび実行経路の双方で `'ai-pseudo'` が 1 件も発火・残存しないこと | `'ai-pseudo'` 0 件 |
| **`V24-F04`** | `ModelessWindowForms`（全 8 クイックフォーム） | #5 / #6 Invalid `U-16` & Store Error Rollback | `v24UiRemediationAndPureComponents.test.tsx` | クイック登録フォームで `U-16` に逆転 `between` を設定して送信 → ストア登録アクション呼出 0 回＆入力値保持。さらにストアが `ok: false` を返した場合もエラー表示＆ドラフト保持 | 不正データ永続化 0 件・失敗時データ消失 0 件 |
| **`V24-F05`** | `NodeGraphView` | #7 Hardcoded 8-Kind Regression Guard | `v24UiRemediationAndPureComponents.test.tsx` | `NodeGraphView.tsx` 内に独自ハードコード `FILTER_NODE_KIND_OPTIONS` が 0 件であり、ドッキング時にも `CTX-`/`DOC-`/`MSG-` を非表示にすると対象ノードが確実にキャンバスから除外されること | ハードコード配列 0 件・3 種別実フィルタ動作 |
| **`V24-F06`** | `App` / `AppShell` / `LandingPage` | #1 / #11 Theme Sync & Dead Props Guard | `v24UiRemediationAndPureComponents.test.tsx` | 解錠後 `<LandingPage>` で `darkMode: true` ⇔ `false` 切替時に未定義例外ゼロ・テーマ同期、`Cmd+K` で実名（仮名 ON 時）がサジェスト結果へ漏洩しないこと、旧死蔵 Props 0 件 | テーマ断絶 0 件・実名漏洩 0 件・死蔵 Props 0 件 |
| **`V24-F07`** | 横断全画面（`src/components/**`） | #9 / #11 Stale Copy & Soft-Deleted Anchors | `v24UiRemediationAndPureComponents.test.tsx` | `softDeleted: true` エンティティが `U-16` アンカー収集から除外されること、および `src/components/**` 全体で旧コピー（「全 10 種」「6 粒度」「7 大気づき」）・`window.alert`/`confirm`/`open` が 0 件であること | 論理削除混入 0 件・旧コピー 0 件・禁止ブラウザ API 0 件 |

---

### 8. Risk Assessment（Mutation Testing 観点による設計漏れ自己レビュー）

以下の主要欠陥ミュータント（ありがちな実装ミス）が Phase 4A + 4B のテスト群で確実に殺傷されることを監査確認済み：

1. **`U-15` 空タイトル ID 昇格ミュータント**（`title.trim() || entityId` としてしまうミス）→ **`U15-F01`**・**`U07-F01`** で確実に殺傷。
2. **`U-16` 自己参照チェック抜けミュータント**（`anchorOptions` の表示だけ除外して `evaluateTemporalExpressionPickerValidation` のチェックを忘れる、またはトリム漏れ）→ **`U16-F03`** で確実に殺傷。
3. **`U-16` 暦日 5 精度ハードコード戻しミュータント**（`CALENDAR_DATE_PRECISIONS` フィルタせず直書き `<option>` に戻す）→ **`U16-C01`**・**`U16-C03`** および Phase 4C 層 4 静的ガードで殺傷。
4. **`U-16` アンカー検索時の選択値消失ミュータント**（検索フィルタで選択中 `bound.refId` を落として `<select>` の値が先頭へ勝手に書き換わるバグ）→ **`U16-C06`**・**`U16-F04`** で確実に殺傷。
5. **`U-02` 保存抑止忘れミュータント**（`U-16` にエラー表示しつつ保存ボタンで不正値をそのまま `onSave` へ流してしまうミス）→ **`U02-F01`** で確実に殺傷。
6. **`U-06` 案 A 実効カウント誤算ミュータント**（`showActorNodes: false` なのに `11/11` と表示、あるいは `actor` チップが押せてしまうミス）→ **`U06-C03`**・**`U06-F02`** で確実に殺傷。
7. **`U-06` 展開パネル排他漏れ・Esc 無反応ミュータント**（ノードと関係線の 2 パネルが重なって同時展開する、または Esc で閉じないミス）→ **`U06-F01`** で確実に殺傷。
8. **`TimelinePersonOrgView` 未配置編集 `payload` 一部種別漏れミュータント**（`EVT` だけ直して `CTX`/`DDL`/`DOC` 等 8 種別がエラーのまま残るミス）→ 全 9 種別を網羅する **`V24-C01`**・**`U07-C02`** で確実に殺傷。
9. **`TimelinePersonOrgView` 固有機能巻き添え削除ミュータント**（重複フィード撤廃時に法的期限パネルや組織図出力・口座メモまで消してしまうミス）→ **`V24-C02`** で確実に殺傷。
10. **`ModelessWindowForms` 一部クイックフォーム `U-16` 組み込み漏れミュータント**（8 フォーム中 3〜4 フォームだけ対応して残りを旧入力のまま放置するミス）→ 全 8 フォーム全数検証の **`V24-C06`**・**`V24-F04`** で確実に殺傷。
11. **`BacklinkInspectorPanel` `softDeleted` `CTX-` 混入ミュータント**（`activeCase.contexts` を `.filter(c => !c.softDeleted)` せず収集するミス）→ **`V24-F02`** で確実に殺傷。
12. **`U-09` 双方 0 件時の片側 CTA のみ表示ミュータント**（`if (self === 0) ... else if (opp === 0)` として双方 0 件時に相手方起票ボタンが消えるミス）→ **`U09-C01`** で確実に殺傷。

- **Phase 4B 完了ゲート判定**: 11 項目エッジケースチェックリスト全項目網羅・Black-Box Falsification 26 ケース・Mutation 自己レビュー 12 パターン確定 → 独立フェーズ **Phase 4C（UX/UI 検証テスト＆チェックリスト設計）** へ進行。

---

## Stage B-2（Phase 4C: UX/UI 検証テスト＆チェックリスト設計）: 全画面 UI 網羅＆UX 検証

> **担当ペルソナ**: UX/UI 品質検証アーキテクト  
> **入力正本**: `docs/UX_UI_SPEC.md v2.0` ＋ `docs/changes/CHANGE-v2.4-ui-remediation-and-pure-components-ux-ui.md`（全 6 UX ジャーニー・全 42+2 画面影響インベントリ・7 入口導線対称性・8 状態マトリクス） ＋ Phase 2 確定済 `U-xx` IF 定義書（`U-15`, `U-16`, `U-06`, `U-07`, `U-02`, `U-04`, `U-09`）  
> **編集境界**: テスト設計書（`G-08`）のみを追記し、`*.test.ts(x)` およびプロダクションコードは一切編集しない。代表画面サンプリングを禁止し、対象 17 親コンテナ＋純粋部品 7 件＋全 44 行インベントリを 1 行残らず網羅する。

### 9. Automated UX/UI Test Matrix（Phase 5 Red でコード化する 4 層自動テスト仕様）

#### 9.1 層 1：純粋 UI 部品（`U-xx`）単体 DOM ＆ 8 状態マトリクス網羅テスト（7 部品・全 8 状態）

| Case ID | 対象純粋部品 | 配置予定テストファイル | 検証対象 8 状態マトリクス ＆ 契約要点 |
| :--- | :--- | :--- | :--- |
| **`UXL1-01`** | `U-15` (`HumanFirstEntityTitle`) | `HumanFirstEntityTitle.test.tsx` | Normal（3 `displayMode`） / Empty（`title` 空→`'無題の記録'`・`entityId` 空→要素非描画） / Large（200 文字省略） / Error（XSS 文字列エスケープ） / Disabled 親内コントラスト / Pseudonym ON / テーマトークン（生 Hex 0 件・ゼロピル） / 375px `min-w-0` |
| **`UXL1-02`** | `U-16` (`UnifiedTemporalExpressionPicker`) | `UnifiedTemporalExpressionPicker.test.tsx` | Normal（全 10 種・ハイブリッド境界・即時プレビュー） / Empty（候補 0 件案内＋暦日利用可） / Large（150 件＋検索・選択値保持） / Error（不正暦日・自己参照・逆転・`role="alert"`） / Disabled（全入力ロック） / Pseudonym ON（仮名候補＋プレビュー） / テーマトークン＋19px 折返し / 44px＋キーボード |
| **`UXL1-03`** | `U-06` (`CanvasDualFilterBar`) | `CanvasDualFilterBar.test.tsx` | Normal（`docked` 展開パネル全 11 ノード×全 12 エッジ＆`floating` 2 行常時展開・案 A 実効数） / Empty（0/0 表示・解除 CTA） / Large（多件数＋内部スクロール） / Error（正規表現記号・XSS 検索安全） / Disabled（案 A `actor` チップ・既定時リセット無効） / Pseudonym ON / テーマ＋z-index 実在キー（`20`/`55`） / 44px・Esc 閉・ゼロピル |
| **`UXL1-04`** | `U-07` (`TimelinePerspectiveView`) | `TimelinePerspectiveView.test.tsx` | Normal（必須 5 Props 結線・選択ハイライト・全 9 種未配置編集＆相対時期設定） / Empty（有日付 0 件非空白案内） / Large（多カード＆トレイ） / Error（空タイトル `U-15` 安全フォールバック） / Disabled / Pseudonym ON / テーマ＋ゼロピル / 44px |
| **`UXL1-05`** | `U-02` (`EntityFullEditorForm`) | `EntityFullEditorForm.test.tsx` | Normal（時系列 9 種 `U-16` 委譲・`U-15` ヘッダー・`fact` 暦日同期） / Empty（任意候補省略時フォールバック） / Large / Error（`U-16` 不正時保存抑止＋ドラフト保持） / Disabled（`isSaving: true` で `U-16` 連動ロック） / Pseudonym ON / 原本不変（`E-`/`MSG-`） / 44px |
| **`UXL1-06`** | `U-04` (`CanvasNodeCardAndOnNodeMenu`) | `CanvasNodeCardAndOnNodeMenu.test.tsx` | Normal（カード `compact`＋詳細窓 `stacked`＋逆引き `inline` の `U-15` 統一） / Empty（`sourceTitle` 未指定時安全表示） / Large / Error（XSS エスケープ） / Pseudonym ON / ゼロピル・テーマトークン |
| **`UXL1-07`** | `U-09` (`ClaimsMatrixPerspectiveView`) | `ClaimsMatrixPerspectiveView.test.tsx` | Normal（双方 1 件以上時対立追加有効・`U-15` 見出し） / Empty（0/0・0/1・1/0 で対立ボタン無効理由＋不足側 44px 起票 CTA 隣接発火 `onAddClaim`） / Large / Error / Disabled / Pseudonym ON / 44px・ゼロピル |

#### 9.2 層 2：全対象親コンテナ 17 件 実配線・描画テスト（代表サンプリング禁止・17/17 全数網羅）

> 配置予定テストファイル: `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`

| Case ID | 親コンテナ（インベントリ `#`） | 実 DOM 描画 ＆ 配線検証内容（1 画面も省略しない） |
| :--- | :--- | :--- |
| **`UXL2-01`** | `src/App.tsx` (`#0`) | 解錠後 `overview` タブで `<LandingPage>` へ `darkMode` / `onToggleDarkMode` が渡され切替で同期すること。`<AppShell>` へ死蔵 3 Props を渡していないこと。 |
| **`UXL2-02`** | `src/components/AppShell.tsx` (`#1`) | `Cmd+K` 横断検索結果が `U-15`（タイトル最優先・控えめ ID）で描画されつつ ID 直接入力（`'EVT-001'`）でヒットすること。旧コピー「全 10 種」0 件。未使用死蔵 Props（`_onOpenHelp` / `_onSendToAiConsultant` / `_onOpenAiConsultant`）0 件。 |
| **`UXL2-03`** | `src/components/NodeGraphView.tsx` (`#2`) | ① ドッキング／フロート双方で `U-06` が描画され全 11 ノード（`CTX`/`DOC`/`MSG` 含）・全 12 エッジフィルタが動作・切替で状態保持（独自 8 種ハードコード 0 件）。② ドッキングバーに `h-7`/`h-8` なし・44px 準拠。③ ドロワー一覧・窓タイトルが `U-15`/タイトル優先。④ `U-07` 必須 5 Props 結線 ＆ `U-09` 片側 0 件起票 CTA → `claim-editor` 起動。 |
| **`UXL2-04`** | `src/components/EvidenceWorkspaceView.tsx` (`#3`) | 原本証跡・文書・チャット一覧＆詳細見出しの 9 箇所が `U-15` タイトル最優先・控えめ ID 化（原本 SHA ハッシュ監査・サブアンカー引用表記の例外維持）。旧コピー「全 10 種」0 件。 |
| **`UXL2-05`** | `src/components/TimelinePersonOrgView.tsx` (`#4`) | ① 未配置トレイ全 9 種「編集」クリックで正規 `payload: { editingEntityKind, editingEntityRefId }` 付 `openWindow` 発火。② `U-07` へ必須 5 Props 全結線（選択ハイライト・未マップ時編集窓フォールバック）。③ 重複レガシー統合タイムライン一覧 0 件（`U-07` 単一正本）。④ 法的期限 `DDL-` 専用パネル・人物ドシエ/口座メモ・組織図 `U-08` 4 形式出力＆関係追加が全動作。⑤ `U-15` 統一＋旧コピー「6 粒度」0 件。 |
| **`UXL2-06`** | `src/components/PaymentsLedgerView.tsx` (`#5`) | 入出金（`TX-`）・契約（`AGR-`）・充当一覧の 6 箇所が `U-15` タイトル最優先・控えめ ID 化され太字青字 ID 先行強調 0 件。 |
| **`UXL2-07`** | `src/components/AiAndLawView.tsx` (`#6`) | 旧コピー「7 大気づき」0 件（「BYO-AI 9 種分析モード」へ統一）。関連表示の ID 強調残存があれば `U-15` 化済。 |
| **`UXL2-08`** | `src/components/OutputAndShareView.tsx` (`#7`) | 一覧・選択 UI の 5 箇所が `U-15` 化済。法廷提出用甲/乙号証番号および書面出力本文の法務例外境界は 100% 維持。 |
| **`UXL2-09`** | `src/components/CrossScopeManagementHub.tsx` (`#8`) | 5 領域 2 ペイン一覧の 4 箇所が `U-15` タイトル／名称最優先へ統一。 |
| **`UXL2-10`** | `src/components/LibrarySettingsGuideView.tsx` (`#9`) | ゴミ箱一覧等の人間向け見出し 5 箇所が `U-15` 化済（SHA ハッシュ監査例外維持）。旧コピー「全 10 種」0 件。 |
| **`UXL2-11`** | `src/components/LandingPage.tsx` (`#12`) | `embedded-guide-document` モードで `darkMode: true` / `false` のテーマクラスが確実に反映され、`onToggleDarkMode` クリックで親状態へ通知されること。 |
| **`UXL2-12`** | `src/components/ShareGuestViewer.tsx` (`#14`) | ゲスト閲覧画面の 2 箇所が `U-15` タイトル最優先・控えめ ID 化済（仮名表示維持）。 |
| **`UXL2-13`** | `src/components/BuiltInUserGuide.tsx` (`#15`) | 旧コピー「全 10 種」「7 大気づき」0 件（「全 11 種」「9 種分析モード」へ統一）。 |
| **`UXL2-14`** | `src/components/HelpPage.tsx` (`#16`) | 旧コピー「全 10 種」「6 粒度」「7 大気づき」0 件（最新正本表記統一）。 |
| **`UXL2-15`** | `src/components/BacklinkInspectorPanel.tsx` (`#19`) | ① `activeCase.contexts`（`CTX-`・論理削除除外）を含む全 11 種別＋エッジを収集表示。② 各参照行を `U-15` 描画。③ ジャンプボタン `min-h-[44px] min-w-[44px]` かつクリック遷移成功。 |
| **`UXL2-16`** | `src/components/modeless/ModelessWindowForms.tsx` (`#22`) | **全 8 クイック登録フォーム**（① `EventQuickRecordForm`, ② `ContextQuickRecordForm`, ③ `DeadlineQuickRecordForm`, ④ `ClaimEditorForm`, ⑤ `EvidenceQuickIngestForm`, ⑥ `DocQuickCreateForm`, ⑦ `AgreementQuickRegisterForm`, ⑧ `TransactionQuickRecordForm`）**すべて** で `U-16` が描画・入力・保存連携（`temporalExpression`＋時系列エッジ同期）され、かつフォーム見出し・コンパクト窓（`node-detail`/`node-connections`/`existing-entity-place`）が `U-15` / タイトル最優先であること。 |
| **`UXL2-17`** | `src/components/modeless/ModelessWindowContext.tsx` (`#23`) | 旧タブ ID `'ai-pseudo'` が 0 件であり、仮名管理遷移時に現行ビュー ID `'cross-pseudonyms'` が確実に通知されること。 |

#### 9.3 層 3：UX ジャーニー貫通テスト（`UXJ-01〜UXJ-06` 全 6 フロー）

> 配置予定テストファイル: `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`

| Case ID | ジャーニー ID | エンドツーエンド操作シーケンス検証 |
| :--- | :---: | :--- |
| **`UXL3-01`** | **`UXJ-01`** | サイドバー時系列を開く → 重複レガシー一覧なし確認 → カード選択ハイライト → 未配置トレイ編集クリック → プリフィル済 `U-02` 起動 → 法的期限パネル登録/完了操作まで一連完遂（仮名 ON 検証含む） |
| **`UXL3-02`** | **`UXJ-02`** | 関係マップ上部ドッキング `U-06` で検索＆「ノード種別(10/11)」展開 → `CTX-` / `DOC-` / `MSG-` 切替＆「関係線(12/12)」切替 → フロート切替＆再ドッキングで選択状態 100% 保持 → 0 件時「すべて解除」で回復 |
| **`UXL3-03`** | **`UXJ-03`** | クイック登録フォーム（例: `EventQuickRecordForm` & `ContextQuickRecordForm`）で `U-16` により `between`（暦日×記録ハイブリッド）を指定 → 逆転入力時はインラインエラー抑止 → 正常値で保存 → `U-02` 完全編集で同一 `U-16` 初期値復元＆変更可能 |
| **`UXL3-04`** | **`UXJ-04`** | `Cmd+K`（ID 直接入力ヒット＋`U-15` 表示）→ バックリンクパネル（`CTX-` 含む全 11 種・`U-15` 表示・44px ボタン）→ 1 タップ遷移まで途切れず完遂 |
| **`UXL3-05`** | **`UXJ-05`** | `U-09` 争点マトリクスで相手方 0 件状態確認 → 「対立関係を追加」無効理由確認 → 隣接「相手方の主張を起票」44px ボタンクリック → `claim-editor` 起動 → 相手方追加後に対立追加解禁 |
| **`UXL3-06`** | **`UXJ-06`** | 解錠後 `overview` の組み込み `<LandingPage>` 表示中にシェル側ダークモード切替 → LP 側ダーククラス即時同期 ＆ LP 側トグルからシェルへ逆同期 |

#### 9.4 層 4：横断 UI ルール機械スキャン仕様（`src/components/**` 対象 `grep` / 静的テストガード）

> 配置予定テストファイル: `src/components/ui/__tests__/v24UiRemediationAndPureComponents.test.tsx`（`Phase 6` 実装完了時の全数 `grep` 監査＋`Phase 9` 自動テスト常設化）

| Rule ID | 検査対象範囲 | 検出正規表現パターン | 期待ヒット数 | 正当例外の判定基準（ホワイトリスト） |
| :--- | :--- | :--- | :---: | :--- |
| **`UXL4-01`** | `src/components/**/*.{ts,tsx}`（テスト除外） | `全\s*10\s*種\|6\s*粒度\|7\s*大気づき` | **0 件** | 例外なし（旧仕様コピー全面禁止） |
| **`UXL4-02`** | `src/components/**/*.{ts,tsx}`（テスト除外） | `['"]ai-pseudo['"]` | **0 件** | 例外なし（旧タブ ID 全面禁止） |
| **`UXL4-03`** | `src/components/NodeGraphView.tsx` | `FILTER_NODE_KIND_OPTIONS` | **0 件** | 例外なし（`U-06` 単一正本化） |
| **`UXL4-04`** | `src/components/pure/{HumanFirstEntityTitle,UnifiedTemporalExpressionPicker,CanvasDualFilterBar}.tsx` | `rounded-full\|\bh-[78]\b\|#[0-9a-fA-F]{3,8}\|rgba\(` | **0 件** | 例外なし（ゼロピル・44px・テーマトークン厳守） |
| **`UXL4-05`** | `src/components/AppShell.tsx`, `src/App.tsx` | `_onOpenHelp\|_onSendToAiConsultant\|_onOpenAiConsultant` | **0 件** | 例外なし（未使用死蔵 Props 撤廃） |
| **`UXL4-06`** | `src/components/BacklinkInspectorPanel.tsx` | `min-h-\[36px\]\|min-w-\[36px\]` | **0 件** | 例外なし（44px 基準準拠） |
| **`UXL4-07`** | `src/components/pure/{HumanFirstEntityTitle,UnifiedTemporalExpressionPicker}.tsx` | `window\.\|document\.\|Date\.now\b\|new Date\(\)\|useVault\|useModeless` | **0 件** | 例外なし（純粋 UI 部品層不変条件） |
| **`UXL4-08`** | 対象 13 画面の人間向け見出し・行コンポーネント（`AppShell`, `NodeGraphView`, `TimelinePersonOrgView`, `EvidenceWorkspaceView`, `PaymentsLedgerView`, `OutputAndShareView`, `CrossScopeManagementHub`, `LibrarySettingsGuideView`, `ShareGuestViewer`, `BacklinkInspectorPanel`, `ModelessWindowForms`, `U-02`, `U-04`, `U-07`, `U-09`） | `font-mono[^"'\n]*(font-bold\|font-semibold\|text-brand\|text-blue\|text-indigo)`（エンティティ ID 変数と同一要素上の太字/ブランド色強調） | **0 件**（例外領域除く） | **正当例外**: ① 原本 SHA-256/512 ハッシュ値監査表示、② ゴミ箱完全消去確認モーダル（`TrashPermanentDeleteModal.tsx`）、③ 法廷提出用の甲/乙号証番号および書面出力プレビュー本文、④ AI ツール引数デバッグ・Markdown サブアンカー引用入力例（`[E-001#p3]`）。 |

---

### 10. UX/UI 検収チェックリスト（Phase 7 攻撃 ＆ Phase 10 最終検収の公式採点表）

> **採点規則（厳守）**: `Phase 10（検収）` では本チェックリストの **全 44 行（`#0` + `#1〜#41` + `新1` + `新2`）および横断品質 10 項目（`UXQ-01〜10`）を 1 行ずつ個別照合** する（要約合否禁止・1 画面でも漏れがあれば即 NG 差戻）。

#### 10.1 Phase 0C 全画面 UI 影響全数インベントリ 1 対 1 検収表（全 44 行）

| # | ファイルパス | 区分 | 期待 UI / 導線 / 除外維持基準 | 主検証手段（テスト ID / grep / 監査） | Phase 10 判定 |
| :-: | :--- | :---: | :--- | :--- | :---: |
| 0 | `src/App.tsx` | 対象 | 解錠後 `<LandingPage>` へ `darkMode`/`onToggleDarkMode` 結線・`AppShell` 死蔵 Props 除去 | `UXL2-01`, `UXL3-06`, `UXL4-05`, `V24-C07` | [x] |
| 1 | `src/components/AppShell.tsx` | 対象 | `Cmd+K` 結果 `U-15` 化（ID 直接検索維持）・「全 11 種」統一・死蔵 3 Props 削除 | `UXL2-02`, `UXL3-04`, `UXL4-01`, `UXL4-05`, `UXL4-08` | [x] |
| 2 | `src/components/NodeGraphView.tsx` | 対象 | `FILTER_NODE_KIND_OPTIONS` 全廃＆`U-06` 統合・ドッキング 44px 化・ドロワー/窓 `U-15` 化・`U-07` 必須 5 Props 結線・`U-09` 起票結線 | `UXL2-03`, `UXL3-02`, `UXL3-05`, `UXL4-03`, `UXL4-08`, `V24-C05`, `V24-F05` | [x] |
| 3 | `src/components/EvidenceWorkspaceView.tsx` | 対象 | 9 箇所 `U-15` 化（SHA/サブアンカー例外維持）・「全 11 種」統一 | `UXL2-04`, `UXL4-01`, `UXL4-08`, `V24-C08` | [x] |
| 4 | `src/components/TimelinePersonOrgView.tsx` | 対象 | 未配置全 9 種編集 `payload` 正常化・`U-07` 必須 5 Props 結線＆未マップ編集フォールバック・重複レガシー一覧撤廃・固有機能（期限/ドシエ・口座メモ/組織図 4 出力）100% 維持・9 箇所 `U-15` 化・旧「6 粒度」0 件 | `UXL2-05`, `UXL3-01`, `UXL4-01`, `UXL4-08`, `V24-C01`, `V24-C02`, `V24-F01` | [x] |
| 5 | `src/components/PaymentsLedgerView.tsx` | 対象 | 入出金/契約/充当 6 箇所 `U-15` 化 | `UXL2-06`, `UXL4-08`, `V24-C08` | [x] |
| 6 | `src/components/AiAndLawView.tsx` | 対象 | 旧「7 大気づき」→「9 種分析モード」統一・ID 強調残存 0 件 | `UXL2-07`, `UXL4-01`, `V24-C08` | [x] |
| 7 | `src/components/OutputAndShareView.tsx` | 対象 | 画面一覧/選択 5 箇所 `U-15` 化（法廷甲/乙号証例外維持） | `UXL2-08`, `UXL4-08`, `V24-C08` | [x] |
| 8 | `src/components/CrossScopeManagementHub.tsx` | 対象 | 5 領域一覧 4 箇所 `U-15` 化 | `UXL2-09`, `UXL4-08`, `V24-C08` | [x] |
| 9 | `src/components/LibrarySettingsGuideView.tsx` | 対象 | ゴミ箱等 5 箇所 `U-15` 化（SHA 監査例外維持）・「全 11 種」統一 | `UXL2-10`, `UXL4-01`, `UXL4-08`, `V24-C08` | [x] |
| 10 | `src/components/AiConsultantPanel.tsx` | 対象外 | 退行ゼロ・AI ツール機械 ID 例外維持・旧コピー 0 件確認 | `UXL4-01` + 既存テスト全緑 | [x] |
| 11 | `src/components/AiConsultantLogViewer.tsx` | 対象外 | 退行ゼロ・旧コピー 0 件確認 | `UXL4-01` + 既存テスト全緑 | [x] |
| 12 | `src/components/LandingPage.tsx` | 対象 | 組み込み LP の `darkMode` / `onToggleDarkMode` 完全同期 | `UXL2-11`, `UXL3-06`, `V24-C07`, `V24-F06` | [x] |
| 13 | `src/components/VaultGateScreen.tsx` | 対象外 | 退行ゼロ・旧コピー 0 件確認 | `UXL4-01` + 既存テスト全緑 | [x] |
| 14 | `src/components/ShareGuestViewer.tsx` | 対象 | ゲスト閲覧 2 箇所 `U-15` 化（仮名保護維持） | `UXL2-12`, `UXL4-08`, `V24-C08` | [x] |
| 15 | `src/components/BuiltInUserGuide.tsx` | 対象 | 「全 11 種」「9 種分析モード」へ旧コピー完全修正 | `UXL2-13`, `UXL4-01`, `V24-C08` | [x] |
| 16 | `src/components/HelpPage.tsx` | 対象 | 旧コピー（「全 10 種」「6 粒度」「7 大気づき」）0 件統一 | `UXL2-14`, `UXL4-01`, `V24-C08` | [x] |
| 17 | `src/components/TrashPermanentDeleteModal.tsx` | 対象外 | 監査用 ID 現物確認例外維持・退行ゼロ | 既存テスト全緑＋目視コード確認 | [x] |
| 18 | `src/components/WorkspaceDeepCopyModal.tsx` | 対象外 | 退行ゼロ・旧コピー 0 件確認 | `UXL4-01` + 既存テスト全緑 | [x] |
| 19 | `src/components/BacklinkInspectorPanel.tsx` | 対象 | `CTX-` 収集追加（論理削除除外）・`U-15` 化・44px タッチ領域是正 | `UXL2-15`, `UXL3-04`, `UXL4-06`, `UXL4-08`, `V24-C03`, `V24-F02` | [x] |
| 20 | `src/components/PwaInstallControl.tsx` | 対象外 | 退行ゼロ | 既存テスト全緑 | [x] |
| 21 | `src/components/WorkspaceSkeleton.tsx` | 対象外 | 退行ゼロ | 既存テスト全緑 | [x] |
| 22 | `src/components/modeless/ModelessWindowForms.tsx` | 対象 | 全 8 クイック登録フォームへの `U-16` 組み込み＆永続/エッジ同期・見出し/コンパクト窓 `U-15` 化 | `UXL2-16`, `UXL3-03`, `UXL4-08`, `V24-C06`, `V24-F04` | [x] |
| 23 | `src/components/modeless/ModelessWindowContext.tsx` | 対象 | `'ai-pseudo'` 全廃→`'cross-pseudonyms'` 正規遷移 | `UXL2-17`, `UXL4-02`, `V24-C04`, `V24-F03` | [x] |
| 24 | `src/components/modeless/ModelessWindowFrame.tsx` | 対象外 | 退行ゼロ | 既存テスト全緑 | [x] |
| 25 | `src/components/modeless/ModelessWindowHost.tsx` | 対象外 | 退行ゼロ | 既存テスト全緑 | [x] |
| 26 | `src/components/pure/CreateWorkspaceModal.tsx` (`U-01`) | 対象外 | 退行ゼロ | `CreateWorkspaceModal.test.tsx` 全緑 | [x] |
| 27 | `src/components/pure/EntityFullEditorForm.tsx` (`U-02`) | 対象 | `U-16` 委譲統合＋保存前検証ガード＋`fact` 暦日同期・ヘッダー `U-15` 化 | `UXL1-05`, `U02-C01〜03`, `U02-F01〜02` | [x] |
| 28 | `src/components/pure/GraphEdgeEditorForm.tsx` (`U-03`) | 対象外 | 退行ゼロ・ID 強調残存 0 件確認 | `GraphEdgeEditorForm.test.tsx` + `UXL4-08` | [x] |
| 29 | `src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx` (`U-04`) | 対象 | カード/詳細窓/逆引きの `U-15` 統一委譲 | `UXL1-06`, `U04-C01`, `U04-F01` | [x] |
| 30 | `src/components/pure/MultiEdgeSvgLayer.tsx` (`U-05`) | 対象外 | 退行ゼロ | `MultiEdgeSvgLayer.test.tsx` 全緑 | [x] |
| 31 | `src/components/pure/CanvasDualFilterBar.tsx` (`U-06`) | 対象 | 必須 `layoutMode` 導入・ドッキング省スペース展開パネル（全 11 ノード×全 12 エッジ・案 A 実効数・Esc 閉・44px・ゼロピル・実在 z-index）＆フロート単一正本化 | `UXL1-03`, `U06-C01〜05`, `U06-F01〜04`, `UXL4-04` | [x] |
| 32 | `src/components/pure/TimelinePerspectiveView.tsx` (`U-07`) | 対象 | 5 Props 必須化（`selectedNodeId` / `onSelectItem` / `temporalAnchorOptions` / `onAddDeadline` / `onSetTemporalExpression`）・`U-15` 統一 | `UXL1-04`, `U07-C01〜03`, `U07-F01〜02` | [x] |
| 33 | `src/components/pure/ActorRelationPerspectiveView.tsx` (`U-08`) | 対象外 | 退行ゼロ・4 形式出力維持 | `ActorRelationPerspectiveView.test.tsx` 全緑 | [x] |
| 34 | `src/components/pure/ClaimsMatrixPerspectiveView.tsx` (`U-09`) | 対象 | 片側 0 件時「対立関係を追加」無効理由＋不足側 44px 起票 CTA（`onAddClaim` 発火）・`U-15` 統一 | `UXL1-07`, `U09-C01〜02`, `U09-F01` | [x] |
| 35 | `src/components/pure/EgovCachedLawsPanel.tsx` (`U-10`) | 対象外 | 退行ゼロ | `EgovCachedLawsPanel.test.tsx` 全緑 | [x] |
| 36 | `src/components/pure/UnifiedModelessWindowFrame.tsx` (`U-11`) | 対象外 | 退行ゼロ | `UnifiedModelessWindowFrame.test.tsx` 全緑 | [x] |
| 37 | `src/components/pure/AiProposalBatchQueueView.tsx` (`U-12`) | 対象外 | 退行ゼロ | `AiProposalBatchQueueView.test.tsx` 全緑 | [x] |
| 38 | `src/components/pure/AiComposerSettingsBar.tsx` (`U-13`) | 対象外 | 退行ゼロ | `AiComposerSettingsBar.test.tsx` 全緑 | [x] |
| 39 | `src/components/pure/UnifiedInteractiveCanvasViewport.tsx` (`U-14`) | 対象外 | 退行ゼロ | `UnifiedInteractiveCanvasViewport.test.tsx` 全緑 | [x] |
| 40 | `src/components/ui/SafeMarkdownContent.tsx` | 対象外 | 退行ゼロ | 既存テスト全緑 | [x] |
| 41 | `src/components/ui/MaskedSecretInput.tsx` | 対象外 | 退行ゼロ | `MaskedSecretInput.test.tsx` 全緑 | [x] |
| **新1** | `src/components/pure/HumanFirstEntityTitle.tsx` (`U-15`) | 対象（新規） | 全 5 必須 Props・タイトル最優先・空時 `'無題の記録'`・極小控えめ ID・ゼロピル・純粋性 100% | `UXL1-01`, `U15-C01〜04`, `U15-F01〜03`, `UXL4-04`, `UXL4-07` | [x] |
| **新2** | `src/components/pure/UnifiedTemporalExpressionPicker.tsx` (`U-16`) | 対象（新規） | 全 9 必須 Props・全 10 種切替・ハイブリッド端点・`CALENDAR_DATE_PRECISIONS` フィルタ導出・決定論 `defaultBound`・アンカー検索時選択値保持・`evaluateTemporalExpressionPickerValidation`・44px・ゼロピル・純粋性 100% | `UXL1-02`, `U16-C01〜07`, `U16-F01〜06`, `UXL4-04`, `UXL4-07` | [x] |

#### 10.2 横断品質・状態マトリクス・法務/セキュリティ最終確認項目（`UXQ-01〜UXQ-10`）

| Check ID | 確認観点 | 合格基準 | Phase 10 判定 |
| :---: | :--- | :--- | :---: |
| **`UXQ-01`** | 全 8 状態マトリクス網羅 | Normal / Empty / Large / Error / Disabled / Pseudonym ON / Light-Dark+14-16-19px / Mobile 375px+Keyboard すべて破綻ゼロ | [x] |
| **`UXQ-02`** | ライブ仮名 5 大実名漏洩ガード | `U-15`/`U-16`/`U-06`/`U-07`/`U-09`/`Backlink`/`Cmd+K`/全 8 クイック登録フォームで実名漏洩 0 件（`V24-C09`） | [x] |
| **`UXQ-03`** | 情報優先順位（`UX-01 / REQ-174`） | タイトル第 1・種別/時期第 2・極小低コントラスト ID 後置第 3。例外 4 境界（SHA/完全消去/法廷号証/AI ツール＆ID 検索）完全維持 | [x] |
| **`UXQ-04`** | 文言一貫性（`GAP-13`） | `src/components/**` 全体で「全 10 種」「6 粒度」「7 大気づき」0 件（`UXL4-01`） | [x] |
| **`UXQ-05`** | タッチ領域 44px ＆ モバイル制約 | ドッキングコマンド/フィルタバー・`Backlink`・`U-16`・`U-09` 隣接 CTA すべて `min-h-[44px]`、375px 横はみ出しゼロ | [x] |
| **`UXQ-06`** | ゼロピル規律 ＆ テーマトークン | 新設・改修箇所で `rounded-full` 乱立 0 件・生 Hex/`rgba` 直書き 0 件・ライト/ダーク両対応 | [x] |
| **`UXQ-07`** | 禁止ブラウザ API ＆ XSS 防御 | `window.alert`/`confirm`/`open`/`dangerouslySetInnerHTML` 新規導入 0 件・XSS 文字列安全エスケープ | [x] |
| **`UXQ-08`** | 既存機能非削除制約 | 全 22 統合ビュー・全 27 モーダレス窓・法的期限専用パネル・人物ドシエ/口座メモ・組織図 4 形式出力・原本不変（`E-`/`MSG-`）100% 維持 | [x] |
| **`UXQ-09`** | 純粋 UI 部品層アーキテクチャ規律 | `U-15`/`U-16` 含む全 `U-01〜U-16` が `npm run lint:arch` 0 エラー（Store/Adapter/暗黙時刻ゼロ・必須 Props 厳守） | [x] |
| **`UXQ-10`** | 機械検証 4 大ゲート全通過 | `npm run format:check` / `npm run lint`（型・Biome・Firestore Rules・アーキガード） / `npm run test` / `npm run build` すべてエラー 0 件 | [x] |

- **Phase 4C 完了ゲート判定**: 4 層自動 UX/UI テストマトリクス（層 1: 7 部品×8 状態 / 層 2: 対象 17 親コンテナ全数 / 層 3: 6 UX ジャーニー / 層 4: 8 種機械スキャン仕様）＋ Phase 0C 全 44 行 1 対 1 検収チェックリスト＋横断品質 10 項目を確定完了 → **ハイブリッド停止①（`Phase 4C` 完了 → `Phase 5` 開始前・必須モデル選定確認ゲート）** へ遷移。

---

## Stage D（Phase 7: White-Box Falsification）: 実装コード＆親コンテナ配線敵対的破壊テスト

> **実施原則**: Read White-Box, Assert Black-Box（Green 実装コードおよび全 17 親コンテナの実配線を精読し、実装内部の構造へ依存せず公開契約・DOM 出力・配線不変条件に対して敵対的テストを追加。プロダクションコード編集禁止）。

| Case ID | 攻撃対象 | 精読で特定した分岐死角・脆弱点 | 追加テストファイル | 結果 |
| :---: | :--- | :--- | :--- | :---: |
| **`WB-01`** | `U-15` (`HumanFirstEntityTitle`) | 全角空白（`\u3000`）混入タイトルでの `entityId` 主見出し昇格抜け・空白 `entityId` 時の空 span 描画 | `HumanFirstEntityTitle.test.tsx` | Pass |
| **`WB-02`** | `U-16` (`UnifiedTemporalExpressionPicker`) | 重複 `refId` アンカー混入・前後空白付き `selfRefId`・異精度 `between` 逆転・同一エンティティ両端指定 | `UnifiedTemporalExpressionPicker.test.tsx` | Pass |
| **`WB-03`** | `U-06` (`CanvasDualFilterBar`) | 重複 `visibleNodeKinds` 注入による案 A 分母超過（`12/11` 等）・空白のみ検索語でのリセット無効判定破綻 | `CanvasDualFilterBar.test.tsx` | Pass |
| **`WB-04`** | `BacklinkInspectorPanel` | 実 DOM 描画時の `CTX-` 逆引き収集・`softDeleted: true` 除外・ライブ仮名 `maskText` 適用・`44px` タッチ領域 | `v24UiRemediationAndPureComponents.test.tsx` | Pass |
| **`WB-05`** | `LandingPage` | `embeddedInUnifiedShell: true` 解錠後埋め込みモードでの `darkMode` / `onToggleDarkMode` トグル実描画 | `v24UiRemediationAndPureComponents.test.tsx` | Pass |
| **`WB-06`** | `ModelessWindowForms`（全 8 フォーム） | 8 クイックフォームすべてで submit 検証ガード（8 箇所）と送信ボタン disabled ガード（8 箇所）の完全対称性 | `v24UiRemediationAndPureComponents.test.tsx` | Pass |
| **`WB-07`** | `TimelinePersonOrgView` | `resolveEntityKindFromRefId` の全 11 統一 ID プレフィックス網羅（`E-` と `EVT-` の非衝突含む） | `v24UiRemediationAndPureComponents.test.tsx` | Pass |
| **`WB-08`** | `NodeGraphView` | 旧 `setDockedSearchOpen` / `FILTER_NODE_KIND_OPTIONS` 残存ゼロ、`docked` / `floating` 双モードでの `U-06` 単一正本化 | `v24UiRemediationAndPureComponents.test.tsx` | Pass |

- **Phase 7 完了ゲート判定**: 全 8 件の White-Box 敵対的破壊テストを実施。`WB-02` が `UnifiedTemporalExpressionPicker.tsx` の `titleByRefId` 重複 `refId` 後勝ち上書きバグを Red で捕捉したため `Phase 6` へ正規差戻しし、`eligibleAnchors` 基準へ根治後に再検証 58/58 Green を確認して `Phase 8（Refactor）` へ進行。
- **Phase 10 検収 ＆ Phase 11 原本統合結果**: 全 44 行インベントリ（`#0`〜`#41`＋`新1`・`新2`）・`UXQ-01〜UXQ-10`・`AC-01〜AC-14` を 1 行ずつ全数照合し **Pass（NG 0 件）**。Phase 9 全 4 ゲート通過（118 ファイル / 1,886 テスト 100% 合格・横断 grep 0 件）のうえ、Phase 11 にて `SPECIFICATION.md`・`UX_UI_SPEC.md v2.1`・`REQUIREMENTS_CHECKLIST.md`（180/180）・`TEST_DESIGN.md` へ統合完了。

