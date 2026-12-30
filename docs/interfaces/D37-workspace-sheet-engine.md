# IF定義書 D-37: WorkspaceSheetEngine（マルチシート 12 種 ＆ 一時専門ページタブ状態エンジン・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/domain/graph/workspaceSheetEngine.contract.ts`

## 1. 基本属性
- **責務ID**: `D-37`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `domain-graph`）
- **対象要件**: `REQ-183`, `REQ-184`, `REQ-185`（`CHANGE-v2.5` 案 2 確定）
- **選択理由**: Excel / draw.io 型の 12 細分化シート（同種複数作成無制限・初回デフォルト `関係マップ` 1 枚・ドラッグ＆ドロップ並び替え・任意名検証・最後 1 枚削除保護・案 2 関係マップ独立ボード選択＆独立ノード座標・旧 Vault 後方互換正規化）と、左サイドメニュー専門画面の「完全に閉じられる通常 Web ページタブ」ライフサイクルは、`D-33`（シェル IA・モーダレス窓）および `D-34`（描画レイアウト計算）とは独立したドメイン概念・変更理由・単体検証境界を持つため、独立した純粋ドメイン部品として分離する。
- **責務の要約**: 全 12 種の細分化ワークスペースシート正本カタログと不変条件付きシート CRUD・並び替え・独立ボード座標解決・旧事案マイグレーション、および一時専門ページタブの開閉・重複フォーカス・並び替えを決定論的に遂行する。
- **非責務 (Non-Responsibilities)**: React 状態管理、暗号化・IndexedDB/Firestore 永続化（`O-02`/`vaultStore`）、グラフ/時系列レイアウト計算（`D-34`）、モーダレス窓の配置計算（`D-33`）、DOM 描画（`U-24`）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
詳細型定義は `src/domain/graph/workspaceSheetEngine.contract.ts` を正とする。主要メソッド群：
- `listSheetKindCatalog(): readonly WorkspaceSheetKindDescriptor[]` — 全 12 種（関係 1・時系列 5・人物組織 5・争点 1）を固定順で返却。
- `getSheetKindDescriptor(kind): Result<WorkspaceSheetKindDescriptor>` — 未知種別時は `INVALID_INPUT`。
- `createDefaultSheetState(nowIso): Result<WorkspaceSheetCollectionState>` — 初期シート 1 枚（`id: 'sheet-default-relation'`, `sheetKind: 'relation-map'`, `title: '関係マップ'`, `order: 0`）を生成。
- `normalizeSheetState(sheets, activeSheetId, fallbackNowIso): Result<WorkspaceSheetCollectionState>` — `undefined` / `null` / 空配列・欠損 `order`・重複 ID・存在しない `activeSheetId`・不正 `sheetKind` を無破壊正規化（有効シート 0 件時は初期関係マップ 1 枚へ自動フォールバック）。
- `addSheet(state, input): Result<WorkspaceSheetCollectionState>` — 同種複数作成を無制限（最大 `MAX_WORKSPACE_SHEETS_PER_CASE = 64`）許可。`title` 省略時はデフォルト名 `descriptor.defaultTitle` とし、既存シート名と衝突する場合は `n = 2, 3, ...` から未使用最小整数を選び `${base} (${n})` を決定論採番する。追加後は新シートを `activeSheetId` に設定する。
- `duplicateSheet(state, input): Result<WorkspaceSheetCollectionState>` — 元シートの `viewConfig`（フィルタ・カメラ・`nodeScopeMode`・`includedNodeIds`・`nodePositionsById`・粒度等）をディープコピー継承し、元シート直後へ挿入・`order: 0..n-1` 再採番・複製シートを `activeSheetId` に設定する。タイトルは `${source.title} のコピー`（衝突時は ` (2)` 以降の未使用最小連番・全体が 60 文字超となる場合は接尾辞を含め 60 文字以内へ切り詰め）とする。
- `renameSheet(state, sheetId, nextTitle, nowIso): Result<WorkspaceSheetCollectionState>` — トリム後 1〜60 文字検証（空白のみ・61 文字超は `INVALID_INPUT`）。
- `reorderSheets(state, fromIndex, toIndex, nowIso): Result<WorkspaceSheetCollectionState>` — 非整数または `0 <= idx < sheets.length` 範囲外は `INVALID_INPUT`。`fromIndex === toIndex` は冪等に現在の順序（新参照コピー）を返す。移動後は `order: 0..n-1` を再採番する。
- `deleteSheet(state, sheetId): Result<WorkspaceSheetCollectionState>` — **最後 1 枚は削除不可（`INVARIANT_VIOLATION`）**。削除対象がアクティブだった場合は、残配列に対する `remaining[Math.min(deletedIndex, remaining.length - 1)].id` を決定論的に新 `activeSheetId` とし、残配列の `order: 0..n-1` を再採番する。
- `selectSheet(state, sheetId): Result<WorkspaceSheetCollectionState>` — 存在しない ID は `NOT_FOUND`。
- `updateSheetViewConfig(state, sheetId, patch, nowIso): Result<WorkspaceSheetCollectionState>` — `nodeScopeMode` / `includedNodeIds` / フィルタ / カメラ / 粒度等を部分マージ更新（不正 `nodeScopeMode`・非有限数値カメラ・`startRatio < 0 || endRatio > 1 || startRatio >= endRatio` は `INVALID_INPUT`）。
- `setSheetNodePosition(state, sheetId, nodeId, coord, nowIso): Result<WorkspaceSheetCollectionState>` — 案 2 専用：`relation-map` 以外のシートへの座標書込は `INVARIANT_VIOLATION`、非有限座標・空白 `nodeId` は `INVALID_INPUT`。
- `resolveSheetNodePosition(sheet, nodeId, fallbackCoord): SheetNodeCoord` — `sheet.viewConfig.nodePositionsById?.[nodeId]` が有限座標なら優先返却、未設定時は `fallbackCoord`（`GraphNode.x/y`）を返却。
- `openOrFocusPageTab(state, viewId, title, nowIso): Result<OpenPageTabCollectionState>` — `isSpecializedPageTabView(viewId)` が `false`（`graph`/`timeline`）または空白 `title`・不正 `nowIso` なら `INVALID_INPUT`。既存タブがあれば重複生成せず `activePageViewId` をそこへ切替。
- `closePageTab(state, viewId): Result<OpenPageTabCollectionState>` — タブを完全削除し、アクティブタブを閉じた場合は左隣（`Math.max(0, closedIndex - 1)`・残り 0 件時は `null`＝直前のアクティブ永続シート復帰）へ切替。存在しない `viewId` は `NOT_FOUND`。
- `reorderPageTabs(state, fromIndex, toIndex): Result<OpenPageTabCollectionState>` — 右ゾーン内でのみ並び替え（非整数・範囲外は `INVALID_INPUT`、`fromIndex === toIndex` は冪等許可）。
- `clearActivePageTab(state): OpenPageTabCollectionState` — `activePageViewId: null` へ設定（開いているページタブ一覧自体は維持）。
- `isSpecializedPageTabView(viewId): boolean` — `graph`・`timeline` を除く専門画面（`evidence`, `payments`, `law-ai`, `output`, `workspace-settings`, `workspace-trash`, `cross-*`, `global-*`, `help-*`, `overview`, `guest-share`）に対し `true`。

### 2.2 想定内エラー（Result Errors）
- `INVALID_INPUT`: 不正 ISO 時刻、空白/61 文字超シート名、未知 `sheetKind`、重複シート ID、非整数/範囲外インデックス、非有限座標、不正 `nodeScopeMode`/`timelineZoomRange`、非専門ページ `viewId` のタブ化。
- `NOT_FOUND`: 存在しない `sheetId` / `sourceSheetId` / `viewId`。
- `INVARIANT_VIOLATION`: 最後 1 枚の永続シート削除要求、上限（64 枚）超過、`relation-map` 以外へのノード座標書込。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 金庫が解錠済みでアクティブ事案が存在すること。
- 一意な新シート ID の発番および現在時刻 `nowIso` の注入。
- 変更後の `workspaceSheets` / `activeWorkspaceSheetId` を事案 `CaseRecord` へ暗号化保存すること。
- ライブ仮名モード ON 時に表示層で `maskText` を通すこと。

### 3.2 内部不変条件（部品内部で保証）
- 永続シート配列は常に 1 枚以上存在し、`order` は `0..n-1` 連続整数、ID 重複ゼロ、`activeSheetId` は必ず `sheets` 内のいずれかを指す。
- 入力オブジェクト・配列は一切破壊せずイミュータブルな新オブジェクトを返却する。
- 一時ページタブ配列は同一 `viewId` の重複を持たず、`graph` / `timeline` を含まない。
- 外部 I/O・暗黙時刻・暗黙乱数・Store/DOM 参照ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `00-common-contracts`・`D-33`・`D-34`（型契約のみ）。
- **交換境界**: 将来シート種別の追加（例：証拠一覧シート・金額推移グラフシート）やシート間フォルダ階層化を導入する際、本部品のみ拡張・差し替え可能。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `D-33`（すでに 1,250 行超のワークスペースポリシー）へマルチシート全操作を追記する案。② `App.tsx` / `NodeGraphView.tsx` の React `useState` 内で配列操作を直書きする案。③ 関係マップシート間で座標を共有しフィルタだけ変える案（案 1）。
- **棄却理由**: ① は `D-33` の責務超過を招く。② は旧 Vault マイグレーションや最後 1 枚保護・D&D 再採番の不変条件テストが困難になる。③ はユーザー承認（案 2）に基づき、`nodeScopeMode`・`includedNodeIds`・`nodePositionsById` による独立ボード配置＋SSOT 連動方式を採用した。
- **v2.5 Rev.1 Phase 3 リファクタリング記録（F-05 解消）**: `addSheet` / `duplicateSheet` の決定論タイトル連番・60 文字クランプ、`deleteSheet` / `closePageTab` の次アクティブ決定論式、`reorderSheets` / `reorderPageTabs` の非整数拒否・同一インデックス冪等性、および `timelineZoomRange` 検証境界を厳密明文化した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
