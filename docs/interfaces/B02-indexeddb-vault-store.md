# IF定義書: B-02 IndexedDbVaultStore (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-02`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-storage`
- **目標契約ファイル**: `src/adapters/storage/indexedDbVaultStore.contract.ts`
- **選択理由**: Mode A（完全ローカル完結）および全モードのオフライン基盤となるブラウザ IndexedDB API の非同期トランザクション・容量超過例外を境界変換し、暗号化チャンク/Blob と公開 e-Gov 法令キャッシュ（全 4 種・TTL/LRU 管理）を物理分離永続化するため。
- **責務の要約**: ブラウザ内 IndexedDB へ暗号化チャンク・公開 e-Gov 法令キャッシュ（旧 `PublicLawCacheRecord` 互換＋新全 4 種 `EgovCacheEntryRecord` TTL/LRU 管理）・暗号化 Blob を永続化・読込・一覧・個別削除・完全消去する。
- **非責務 (Non-Responsibilities)**:
  - 平文データの保存（暗号化済エンベロープまたは公開法令キャッシュのみ許可）
  - 暗号化/復号の実行（`B-01` の責務）
  - クラウド同期・競合解決判断（`O-03`, `D-27` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface StoredEncryptedChunkRecord {
  readonly key: string; // e.g. "u1::global::vault-config" or "u1::case::c1::idx"
  readonly revision: number;
  readonly updatedAtIso: string;
  readonly envelope: CascadeEnvelope;
}

export interface PublicLawCacheRecord {
  readonly lawId: string;
  readonly normalizedDocumentJson: string; // 公開法令のみ許可（ユーザー事案データ格納禁止）
  readonly cachedAtIso: string;
}

export type EgovCacheEntryKind =
  | 'title-search'
  | 'keyword-search'
  | 'law-data'
  | 'law-revisions';

export interface EgovCacheEntryRecord {
  readonly cacheKey: string;
  readonly kind: EgovCacheEntryKind;
  readonly queryLabel: string;
  readonly payloadJson: string;
  readonly cachedAtIso: string;
  readonly lastAccessedAtIso: string;
  readonly ttlMs: number;
  readonly lawId?: string;
  readonly lawTitle?: string;
  readonly lawNum?: string;
}

export const EGOV_CACHE_POLICY = {
  SEARCH_TTL_MS: 30 * 24 * 60 * 60 * 1000, // 30日（タイトル検索・キーワード検索）
  DOCUMENT_TTL_MS: 90 * 24 * 60 * 60 * 1000, // 90日（法令本文）
  REVISION_TTL_MS: 90 * 24 * 60 * 60 * 1000, // 90日（改正履歴）
  MAX_SEARCH_ENTRIES: 150,
  MAX_LAW_TEXT_ENTRIES: 80,
  MAX_REVISION_ENTRIES: 80,
} as const;

export interface IndexedDbVaultStore {
  putChunk(record: StoredEncryptedChunkRecord): Promise<Result<void>>;
  getChunk(key: string): Promise<Result<StoredEncryptedChunkRecord | null>>;
  listKeysByPrefix(prefix: string): Promise<Result<readonly string[]>>;
  deleteChunk(key: string): Promise<Result<void>>;
  putEncryptedBlob(blobId: string, bytes: Uint8Array): Promise<Result<void>>;
  getEncryptedBlob(blobId: string): Promise<Result<Uint8Array | null>>;
  deleteEncryptedBlob(blobId: string): Promise<Result<void>>;
  putPublicLawCache(record: PublicLawCacheRecord): Promise<Result<void>>;
  getPublicLawCache(lawId: string): Promise<Result<PublicLawCacheRecord | null>>;
  listPublicLawCache(): Promise<Result<readonly PublicLawCacheRecord[]>>;
  deletePublicLawCache(lawId: string): Promise<Result<void>>;
  clearPublicLawCache(): Promise<Result<void>>;
  putEgovCacheEntry(record: EgovCacheEntryRecord): Promise<Result<void>>;
  getEgovCacheEntry(cacheKey: string, accessedAtIso?: string): Promise<Result<EgovCacheEntryRecord | null>>;
  listEgovCacheEntries(kind?: EgovCacheEntryKind): Promise<Result<readonly EgovCacheEntryRecord[]>>;
  deleteEgovCacheEntry(cacheKey: string): Promise<Result<void>>;
  clearEgovCache(): Promise<Result<void>>;
  estimateStorageQuota(): Promise<Result<{ readonly usageBytes: number; readonly quotaBytes: number }>>;
  clearAllLocalData(): Promise<Result<void>>;
}

// アクティブKV/Blobストア互換契約（IndexedDbVaultStoreContract）
export interface IndexedDbVaultStoreContract {
  set(bucket: 'kv' | 'blobs', key: string, value: unknown): Promise<Result<true>>;
  get<T>(bucket: 'kv' | 'blobs', key: string): Promise<Result<T | undefined>>;
  remove(bucket: 'kv' | 'blobs', key: string): Promise<Result<true>>;
  listKeys(bucket: 'kv' | 'blobs'): Promise<Result<readonly string[]>>;
  clearAll(): Promise<Result<true>>;
}
```
- **入力 (Inputs)**: 暗号化済チャンクレコード、プレフィックスキー、暗号化 Blob バイト列、公開法令キャッシュレコード、削除対象 `lawId`。
- **出力 (Outputs)**: 読込レコード（未存在は `null`）、キー一覧、`lawId` 昇順ソート済の公開法令キャッシュ一覧、推定使用量/上限。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空キー、空 `blobId`、`envelope.ciphertextBase64` 空、空 `lawId` / 空 `normalizedDocumentJson`。
  - `QUOTA_EXCEEDED`: IndexedDB `QuotaExceededError`。
  - `EXTERNAL_IO_ERROR`: IndexedDB 非対応・トランザクション中断・破損。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 暗号化済の `CascadeEnvelope` または暗号化済 Blob バイト列、もしくは公開 e-Gov 法令ドキュメントが渡されること。
- 全消去（`clearAllLocalData` / `IndexedDbVaultStoreContract.clearAll`）および公開法令キャッシュ全消去（`clearPublicLawCache`）は確認モーダル承認後に呼び出すこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- IndexedDB の全 `DOMException` を捕捉し `QUOTA_EXCEEDED` / `EXTERNAL_IO_ERROR` の型安全 `Result` へ変換する（未捕捉例外ゼロ）。
- 暗号化チャンク用ストアと公開法令キャッシュ用ストアを物理分離し、公開法令キャッシュ以外の平文保存を構造的に防止する。
- `IndexedDbVaultStoreContract.clearAll()` は単一の `readwrite` トランザクション内で `kv_encrypted` と `encrypted_blobs` の両ストアを完全消去し、IndexedDB 非対応やトランザクション失敗時は `src/domain/contracts.ts` 互換 `Result`（`NO_STORAGE_CAPACITY` / `INVALID_INPUT`、未捕捉例外ゼロ）を返す。
- `clearPublicLawCache` および `deletePublicLawCache` は `public_law_cache` ストアのみを対象とし、`encrypted_chunks` / `encrypted_blobs` を一切変更しない。
- `listPublicLawCache` は `lawId` の昇順（`localeCompare` / UTF-16 昇順）で決定論的に返却する。
- 未存在キーの取得はエラーとせず `ok(null)` を返す。

- **Rev.3 金庫外独立・非暗号化グローバル e-Gov 全 4 種キャッシュ不変条件（`REQ-152`, `REQ-155`）**:
  - **金庫外物理分離・同期/バックアップ完全除外**: `public_law_cache` ストアは暗号化金庫（`encrypted_chunks` / `encrypted_blobs`）とは物理分離された**金庫外グローバルキャッシュ（非暗号化・公開法令データ専用・事案横断共有・人間検索/AI検索共通）**とし、E2EE チャンク・クラウド同期・ローカルバックアップ・事案エクスポートの対象から完全に除外する（金庫の肥大化を構造的に防止する）。
  - `putEgovCacheEntry`: `cacheKey` / `queryLabel` / `payloadJson` / `cachedAtIso` / `lastAccessedAtIso` が空または `kind` が規定 4 種以外、`ttlMs <= 0` の場合は `INVALID_INPUT` で拒否する。保存先は `public_law_cache` ストアのみとし、`EGOV_CACHE_POLICY`（検索系 TTL `30日`・法令本文 TTL `90日`・改正履歴 TTL `90日`）の種別別上限（`title-search` + `keyword-search` 合算最大 `150` 件、`law-data` 最大 `80` 件、`law-revisions` 最大 `80` 件）を超過した場合は `lastAccessedAtIso` 最古のエントリから決定論的に LRU 退避する。
  - `getEgovCacheEntry(cacheKey, accessedAtIso?)`: 未存在は `ok(null)`。存在し `accessedAtIso` が指定された場合は `lastAccessedAtIso` を更新保存してから返却する。
  - `listEgovCacheEntries(kind?)`: `kind` 指定時は該当種別のみ、省略時は全 4 種を `lastAccessedAtIso` 降順（同値時は `cacheKey` 昇順）で返却する。
  - `deleteEgovCacheEntry` / `clearEgovCache` は `public_law_cache` ストアの e-Gov キャッシュエントリのみを対象とし、`encrypted_chunks` / `encrypted_blobs` へ一切干渉しない。
  - `clearAllLocalData()` は金庫完全削除時に `encrypted_chunks`・`encrypted_blobs` に加えて `public_law_cache`（検索履歴プライバシー保護のため）も確実に全消去する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型のみ）。
- **交換境界**: ローカル永続基盤を OPFS や SQLite-WASM へ移行する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧 `cloudStorageAdapter.ts` のように IndexedDB・Google Drive・Dropbox・R2 を1ファイルへ混在させる案、`AiAndLawView.tsx` から直接 `indexedDB.open` を呼び出す案、e-Gov キャッシュを暗号化金庫内やチャットセッション内へ埋め込む案（金庫肥大化＆事案/AI/人横断再利用不可）、および `localStorage` やメモリのみに置く案。
- **棄却理由**: ローカル IndexedDB は Mode A 必須基盤であり、e-Gov 全 4 種キャッシュを金庫外 `public_law_cache` ストアへ長期 TTL（30日/90日）・LRU（150/80/80）制御付きで独立配置することで、e-Gov サーバー負荷軽減・金庫肥大化防止・AI/人間/事案横断再利用・完全削除時プライバシー保護を同時に達成する。
- **改定（Rev.3 / v1.9 `REQ-152`）**: `EgovCacheEntryKind` / `EgovCacheEntryRecord` / `EGOV_CACHE_POLICY`（30日/90日/90日・150/80/80）と全 4 種キャッシュ操作 5 メソッドおよび `clearAllLocalData` 時の `public_law_cache` 同時消去不変条件を追加。

## 6. ステータス（v1.9 Rev.3）
- **現在フェーズ**: v1.9 Rev.3 Phase 1（IF設計起草完了・Phase 2 IF監査待ち）。
