# IF定義書 U-24: UiSheetTabBar（Excel/draw.io 型マルチシート ＆ 閉じられる専門ページタブバー部品・Rev.2）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiSheetTabBar.contract.ts`

## 1. 基本属性
- **責務ID**: `U-24`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-183`, `REQ-184`, `REQ-195`, `REQ-197`
- **選択理由**: 12 細分化シートの Excel / draw.io 型最下部タブバー（種別アイコン・任意名インライン編集・D&D 並び替え・`＋` 12 種追加メニュー・`⋯` 複製/改名/左右移動/削除保護）と、左サイドメニューの通常 Web ページタブ（明確な視覚差異＋`×` 完全閉鎖）を単一正本基礎部品として純粋実装・検証し、各シートの操作メニューおよび追加メニューが横スクロール枠や左サイドバーに遮蔽されない表示構造を保証するため。
- **責務の要約**: 永続ワークスペースシート群（左ゾーン）とセッション一時専門ページタブ群（縦区切り線右ゾーン）を中間レイヤー最下部（高さ 44px・`WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud: 20`）へ明確な視覚的差異と D&D 並び替え付きで純粋描画し、`⋯` 操作メニューおよび `＋ シート追加` メニューを `U-18`（`layer="foreground"`）経由でポータル展開する。
- **非責務 (Non-Responsibilities)**: シート配列永続化・状態遷移計算（`D-37` / `App` / `vaultStore`）、仮名辞書適用本体（`formatSheetTitle` 注入）、シート本文描画。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiSheetTabBar.contract.ts` 定義の `UiSheetTabBarProps` を正とする。
- **必須 Props**: `sheets`, `activeSheetId`, `openPageTabs`, `activePageViewId`, `sheetKindCatalog`, `formatSheetTitle`, `onSelectSheet`, `onAddSheet`, `onRenameSheet`, `onDuplicateSheet`, `onDeleteSheet`, `onReorderSheets`, `onSelectPageTab`, `onClosePageTab`, `onReorderPageTabs`（全 15 件を原則必須化し親コンテナ配線漏れを型封殺）。
- **2 系統タブの視覚的差異（不変条件）**:
  - **左ゾーン（永続ワークスペースシート・`data-tab-zone="workspace-sheet"`）**: ソリッドカード型・上辺 2px カテゴリ色アクセント帯・12 種別アイコン・`formatSheetTitle(sheet.title)`（`max-w-[180px] truncate`＋ホバー全文）・ダブルクリックおよび `⋯` メニューで任意改名／複製／左へ移動／右へ移動／削除（`sheets.length <= 1` 時は削除無効化）・末尾に `＋`（12 種追加ドロップダウン）。
  - **境界**: `openPageTabs.length > 0` のときのみ縦区切り線 `│`（`data-testid="sheet-tab-zone-divider"`）を描画。
  - **右ゾーン（一時専門 Web ページタブ・`data-tab-zone="page-tab"`）**: 破線枠（`border-dashed`）・淡色ドキュメント型・上辺色帯なし・選択時は下辺 2px 下線・**タブ右端に `×` 完全閉鎖ボタン（44px 相当の操作性）を常設**。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- ライブ仮名モードに応じた `formatSheetTitle` 関数の注入。
- 各コールバック呼び出し時の `D-37` 実行および暗号化 `CaseRecord.workspaceSheets` 保存。

### 3.2 内部不変条件
- ドラッグ＆ドロップ並び替えは「左ゾーン内（永続シート同士）」と「右ゾーン内（ページタブ同士）」を厳格分離し、異ゾーン間の混在ドロップを無視する。
- インライン改名で空白のみ確定した場合は `onRenameSheet` を呼ばず元タイトルへ安全復帰＋インライン通知する。
- `sheets.length <= 1` のとき削除メニュー項目を `disabled: true` とする。
- タブバー本体は `WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud`（20）配置・横溢れ時は横スクロールとする一方、各シートの `⋯` 操作メニュー（`placement="top-start"`・`layer="foreground"`）および `＋ シート追加` メニュー（`placement="top-start"`・`layer="foreground"`）は `U-18` ポータル経由で `foregroundGlobalPopover`（45）帯へ展開し、44px バーの `overflow-x-auto` クリップおよび左サイドバー（`z=35`）による遮蔽を物理ゼロとする（`REQ-195`）。
- ゼロピル・テーマトークン準拠・Store/Adapter/DOM グローバル依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`）・`D-37`（型契約）・`U-17`（`UiButton`, `UiIconButton`）・`U-18`（`UiDropdownMenu`）・`U-21`（`UiTextField`）。
- **交換境界**: 将来シートカラー自由指定やピン留めシート機能を追加する際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 永続シートと専門ページタブを同一スタイルで並べる案、または専門ページタブを最上部ヘッダーへ分離する案。② シート操作メニューを `layer="middle"`（`z=28`）・`placement="top-end"` のまま維持する案。
- **棄却理由**: ① ユーザー要望により最下部単一バー上で明確対比を採用。② `overflow-x-auto` バー内でのインライン描画と `z=28` の組合せでは、メニューが 44px バー内で切り取られるうえ左サイドバー（`z=35`）の背後へ潜り込む欠陥が起きるため、`U-18` ポータル化＋`layer="foreground"`・`placement="top-start"` へ改定した。
- **Rev.2（v2.7・`REQ-195`, `REQ-197`）**: シート `⋯` 操作メニューおよび `＋ シート追加` メニューの `layer="foreground"`・`placement="top-start"` ポータル展開を契約化。

## 6. ステータス（v2.7 Rev.2）
- **現在フェーズ**: v2.7 Rev.2 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
