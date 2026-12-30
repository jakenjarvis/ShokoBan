# IF定義書 U-07: TimelinePerspectiveView（細分化時系列 4 シート専任純粋ビュー・Rev.8）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/timelinePerspectiveView.contract.ts`

## 1. 基本属性
- **責務ID**: `U-07`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-150`, `REQ-151`, `REQ-155`, `REQ-156`, `REQ-158`, `REQ-163`, `REQ-164`, `REQ-166`, `REQ-167`, `REQ-169`, `REQ-170`, `REQ-172`, `REQ-173`, `REQ-174`, `REQ-175`, `REQ-177`, `REQ-179`, `REQ-181`, `REQ-182`, `REQ-183`, `REQ-185`, `REQ-186`, `REQ-187`
- **選択理由（なぜ独立部品か）**: 細分化された時系列系 4 シート（`timeline-swimlane`：スイムレーン年表、`timeline-vertical`：左右対比年表、`timeline-list`：時系列一覧、`timeline-unplaced`：時期未設定ボード）をそれぞれフルビューポート専任描画しつつ、旧 3 モード切替バー・11 ボタン種別横並び・下部未設定トレイの縦積み・上部説明帯を撤去し、上部 1 行 `UiCommandBar`（`U-20`）＋`UiPopoverPanel`（`U-18`）絞り込み/前提収納＋粒度（年/月/日）実視覚連動＋選択時下部ミニ操作バー＋`UiSvgClippedText`（`U-27`）横はみ出しゼロ＋`onNotifyMessage` 経由の `UiGlobalMessageDock` 通知を単一正本契約で一貫保証するため。
- **責務の要約**: 必須 `activeSheetKind: TimelinePerspectiveSheetKind`・時系列ビューモデル・`D-34` 算出レイアウト・`D-33` SVG テーマトークン・スイムレーン軸・粒度・絞り込み状態・必須 6 項目（`selectedNodeId`・`temporalAnchorOptions`・`onSelectItem`・`onAddDeadline`・`onSetTemporalExpression`・`onNotifyMessage`）を受け取り、指定シート種別のみをフルビューポートで基礎部品（`U-17〜U-27`）のみで純粋描画する。
- **非責務 (Non-Responsibilities)**: 時系列ソート・存在可能範囲バー座標計算（`D-34`）、シート追加/切替/状態保持（`D-37`/ストア）、カメラ/ポインタ操作（`U-14`）、エンティティ更新・エッジ双方向同期（`O-07`）、中間レイヤーモーダレス編集窓の起動解決（`D-33.resolveModelessWindowLaunchPlacement`＋上位コンテナ）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type TimelinePerspectiveSheetKind = Exclude<TimelineSheetKind, 'timeline-deadlines'>;

export interface TimelineActorFilterOption {
  readonly actorId: string;
  readonly displayName: string;
}

export interface TimelineTemporalAnchorOption {
  readonly refId: string;
  readonly title: string;
  readonly kindLabel: string;
  readonly dateSummary?: string | null;
}

export type TimelineZoomRange = SheetTimelineZoomRange;

export interface TimelinePerspectiveViewProps {
  /** REQ-183（必須・非オプショナル）: 描画対象の時系列細分化シート種別 */
  readonly activeSheetKind: TimelinePerspectiveSheetKind;
  readonly viewModel: TimelinePerspectiveViewModel;
  readonly graphicalLayout: GraphicalTimelineLayoutResult;
  readonly themeTokens: PerspectiveSvgThemeTokens;
  readonly swimlaneGroupBy: TimelineSwimlaneGroupBy;
  readonly swimlaneGroupByOptions: readonly CatalogOption<TimelineSwimlaneGroupBy>[];
  readonly granularity: TimelineZoomGranularity;
  readonly granularityOptions: readonly CatalogOption<TimelineZoomGranularity>[];
  readonly nodeKindOptions: readonly CatalogOption<PerspectiveNodeKind>[];
  readonly actorOptions: readonly TimelineActorFilterOption[];
  readonly selectedKinds: readonly PerspectiveNodeKind[];
  readonly selectedActorId: string | null;
  readonly searchQuery: string;
  readonly pinnedContextsCollapsed: boolean;
  /** REQ-175 (GAP-04): 必須化（non-optional） */
  readonly selectedNodeId: string | null;
  readonly zoomRange?: TimelineZoomRange;
  readonly relativeTemporalKindOptions?: readonly CatalogOption<RelativeTemporalExpressionKind>[];
  /** REQ-173 / REQ-175: 必須化（non-optional）。全 9 種エンティティの基準アンカー候補一覧 */
  readonly temporalAnchorOptions: readonly TimelineTemporalAnchorOption[];
  readonly onChangeSwimlaneGroupBy: (groupBy: TimelineSwimlaneGroupBy) => void;
  readonly onChangeZoomRange?: (next: TimelineZoomRange) => void;
  readonly onSelectItem: (nodeId: string) => void;
  readonly onTogglePinnedContexts: () => void;
  readonly onChangeGranularity: (next: TimelineZoomGranularity) => void;
  readonly onToggleKind: (kind: PerspectiveNodeKind) => void;
  readonly onSelectActor: (actorId: string | null) => void;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onEditItem: (nodeId: string) => void;
  readonly onJumpToMap: (nodeId: string) => void;
  readonly onAddEvent: () => void;
  readonly onAddContext: () => void;
  readonly onAddDeadline: () => void;
  readonly onSetTemporalExpression: (
    refId: string,
    expression: TemporalExpression,
  ) => void | Result<unknown> | Promise<void | Result<unknown>>;
  /** REQ-185（必須・非オプショナル）: 操作結果・バリデーション失敗を UiGlobalMessageDock へ通知 */
  readonly onNotifyMessage: (tone: UiGlobalMessageTone, message: string) => void;
}
```
- **入力 (Inputs)**: 必須 `activeSheetKind`（4 種）、`viewModel`、`graphicalLayout`、`themeTokens`、スイムレーン軸・粒度・種別・人物カタログ＆現在値、必須 `selectedNodeId`・`temporalAnchorOptions`・`onSelectItem`・`onAddDeadline`・`onSetTemporalExpression`・`onNotifyMessage`、および各操作コールバック。
- **出力 (Outputs)**: 各シート内の項目選択・ダブルクリック即編集・選択ミニ操作バーからの編集/関連図ジャンプ・粒度/軸/絞り込み変更・新規追加・相対時期適用（`Result` 失敗時は `onNotifyMessage('error', ...)`、成功時は `onNotifyMessage('success', ...)` で確実に通知）を通知する。
- **表示・操作契約（Rev.8・`REQ-181〜REQ-187`）**:
  - **細分化 4 シート専任描画**:
    1. `timeline-swimlane`: フルビューポート `U-14`（右下ミニ操作群＋`UiHelpPopover`）内でスイムレーン＋期間バー＋破線 `uncertaintyBands` を描画。`granularity`（`'year' | 'month' | 'day'`）に応じて SVG 時間軸目盛り間隔・ラベル形式（`YYYY年` / `YYYY年M月` / `M/D`）を視覚的に切り替える。全 SVG テキストに `UiSvgClippedText`（`U-27`）を適用し右側文字はみ出しを物理ゼロ化する。
    2. `timeline-vertical`: 中央時間軸＋左右対比カード＋`verticalSplitRangeEntries` 縦ブラケットを描画。`granularity` に応じた年/月/日見出し区切りを反映する。
    3. `timeline-list`: フル高さのコンパクト一覧を描画（下部未設定トレイを混載しない）。各行に「編集」「関連図」アクションボタンを直接配置し確実に `onEditItem`/`onJumpToMap` を発火させる。
    4. `timeline-unplaced`: 時期・順序未指定レコード全 9 種の専任整理ボードを描画。各行に「編集」（`onEditItem(item.id)`）・クイック相対時期設定（`between` 双方選択＆非同一検証、`onSetTemporalExpression(item.refId, expression)` 実行結果が `{ ok: false }` なら `onNotifyMessage('error', err.message)` を必ず通知）を備える。
  - **1 行 `UiCommandBar` ＆ 前提・絞り込みポップオーバー**: 上部へ最大 1 行の `UiCommandBar`（`U-20`）のみを配置し、種別 11 ボタン横並び・旧 3 モード切替帯・上部説明帯を撤去。絞り込み条件と「前提・背景（`pinnedContexts`）」一覧は `UiPopoverPanel`（`U-18`）へ収納し、追加操作は `UiDropdownMenu`（`U-18`：`＋ 追加 ▾`）へ統合する。
  - **選択ミニ操作バー ＆ ダブルクリック即編集（`REQ-185`）**: `timeline-swimlane`・`timeline-vertical` で項目または前提チップが選択されている間（`selectedNodeId != null`）、中間レイヤー下部にコンパクトな選択ミニ操作バー（選択項目タイトル＋「編集」「関連図で表示」ボタン）を表示し、さらにカード・バー・チップのダブルクリックで即座に `onEditItem` を発火する。
  - **相対順序軸（`REQ-169`）・`U-15` タイトル最優先・基礎部品限定**: 日付 0 件時の相対順序軸描画、HTML 見出しの `U-15`（Rev.2）委譲、内部全 UI の基礎部品（`U-17〜U-27`）限定を厳守する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- アクティブシートの `sheet.kind`・シート別状態（`granularity` / `swimlaneGroupBy` / `selectedKinds` / `selectedActorId` / `searchQuery` / `pinnedContextsCollapsed`）の保持（`D-37`）、ライブ仮名マスク注入、現在日 `todayYmd` 注入、`D-34` 再計算。
- `onEditItem(nodeId)` 起動時は `D-33.resolveModelessWindowLaunchPlacement` を経由し、時系列シート上では必ず中間レイヤー `placement: 'viewport'` で編集窓を開く（`relation-map` のキャンバス配置へ誤起動しないこと・`REQ-185`）。
- `onNotifyMessage` は最前面レイヤーの `UiGlobalMessageDock`（`U-23`）へ即時反映すること。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API・`window.` / `document.` 参照ゼロ。
- 色コード・正本カタログ・生 Z-Index・生 `<button>`/`<input>`/`<select>` ハードコード禁止（基礎部品 `U-17〜U-27`＋`U-14`/`U-15` のみ使用）。
- `timeline-unplaced` のアンカー選択肢から操作対象自身（`refId === item.refId`）を常に除外し、`onSetTemporalExpression` には `unplaced:` 非付与の実 `item.refId` を通知する。
- ゼロピル規律・最小タッチ領域 `44px`・横はみ出しゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `00-common-contracts`、`D-33`、`D-34`、`D-37`（`TimelineSheetKind` / `SheetTimelineZoomRange` 型契約）、`U-14`、`U-15`、基礎 UI 部品 `U-17`・`U-18`・`U-19`・`U-20`・`U-21`・`U-23`（`UiGlobalMessageTone` 型契約）・`U-25`・`U-26`・`U-27`。
- **交換境界**: 印刷用タイムライン出力ビューやドラッグによる日付一括編集を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 1 画面内に 3 表示モード切替＋11 ボタン種別横並び＋下部未設定トレイを縦積みする旧構成。② `onNotifyMessage?` を任意 Props にしてエラー通知漏れを許容する案。
- **棄却理由**: ① は時系列シートの上下を大量メニューと未設定リストが占有し、ボタン未配線や粒度無反応の温床となった（`REQ-183`, `REQ-185`, `REQ-186`）。② は相対時期設定失敗時のサイレント無視を再発させるため、`activeSheetKind` と `onNotifyMessage` を双方必須（non-optional）とした。
- **v2.5 Rev.8 Phase 1〜3 改定（REQ-181〜REQ-187）**: 細分化 4 シート専任描画、必須 `activeSheetKind` / `onNotifyMessage`、粒度実反映、選択ミニ操作バー＆ダブルクリック即編集、`UiCommandBar`/`UiPopoverPanel`/`UiSvgClippedText` 統合を契約化（Phase 3 F-04 解消にて `TimelinePerspectiveSheetKind`・`TimelineZoomRange` を `D-37` 正規型派生へ統一）。

## 6. ステータス（v2.5 Rev.8）
- **現在フェーズ**: v2.5 Rev.8 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
