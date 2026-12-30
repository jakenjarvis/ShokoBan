# IF定義書 U-19: UiSegmentedTabs（統一タブバー部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiSegmentedTabs.contract.ts`

## 1. 基本属性
- **責務ID**: `U-19`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`
- **選択理由**: 15 箇所に散在していた手書き `role="tablist"` を廃止し、下線式／セグメント式の統一タブ選択 UI（左右矢印キー移動・`aria-selected`・44px・ゼロピル）を単一正本部品へ集約するため。
- **責務の要約**: ジェネリック値型 `T` の選択肢一覧と現在値を受け取り、`appearance: 'underline' | 'segmented'` の統一タブバーを純粋描画する。
- **非責務 (Non-Responsibilities)**: タブ選択状態の永続化、最下部マルチシートタブバーの D&D 並び替え（`U-24` の責務）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiSegmentedTabs.contract.ts` 定義の `UiSegmentedTabsProps<T>` を正とする。
- **必須 Props**: `ariaLabel`, `options`, `value`, `onChange`, `appearance`。
- **出力**: `role="tablist"` コンテナと `role="tab"` ボタン群（`aria-selected={opt.value === value}`、`ArrowLeft`/`ArrowRight` で有効タブ間フォーカス＆選択移動）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- タブ切替に伴う表示ビュー・状態更新の調停。
### 3.2 内部不変条件
- `disabled: true` のタブはクリックおよびキーボード移動対象から除外。
- 44px タッチ基準・ゼロピル・テーマトークン準拠・Store/Adapter/DOM グローバル依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（純粋基礎部品）。
- **交換境界**: アプリ全体タブデザイン刷新時の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `U-24`（下部マルチシートタブバー）へ統合する案。
- **棄却理由**: フォームやドロワー内の単純モード切替タブと、12 種永続シート＋閉じられる専門ページタブ＋D&D 並び替え＋インライン改名を持つワークスペースシートタブバーは責務・変更理由が異なるため分離した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
