# IF定義書 U-08: ActorRelationPerspectiveView（細分化人物・組織 4 シート専任純粋ビュー・Rev.7）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/actorRelationPerspectiveView.contract.ts`

## 1. 基本属性
- **責務ID**: `U-08`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-146`, `REQ-150`, `REQ-155`, `REQ-156`, `REQ-159`, `REQ-163`, `REQ-164`, `REQ-167`, `REQ-174`, `REQ-181`, `REQ-182`, `REQ-183`, `REQ-186`, `REQ-187`
- **選択理由（なぜ独立部品か）**: 細分化された人物・組織系 4 シート（`actor-org-chart`：組織図、`actor-sociogram`：陣営相関図、`actor-ego-network`：中心人物ネットワーク、`actor-heatmap`：関係ヒートマップ）をそれぞれフルビューポート専任描画しつつ、旧 4 モード切替帯・上部説明帯・固定 3 ペインによるキャンバス圧迫を解消し、折りたたみ可能な左右補助パネル・`U-14`（右下ミニ操作群＋`UiHelpPopover`）・`UiSvgClippedText`（`U-27`）による長文氏名/役割の横はみ出し＆`▾` 衝突物理ゼロを単一正本契約で保証するため。
- **責務の要約**: 必須 `activeSheetKind: ActorGraphicalSheetKind`・`ActorRelationPerspectiveViewModel`・`GraphicalActorRelationLayoutResult`・`PerspectiveSvgThemeTokens`・任意 `collapsedBranchIds`/`searchQuery`・各操作コールバックを受け取り、指定シート種別のみをフルビューポートで基礎部品（`U-17〜U-27`）のみで純粋描画する。
- **非責務**: 関与件数・4 種グラフィカル座標計算（`D-34`）、シート管理（`D-37`）、SVG テーマトークン生成（`D-33`）、パン/ズームエンジン（`U-14`）、組織図エクスポート実処理（`D-18`/`O-06`/`O-07`）、人物/エッジ永続化（`O-02`/`O-07`）、編集窓管理（上位コンテナ）。

## 2. 契約 (Contract)
```ts
export type ActorOrgChartExportFormat = 'svg' | 'png' | 'pdf' | 'mermaid';

export interface ActorRelationPerspectiveViewProps {
  /** REQ-183（必須・非オプショナル）: 描画対象の人物・組織細分化シート種別 */
  readonly activeSheetKind: ActorGraphicalSheetKind;
  readonly viewModel: ActorRelationPerspectiveViewModel;
  readonly graphicalLayout: GraphicalActorRelationLayoutResult;
  readonly themeTokens: PerspectiveSvgThemeTokens;
  readonly collapsedBranchIds?: readonly string[];
  readonly searchQuery?: string;
  readonly onToggleBranchCollapse?: (actorId: string) => void;
  readonly onSearchQueryChange?: (query: string) => void;
  readonly onSelectActor: (actorId: string) => void;
  readonly onEditActor: (actorId: string) => void;
  readonly onAddActor: () => void;
  readonly onAddActorRelation: (fromActorId?: string) => void;
  readonly onEditRelation: (edgeId: string) => void;
  readonly onOpenActivityItem: (nodeId: string) => void;
  readonly onExportOrgChart?: (format: ActorOrgChartExportFormat) => void;
}
```
- **入力**: 必須 `activeSheetKind`（4 種）、`viewModel`、`graphicalLayout`、`themeTokens`、任意 `collapsedBranchIds`・`searchQuery`、各種操作コールバック。
- **出力**: ブランチ折りたたみ・人物検索・人物選択（エゴ中心切替連動）・編集・追加・関係追加・関係編集・関与項目編集・4 形式組織図出力（`UiDropdownMenu` `出力 ▾`）をコールバックへ通知する。
- **レイアウト・表示契約（Rev.7・`REQ-181〜REQ-187`）**:
  - **1 行 `UiCommandBar` ＆ 折りたたみ左右補助パネル**: 上部へ最大 1 行の `UiCommandBar`（`U-20`：`＋ 追加 ▾`・`出力 ▾`・ディレクトリ開閉・カルテ開閉）のみを配置し、旧 4 モード切替帯および上部説明帯を撤去する。左人物ディレクトリ・右選択人物カルテは折りたたみ可能な中間レイヤー補助パネル（`UiDrawerPanel` / `UiSurfaceCard`）として描画し、主図領域を最大化しつつ `min-w-0` で非崩壊を保証する。
  - **細分化 4 シート専任描画**:
    1. `actor-org-chart`: 包含コンテナ枠＋直交エルボー＋折りたたみトグル SVG を `U-14`（`controlsPlacement="floating-bottom-right"`）内でフルビューポート描画。ノード氏名・役割・組織コンテナ見出しすべてに `UiSvgClippedText`（`U-27`）を適用し、`▾` 折りたたみボタン領域を除いた `maxWidthPx` でクリップして長文氏名による横はみ出し・ボタン衝突をゼロ化する。
    2. `actor-sociogram`: 3 陣営ゾーン＋曲線エッジ SVG を `U-14` 内で描画し、全ラベルへ `UiSvgClippedText` を適用。
    3. `actor-ego-network`: 同心円放射 SVG を `U-14` 内で描画し、全ラベルへ `UiSvgClippedText` を適用。クリックで中心人物を再センタリング。
    4. `actor-heatmap`: 5 段階強度カラー濃淡マトリクスをフル高さ有界スクロール枠（`sticky top-0`/`left-0`、`WORKSPACE_LAYER_Z_INDEX.canvasBackLayer`/`canvasMiddleHud`）で描画。行/列ラベルに `truncate`＋`title` 全文ツールチップを適用。
  - **4 形式組織図出力事前ガード ＆ タイトル最優先**: `viewModel.actors.length === 0` 時は出力メニュー項目を `disabled` とし理由を明示する。人物一覧・カルテ・横断アクティビティ一覧は `U-15`（Rev.2）へ委譲し、全 UI 要素を基礎部品（`U-17〜U-27`）のみで構成する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- アクティブシートの `sheet.kind`・シート別検索語/折りたたみ状態の保持（`D-37`）、ライブ仮名マスク済みテキスト注入、`D-34` 再計算、`D-33` テーマトークン解決。
- 編集・追加・関係追加の起動時は `D-33.resolveModelessWindowLaunchPlacement` により必ず現在画面上の中間レイヤー `placement: 'viewport'` でモーダレス窓を開く（`REQ-185`）。
- `onExportOrgChart(format)` は共通直接エクスポート処理を実行し完了/エラーを `UiGlobalMessageDock` へ通知する。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API・`window.` / `document.` 参照ゼロ。
- 色コード・生 Z-Index・生 `<button>`/`<input>`/`<select>` のハードコード禁止（基礎部品 `U-17〜U-27`＋`U-14`/`U-15` のみ使用）。
- ゼロピル規律・最小タッチ領域 `44px`・全 HTML/SVG テキストの右側文字はみ出しゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`PerspectiveSvgThemeTokens`, `WORKSPACE_LAYER_Z_INDEX`）、`D-34`（`ActorRelationPerspectiveViewModel`, `GraphicalActorRelationLayoutResult`）、`D-37`（`ActorGraphicalSheetKind`）、`U-14`、`U-15`、基礎 UI 部品 `U-17`・`U-18`・`U-20`・`U-21`・`U-22`・`U-25`・`U-26`・`U-27`。
- **交換境界**: ドラッグによる親組織変更を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 4 モード切替タブ＋固定 3 カラムを 1 画面へ押し込む構成。② SVG ノードの `<text>` を直接描画し長文タイトルで枠外へ突き抜ける旧実装。
- **棄却理由**: `REQ-183` の細分化 4 シート化および `REQ-187` の SVG 文字はみ出し根治のため、必須 `activeSheetKind` による専任描画・折りたたみ補助パネル・`UiSvgClippedText` 適用へ改定した。
- **v2.5 Rev.7 Phase 1 改定（REQ-181〜REQ-187）**: 細分化 4 シート専任描画、必須 `activeSheetKind`、基礎部品統合、`UiSvgClippedText` 適用を契約化。

## 6. ステータス（v2.5 Rev.7）
- **現在フェーズ**: v2.5 Rev.7 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
