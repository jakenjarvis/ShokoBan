# IF定義書: D-26 MultiCloudStorageRouter

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-26`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-sync`
- **目標契約ファイル**: `src/domain/sync/multiCloudStorageRouter.contract.ts`
- **選択理由**: 複数クラウド（Google Drive / Dropbox / R2 / IndexedDB）の残容量に基づく保存先選択・フェイルオーバー・移行計画・孤立 Blob 抽出を、各プロバイダ通信 I/O から分離して決定論的に検証するため。
- **責務の要約**: 各クラウド（Google Drive / Dropbox / R2 / IndexedDB）の残容量・上限・優先度から保存先ルーティング・フェイルオーバー・クラウド間データ移行計画・孤立 Blob 抽出を決定する。
- **非責務 (Non-Responsibilities)**:
  - OAuth 認証・HTTP 送受信・IndexedDB 書込（`B-02〜B-05` の責務）
  - 同期リビジョン競合解決（`D-27` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type StorageQuotaMeasurementSource =
  | 'live-api'
  | 'browser-estimate'
  | 'configured-cap'
  | 'unavailable';

export interface StorageProviderQuota {
  readonly provider: CloudProviderId;
  readonly enabled: boolean;
  readonly priority: number; // 小さいほど優先
  readonly remainingBytes: number;
  readonly maxSingleObjectBytes: number;
  readonly safetyMarginBytes: number; // default: 5 * 1024 * 1024
  readonly totalBytes?: number; // 任意：実測/設定総容量（指定時は remainingBytes 以上かつ usedBytes 以上）
  readonly usedBytes?: number; // 任意：実測使用量（指定時は非負有限数）
  readonly measurementSource?: StorageQuotaMeasurementSource; // 残量取得元プロベナンス
}

export interface StorageRoutingDecision {
  readonly primaryProvider: CloudProviderId;
  readonly fallbackChain: readonly CloudProviderId[];
}

export interface MultiCloudStorageRouter {
  selectRoute(
    payloadSizeBytes: number,
    quotas: readonly StorageProviderQuota[],
    casePreferredProvider?: CloudProviderId,
  ): Result<StorageRoutingDecision>;
  planMigration(
    sourceProvider: CloudProviderId,
    targetProvider: CloudProviderId,
    objects: readonly { readonly blobId: string; readonly sizeBytes: number }[],
    targetQuota: StorageProviderQuota,
  ): Result<{ readonly totalBytes: number; readonly objectIds: readonly string[]; readonly feasible: boolean }>;
  detectOrphanBlobs(
    remoteBlobIds: readonly string[],
    referencedBlobIds: ReadonlySet<string>,
  ): Result<readonly string[]>;
}
```
- **入力 (Inputs)**: 保存対象バイトサイズ、各プロバイダ残量・実測総容量/使用量・取得元種別・上限・優先度、任意事案優先先（`casePreferredProvider`）、移行対象一覧、リモート/参照 Blob ID 群。
- **出力 (Outputs)**: 第一保存先とフェイルオーバー順序、移行可否計画、孤立 Blob ID 一覧。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 負の `payloadSizeBytes`、`sourceProvider === targetProvider`、不正な `totalBytes`/`usedBytes`（負数・非有限・`remainingBytes > totalBytes`・`usedBytes > totalBytes`、`selectRoute` および `planMigration` 双方で同一検証）、または未知の `measurementSource`。
  - `QUOTA_EXCEEDED`: すべての有効プロバイダが残容量（安全マージン控除後）または単体サイズ上限を満たさない（`measurementSource === 'unavailable'` のみの場合含む）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 現在の運用モード（Mode A なら IndexedDB のみ等）に応じて有効な `quotas` のみが渡されること。
- 各プロバイダの実残量取得（Google Drive `B-03.getQuota` / Dropbox `B-04.getSpaceUsage` / R2 `B-05.listObjects` 合算 / IndexedDB `B-02.estimateStorageQuota`）は `O-03` が実行して `quotas` を組み立てること。
- 孤立 Blob の実際の削除はユーザー確認モーダル承認後に実行すること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 候補プロバイダは `enabled === true && measurementSource !== 'unavailable' && remainingBytes - safetyMarginBytes >= payloadSizeBytes && maxSingleObjectBytes >= payloadSizeBytes` をすべて満たす必要がある（`measurementSource === 'unavailable'` は `selectRoute` では非適格候補として次点へ自動フェイルオーバーし、`planMigration` では `feasible: false` と判定する）。
- `selectRoute` と `planMigration` の双方で、任意フィールドを同一規則で厳密検証する：`totalBytes` 指定時は有限非負数かつ `totalBytes >= remainingBytes`、`usedBytes` 指定時は有限非負数（`totalBytes` 未指定での `usedBytes` 単独指定は R2 実測合算として許容）、双方同時指定時は `usedBytes <= totalBytes`（違反はすべて `INVALID_INPUT`）。
- `casePreferredProvider` が指定され適格条件を満たす場合は最優先とし、無効・`unavailable`・残量不足の場合はエラーで止めず、残りの適格プロバイダから `priority` 昇順・`remainingBytes` 降順・`provider` 辞書順で決定論的に自動フェイルオーバーする。
- 孤立 Blob 抽出は参照マニフェストに含まれる ID を絶対に誤検出しない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 新規クラウドプロバイダ（OneDrive / WebDAV 等）やコスト最適化ルーティング戦略を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `D-13 (cloudSyncRouter)` へ競合解決（リビジョン/ETag 比較）を混在させる案。② 各クラウドの固定値残量（Dropbox 1.5GiB 等）をハードコードする案。
- **棄却理由**: ① 容量ルーティング・移行計画と同期競合判定は入力モデルも変更理由も異なるため `D-26` と `D-27` へ分離した。② Wave 4 Phase 1（REQ-023, REQ-024）では、既存 `StorageProviderQuota` への後方互換な任意フィールド（`totalBytes`, `usedBytes`, `measurementSource`）を追加した。Wave 4 Phase 3（F-03）では、`usedBytes` 単独指定の合法性、`measurementSource === 'unavailable'` の非適格扱い、および `planMigration` への同一検証適用を厳密化した。

## 6. ステータス（Wave 4 改定）
- **現在フェーズ**: Wave 4 Phase 8（検証）完了（Phase 1〜8 全独立フェーズ通過・全検証ゲート Pass）。
