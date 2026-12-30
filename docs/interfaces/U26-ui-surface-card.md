# IF定義書 U-26: UiSurfaceCard ＆ UiListRow（横はみ出しゼロ統一カード・一覧行部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiSurfaceCard.contract.ts`

## 1. 基本属性
- **責務ID**: `U-26`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-187`
- **選択理由**: ノードカードや一覧行の外枠に `overflow-hidden` / `min-w-0` が欠落していたために発生した「長文ノードタイトルの右側 はみ出し表示崩れ」を構造的に根絶し、選択・ハイライト・枠線・背景の統一感をもたらすため。
- **責務の要約**: `overflow-hidden min-w-0` と `[overflow-wrap:anywhere]` を標準内蔵した統一カード `UiSurfaceCard` および左右スロット付一覧行 `UiListRow` を純粋描画する。
- **非責務 (Non-Responsibilities)**: エンティティ選択状態管理、ドラッグ移動座標計算、データ永続化。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiSurfaceCard.contract.ts` 定義の `UiSurfaceCardProps` / `UiListRowProps` を正とする。
- `UiSurfaceCard`: 必須 `children`, `padding`（`'none' | 'sm' | 'md'`）。
- `UiListRow`: 必須 `contentSlot`（内部コンテナへ強制的に `min-w-0 flex-1 overflow-hidden [overflow-wrap:anywhere]` を適用し、`trailingSlot` は `shrink-0` で右端操作ボタンの潰れ・重なりを防止）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- カード/行の選択状態・ハイライト状態・クリック／ダブルクリック時アクションの供給。
### 3.2 内部不変条件
- 必ず `overflow-hidden min-w-0` を付与し、60 文字超の無空白日本語・URL が投入されても親カード右端を絶対に突破しない。
- ゼロピル規律（`rounded-full`・`border-l-4` 禁止）・ライト/ダークテーマトークン統一・外部依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋基礎部品）。
- **交換境界**: 全画面のカード密度・選択リング表現を一括更新する単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 各画面の `<div>` に都度 `overflow-hidden min-w-0` を手書き追記する案。
- **棄却理由**: 新規カード追加時に付け忘れが再発するため、基礎カード／一覧行部品へ構造的に焼き込んだ。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
