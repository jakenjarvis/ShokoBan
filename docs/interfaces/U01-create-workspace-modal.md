# IF定義書 U-01: CreateWorkspaceModal（新規ワークスペース／事案作成モーダル）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/createWorkspaceModal.contract.ts`

## 1. 基本属性
- **責務ID**: `U-01`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-143`, `REQ-144`, `REQ-155`, `REQ-156`
- **選択理由（なぜ独立部品か）**: 新規ワークスペース（事案）作成モーダルは、サイドバー・ヘッダー・空状態ガイドの複数箇所から呼ばれ、`D-22` の全 21 紛争類型カタログおよびビューポート中央固定レイアウト・入力検証の独立した表示契約を持つため。
- **責務の要約**: 事案名・紛争類型（`D-22` 正本カタログ由来の全 21 類型・カテゴリグループ表示）・事案概要の入力フォームと送信・キャンセル操作を、ビューポート中央固定のレスポンシブモーダルとして純粋描画する。
- **非責務**: 金庫の暗号化・IndexedDB 保存・ワークスペース切替・エラーログ記録・`useVaultStore` 参照（上位コンテナおよび `O-02` の責務）。

## 2. 契約 (Contract)
```ts
export interface CreateWorkspaceFormValues {
  readonly title: string;
  readonly disputeType: CanonicalDisputeTypeKey;
  readonly summary: string;
}

export interface CreateWorkspaceModalProps {
  readonly isOpen: boolean;
  readonly zIndex: number;
  readonly disputeTypeOptions: readonly DisputeTypeCatalogEntry[];
  readonly initialTitle?: string;
  readonly initialDisputeType?: CanonicalDisputeTypeKey;
  readonly initialSummary?: string;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: CreateWorkspaceFormValues) => void | Promise<void>;
  readonly onClose: () => void;
}
```
- **入力**: 開閉状態 `isOpen`、`D-33` のモーダル層 z-index（`WORKSPACE_LAYER_Z_INDEX.modal = 60`）、`D-22` から取得した `disputeTypeOptions`（全 21 類型）、初期値、送信中フラグ、上位エラー文言、コールバック。
- **出力**: `isOpen === false` 時は `null` を返却する。フォーム送信時は前後空白を正規化した `CreateWorkspaceFormValues` を `onSubmit` へ通知する。キャンセル・背景クリック・`Escape` キー（送信中でない場合）は `onClose` を呼ぶ。
- **表示・検証契約**:
  - 事案名が空または空白のみの場合は送信を抑止し、フォーム内インライン警告を表示する（`window.alert` 禁止）。
  - 紛争類型セレクトは `disputeTypeOptions` の `categoryGroup` ごとに `<optgroup>` グルーピングし、`value` / `label` を正本カタログの定義順に描画する。
  - ビューポート中央固定（`fixed inset-0 flex items-center justify-center p-4`）かつダイアログ本体は `w-[calc(100vw-2rem)] max-w-lg max-h-[85vh] overflow-y-auto` とし、小画面でもはみ出し・潰れを防止する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 金庫が解錠済みであること、モーダル開閉状態、`O-02.createCase` の非同期実行と失敗時メッセージの生成、作成成功後のアクティブ事案切替。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter への依存ゼロ（`src/store/*`・`src/adapters/*` のインポート禁止）。
- `Date.now()` / 引数なし `new Date()` / `Math.random()` / `window.alert` / `window.confirm` / `window.open` / `dangerouslySetInnerHTML` の使用ゼロ。
- 紛争類型ラベル・キー・z-index のコンポーネント内ハードコーディング禁止（すべて Props 経由）。
- ゼロピル規律（`rounded-full` / `border-l-4` 禁止）、主要ボタンの最小タッチ領域 `44px` 以上、UI 文言への内部管理 ID 露出ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-22`（`CanonicalDisputeTypeKey`, `DisputeTypeCatalogEntry` の型契約のみ）。
- **交換境界**: 作成ステップのウィザード化やテンプレート同時選択を追加する場合に本 UI 部品を拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: サイドバーコンポーネント内部に新規事案作成モーダルとハードコードされた少数紛争類型配列を直書きする案。
- **棄却理由**: サイドバーの `overflow` / `transform` コンテキストに引きずられてモーダルサイズ異常・新規作成不能バグが発生し、紛争類型カタログとも乖離したため、独立した純粋 UI 部品（`U-01`）へ分離し、上位から Portal + `D-33` z-index と `D-22` 正本カタログを注入する構成へ確定した。

## 6. ステータス（v1.9 Rev.2）
- **現在フェーズ**: v1.9 Rev.2 Phase 1 IF設計完了・Phase 2 IF監査待ち。
