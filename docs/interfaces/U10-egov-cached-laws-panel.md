# IF定義書 U-10: EgovCachedLawsPanel（e-Gov ローカルキャッシュ法令一覧・活用パネル）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/egovCachedLawsPanel.contract.ts`

## 1. 基本属性
- **責務ID**: `U-10`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-152`, `REQ-155`, `REQ-156`
- **選択理由（なぜ独立部品か）**: AI または手動検索・事案の有無を問わず取得し、金庫外の独立グローバル IndexedDB ストア（非暗号化・E2EE 金庫/同期/バックアップ対象外）へ永続化された e-Gov 法令キャッシュ（法令名検索・キーワード検索・条文本文・改正履歴の全 4 種）を、法令リサーチ画面および横断法令ハブから再利用・オフライン参照・事案ノード化・再取得・削除できる独立した純粋 UI 契約として切り出すため。
- **責務の要約**: 金庫外グローバルキャッシュ一覧の種別タブ・検索フィルタ・鮮度（有効期限 30 日/90 日・オフライン期限切れフォールバック表示）・詳細プレビュー起動・`law-data` 直接登録または検索ヒット選択による `LAW-` ノード化・再取得・個別/全件クリア操作を純粋描画する。
- **非責務**: IndexedDB 読み書き（`B-02`）、e-Gov API 再通信（`B-07` / `O-04`）、`LAW-` ノード作成の暗号化保存（`O-02` / `O-04`）、確認モーダル制御（上位コンテナ）。

## 2. 契約 (Contract)
```ts
export type EgovCachedLawKind =
  | 'title-search'
  | 'keyword-search'
  | 'law-data'
  | 'law-revisions';

export interface EgovCachedSearchHitChoice {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
}

export interface EgovCachedLawItemView {
  readonly cacheKey: string;
  readonly kind: EgovCachedLawKind;
  readonly kindLabel: string;
  readonly title: string;
  readonly querySummary: string;
  readonly lawId?: string;
  readonly lawNum?: string;
  readonly snippet: string;
  readonly fetchedAtLabel: string;
  readonly expiresAtLabel: string;
  readonly isExpired: boolean;
  readonly isStaleFallback?: boolean;
  /** `law-data` は 1 クリック直接登録可。検索キャッシュは `searchHitChoices` から法令選択→取得→登録可 */
  readonly canPinDirectly: boolean;
  readonly searchHitChoices?: readonly EgovCachedSearchHitChoice[];
}

export interface EgovCachedLawsPanelProps {
  readonly items: readonly EgovCachedLawItemView[];
  readonly kindOptions: readonly CatalogOption<EgovCachedLawKind>[];
  readonly selectedKind: EgovCachedLawKind | 'all';
  readonly searchQuery: string;
  readonly isLoading: boolean;
  readonly statusMessage: string | null;
  readonly onSelectKind: (kind: EgovCachedLawKind | 'all') => void;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onInspectItem: (cacheKey: string) => void;
  readonly onPinToCaseAsLawNode: (cacheKey: string) => void | Promise<void>;
  readonly onPinSearchHitAsLawNode?: (lawId: string) => void | Promise<void>;
  readonly onRefreshItem: (cacheKey: string) => void | Promise<void>;
  readonly onDeleteItem: (cacheKey: string) => void | Promise<void>;
  readonly onClearAllCache: () => void | Promise<void>;
}
```
- **入力**: 上位コンテナが `O-04`（内部で `B-02` の金庫外グローバルキャッシュ参照）から変換した表示用配列 `items`、種別カタログ `kindOptions`、選択中種別・検索語、ローディング/ステータスメッセージ、各アクションコールバック。
- **出力**: 種別フィルタ・検索入力・詳細閲覧・事案ノード化（`canPinDirectly` 時は `onPinToCaseAsLawNode(cacheKey)`、検索キャッシュ内のヒット法令選択時は `onPinSearchHitAsLawNode(lawId)`）・最新再取得・個別削除・全件クリアをコールバックへ通知する。
- **表示契約**:
  - 上部に本キャッシュが「公開法令の端末内共通キャッシュ（金庫外・全事案共有・同期対象外）」である旨を明示する。
  - 各キャッシュカードに種別バッジ（角丸四角・ゼロピル）・タイトル・検索条件要約・抜粋スニペット・取得日時・有効期限を表示し、`isExpired === true` 時は「期限切れ（オフライン閲覧可）」表示を添える。
  - `canPinDirectly === true` のキャッシュ（`law-data` 等）では「事案の法令ノードに追加」を 1 クリック提供し、検索キャッシュ（`searchHitChoices` 保有時）ではヒット法令ごとに「本文取得して法令ノードへ追加」（`onPinSearchHitAsLawNode`）を提供する。加えて「詳細を見る」「最新を再取得」「削除」の各アクションボタンを提供する。
  - 全件クリアボタンは `items.length === 0` または `isLoading === true` のとき無効化する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 金庫外グローバル IndexedDB ストア（`B-02`）からのキャッシュ一覧取得と `EgovCachedLawItemView` への日時フォーマット変換（コンポーネント内で `new Date()` しない）、全件クリア前の確認モーダル承認、`O-04` 経由の e-Gov 再取得および `LAW-` ノード化。

### 3.2 内部不変条件（部品内部で保証）
- **層隔離の徹底**: `src/adapters/*`・`src/store/*` へのインポートを一切持たず（型インポートも含めゼロ）、純粋ビュー型のみを受領する。
- 暗黙時刻/乱数・禁止ブラウザ API（`window.confirm` 等）ゼロ。
- 種別ラベルの内部ハードコード禁止（`props.kindOptions` 参照）、ゼロピル規律・最小タッチ領域 `44px`・内部管理 ID 露出ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`CatalogOption`）の型契約のみ。
- **交換境界**: 条文全文の差分比較プレビューやオフライン一括プリフェッチ機能を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① AI が取得した e-Gov 検索結果を会話ログの使い捨てテキストだけに留め、IndexedDB にも UI にも残さない旧動作。② 金庫内暗号化データとして事案ごとに重複保存する案。③ パネル内から直接 `B-02`（IndexedDB アダプタ）をインポートして読み書きする案。
- **棄却理由**: ① では検索結果が再利用できず通信浪費・オフライン閲覧不能となっていた（`REQ-152`）。② は金庫肥大化と事案横断再利用阻害を招く。③ は UI→Adapter 直接依存違反（`REQ-156`）となるため、金庫外グローバルキャッシュを `O-04` 経由でビュー型として受け取る純粋 UI 部品（`U-10`）として分離した。

## 6. ステータス（v1.9 Rev.2）
- **現在フェーズ**: v1.9 Rev.2 Phase 1 IF設計完了・Phase 2 IF監査待ち。
