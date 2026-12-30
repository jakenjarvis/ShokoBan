# IF定義書 U-03: GraphEdgeEditorForm（関係線作成・編集・方向/アンカー/期間・根拠設定フォーム・Rev.3）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/graphEdgeEditorForm.contract.ts`

## 1. 基本属性
- **責務ID**: `U-03`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-148`, `REQ-155`, `REQ-156`, `REQ-167`, `REQ-171`, `REQ-174`
- **選択理由（なぜ独立部品か）**: ノード間および人物・組織間（`ACT-↔ACT-`）の複数本関係線・矢印方向（片方向/双方向/無方向）・起点/終点反転・アンカー方式（自動/枠線ポート/中央起点）・期間/根拠参照の作成・編集は、キャンバス上の線ダブルクリック・ノード上起動の接続関係コンパクト窓（`U-04`/`U-11`）・人物相関視点（`U-08`）の複数箇所から呼ばれる独立した入力契約であるため。
- **責務の要約**: 関係線の起点/終点（ノードまたは有効 `ACT-` 人物）・関係種別（全 12 種）・関係ラベル・矢印方向（`directed` / `bidirectional` / `undirected`）・向き反転ボタン・アンカー方式（`auto` / `border-port` / `center-clipped`）・任意拡張項目（関係期間 `periodLabel`・根拠 ID `basisRefsText`）の編集および保存/削除/キャンセルを純粋描画する。
- **非責務**: 完全重複判定（`D-17`）・エッジ永続化（`O-07`）・SVG ジオメトリ再計算（`D-34`）・モーダレス窓制御（`U-11`）。

## 2. 契約 (Contract)
```ts
export interface EdgeEditorNodeOption {
  readonly nodeId: string;
  readonly refId: string;
  readonly label: string;
  readonly kindLabel: string;
}

export interface GraphEdgeEditorDraft {
  readonly edgeId?: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly kind: GraphEdgeKind;
  readonly label: string;
  readonly direction: GraphEdgeDirection;
  readonly anchorMode: GraphEdgeAnchorMode;
  readonly periodLabel?: string;
  readonly basisRefsText?: string;
}

export interface GraphEdgeEditorFormProps {
  readonly mode: 'create' | 'edit';
  readonly draft: GraphEdgeEditorDraft;
  readonly nodeOptions: readonly EdgeEditorNodeOption[];
  readonly edgeKindOptions: readonly CatalogOption<GraphEdgeKind>[];
  readonly directionOptions: readonly CatalogOption<GraphEdgeDirection>[];
  readonly anchorModeOptions: readonly CatalogOption<GraphEdgeAnchorMode>[];
  readonly showExtendedFields?: boolean;
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly onChange: (nextDraft: GraphEdgeEditorDraft) => void;
  readonly onFlipDirection: () => void;
  readonly onSave: (finalDraft: GraphEdgeEditorDraft) => void | Promise<void>;
  readonly onDelete?: () => void | Promise<void>;
  readonly onCancel: () => void;
}
```
- **入力**: `create`/`edit` モード、編集中ドラフト（任意 `periodLabel` / `basisRefsText` 含む）、ノード／人物候補一覧、`D-33` の 3 種正本カタログ（関係種別・方向・アンカー方式）、任意 `showExtendedFields`、状態・コールバック。
- **出力**: 各選択/入力変更時に `onChange`、反転ボタン押下時に `onFlipDirection`、検証通過後の保存時に `onSave`、`edit` モード時の削除押下で `onDelete` を通知する。
- **検証・表示契約**:
  - `fromNodeId` または `toNodeId` が未選択、または `fromNodeId === toNodeId`（自己ループ）の場合は保存を抑止し、インライン警告を表示する。
  - 向き反転ボタン（「起点と終点を入れ替え」）は `fromNodeId` と `toNodeId` が両方設定されている時に有効化し、ラベル方向確認用プレビュー（例：`A → B` / `A ↔ B` / `A — B`）を即時表示する。
  - `showExtendedFields === true` または `draft.periodLabel !== undefined` または `draft.basisRefsText !== undefined` のとき、「期間（任意）」「根拠資料 ID（カンマ区切り・任意）」入力欄を描画し、変更時に `onChange` で不変更新ドラフトを通知する。
  - **タイトル最優先・ID 控えめ表示 ＆ 時系列同期種別の明示（Rev.3・`REQ-171`, `REQ-174`）**:
    - 起点/終点 `<option>` および方向プレビュー（`A → B` 等）は `label（kindLabel）` のタイトル最優先形式で描画し、先頭へ `[EVT-001]`・`DDL-001:` 等の管理 ID 接頭辞を結合しない。
    - `draft.kind` が `'timeline-next'` または `'causes'` の場合、「時系列の前後関係と同期されます（他の関係線種別は時系列へ影響しません）」旨の控えめな案内文言を表示する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 対象エッジの取得・初期ドラフト構築（人物関係線 `ACT-↔ACT-` 編集時は `nodeOptions` へ有効な `ACT-` 人物候補を含め起点/終点が空欄にならないよう供給）、保存時の `D-17` 完全重複判定・端点/期間/根拠更新・`O-07` 永続化および **`timeline-next`/`causes` のみを対象とした時系列 `temporalExpression` 双方向同期（非時系列 10 種エッジ変更時は日時を一切変更しない）**、削除時の確認モーダル制御。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- 全 12 種の関係種別・3 種の方向・3 種のアンカー方式はすべて Props 経由の `D-33` 正本カタログから描画し、ハードコードしない。
- ゼロピル規律・最小タッチ領域 `44px`・タイトル最優先・ID 控えめ表示。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `00-common-contracts`、`D-33`（型契約のみ）。
- **交換境界**: 関係線の重み・確度属性やテンプレート一括接続を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 右サイドインスペクタ内に接続追加専用ミニフォームだけを残し、既存エッジの方向やアンカー方式を編集不能にする案。
- **棄却理由**: `REQ-148` ではユーザーも AI も複数本エッジの方向・種別・ラベル・アンカー方式を自在に編集・反転できる必要があるため、独立した純粋フォーム部品（`U-03`）へ切り出した。
- **v2.2 Rev.2 Phase 1 改定（REQ-167 #9）**: 人物・組織相関ビュー（`U-08`）の `ACT-↔ACT-` 関係線クリック時に起点/終点が空欄化せず期間・根拠資料も含めて完全編集/削除できるよう、`periodLabel`/`basisRefsText`/`showExtendedFields` 契約を追加した。
- **v2.3 Rev.3 Phase 1 改定（REQ-171, REQ-174）**: 起点/終点選択肢のタイトル最優先表示および `timeline-next`/`causes` 時系列同期注記を追加した。

## 6. ステータス（v2.3 Rev.3）
- **現在フェーズ**: v2.3 Rev.3 Phase 10 検収済（Phase 11 原本仕様書統合完了）。
