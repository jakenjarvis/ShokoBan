# IF定義書 U-05: MultiEdgeSvgLayer（複数平行線・矢印・テーマ連動SVGエッジレイヤー）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/multiEdgeSvgLayer.contract.ts`

## 1. 基本属性
- **責務ID**: `U-05`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-148`, `REQ-155`, `REQ-156`
- **選択理由（なぜ独立部品か）**: キャンバス上の複数平行エッジ・逆方向線・矢印マーカー（`<defs><marker>`）・幅 14px 透明ヒット領域・ライト/ダークモード連動の高コントラストラベル背景は、`D-34` のジオメトリ出力と `D-33` の SVG テーマトークンを受け取る独立した SVG 描画責務であるため。
- **責務の要約**: `RoutedGraphEdgeGeometry[]` と `CanvasSvgThemeTokens` を入力とし、二次ベジェ曲線パス・始点/終点矢印マーカー・14px 透明クリック判定パス・テーマ連動背景枠付きラベルテキストを SVG として純粋描画する。
- **非責務**: 幾何計算・平行線オフセット算出・ラベル重複回避計算（`D-34` の責務）、テーマ判定・`matchMedia` 読取（上位コンテナ＋`D-33` の責務）、エッジ編集状態保持。

## 2. 契約 (Contract)
```ts
export interface MultiEdgeSvgLayerProps {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly edges: readonly RoutedGraphEdgeGeometry[];
  readonly themeTokens: CanvasSvgThemeTokens;
  readonly selectedEdgeId: string | null;
  readonly highlightedEdgeIds?: ReadonlySet<string>;
  readonly dimmedEdgeIds?: ReadonlySet<string>;
  readonly onSelectEdge: (edgeId: string) => void;
  readonly onDoubleClickEdge: (edgeId: string) => void;
}
```
- **入力**: SVG キャンバス寸法（`widthPx`, `heightPx`）、`D-34.computeRoutedGraphEdges` の出力配列 `edges`、`D-33.resolveCanvasSvgThemeTokens` の出力 `themeTokens`、選択/強調/減光状態、選択・ダブルクリックコールバック。
- **出力**: エッジのヒット領域またはラベルクリックで `onSelectEdge(edgeId)`、ダブルクリックで `onDoubleClickEdge(edgeId)` を通知する。
- **描画契約**:
  - `<defs>` 内に各種別色および選択色に対応する終点矢印（`markerEnd`）および始点矢印（`markerStart`）マーカーを定義し、`edge.hasEndArrow` / `edge.hasStartArrow` に応じて付与する（`undirected` では双方付与しない）。
  - 可視パスの背面に `stroke="transparent" strokeWidth={14}` のクリック判定パスを配置し、細い線でも確実に選択・ダブルクリック可能とする。
  - ラベルが存在するエッジは、`edge.labelPoint` を中心に `edge.labelWidthPx × edge.labelHeightPx` の角丸矩形 `<rect>`（`rx={4}`・ゼロピル）を描画し、`edge.displayLabel`（20 文字超過時は省略記号付き）を表示するとともに SVG `<title>{edge.fullLabel}</title>` ツールチップで全文参照可能とする。塗り色・枠線色・文字色はすべて `themeTokens`（選択時は `edgeLabelSelectedBackground` / `edgeLabelSelectedText`、通常時は `edgeLabelBackground` / `edgeLabelBorder` / `edgeLabelText`）のみを使用する。
  - `edge.isCurvedFanOut === true`（同一辺 5 本以上の扇状ベジェ曲線）も `edge.pathD` をそのまま描画することで、ポート上限 4 個を超過したエッジも重なりなく表示する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 現在のテーマ（ライト/ダーク）判定および `D-33.resolveCanvasSvgThemeTokens(isDarkMode)` の生成、フィルタ後エッジ集合の `D-34.computeRoutedGraphEdges` 実行、ダブルクリック時の `U-03` 編集窓起動。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- 色コード（`#ffffff`, `#0f172a` 等）をコンポーネント内部へハードコードしない（すべて `props.themeTokens` から参照）。
- ゼロピル規律（ラベル枠の過剰角丸禁止）、`pointer-events` の精密分離（SVG ルートは `pointer-events-none`、各ヒットパスとラベルのみ `pointer-events-auto` として背景パンやノードドラッグを妨げない）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`CanvasSvgThemeTokens`）、`D-34`（`RoutedGraphEdgeGeometry`）の型契約のみ。
- **交換境界**: 大規模グラフ向けの Canvas 2D / WebGL エッジレンダラへ差し替える場合の交換点となる。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧キャンバスコンテナ内に直線 `<line>` と固定白背景 `<rect fill="#ffffff">` を直接インライン描画する案。
- **棄却理由**: 相互参照・複数本エッジが完全重複し、ダークモード時に固定白背景または暗色文字が判読不能となったため、幾何計算を `D-34`、色トークンを `D-33`、描画を独立純粋 SVG 部品（`U-05`）へ三層分離した。

## 6. ステータス（v1.9 Rev.1）
- **現在フェーズ**: v1.9 Rev.1 Phase 1 IF設計完了・Phase 2 IF監査待ち。
