# IF定義書: B-05 R2SigV4Client

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-05`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-storage`
- **目標契約ファイル**: `src/adapters/storage/r2SigV4Client.contract.ts`
- **選択理由**: Cloudflare R2 / S3 互換オブジェクトストレージへのブラウザ直接通信に必要な AWS Signature Version 4 署名計算・ETag 検証・CORS 到達性確認を境界隔離するため。
- **責務の要約**: Cloudflare R2 / S3 互換ストレージへブラウザ内 AWS SigV4 署名による直接 PUT/GET/DELETE/LIST・CORS 到達性確認を行う。
- **非責務 (Non-Responsibilities)**:
  - R2 アクセスキー・シークレットキーの平文永続化（金庫内暗号化保存は `O-01`/`O-03` の責務）
  - 他クラウド通信・保存先ルーティング判断・契約容量上限ポリシー管理（`D-26`, `O-03` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface R2ConnectionConfig {
  readonly endpointUrl: string; // https://...
  readonly bucketName: string;
  readonly region: string; // R2 は "auto"
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface R2ObjectMeta {
  readonly objectKey: string;
  readonly etag: string;
  readonly sizeBytes: number;
  readonly lastModifiedIso?: string;
}

export interface R2SigV4Client {
  putEncryptedObject(input: {
    readonly config: R2ConnectionConfig;
    readonly objectKey: string;
    readonly encryptedBytes: Uint8Array;
    readonly expectedEtag?: string;
    readonly signingDateIso: string; // テスト容易性のため注入可
  }): Promise<Result<R2ObjectMeta>>;
  getEncryptedObject(
    config: R2ConnectionConfig,
    objectKey: string,
    signingDateIso: string,
  ): Promise<Result<{ readonly meta: R2ObjectMeta; readonly bytes: Uint8Array }>>;
  listObjects(
    config: R2ConnectionConfig,
    prefix: string,
    signingDateIso: string,
  ): Promise<Result<readonly R2ObjectMeta[]>>;
  deleteObject(
    config: R2ConnectionConfig,
    objectKey: string,
    signingDateIso: string,
  ): Promise<Result<void>>;
  checkCorsReachability(config: R2ConnectionConfig, signingDateIso: string): Promise<Result<{ readonly reachable: boolean }>>;
}
```
- **入力 (Inputs)**: 接続設定（エンドポイント・バケット・鍵）、オブジェクトキーまたはプレフィックス（空文字許容）、暗号化バイト列、署名基準時刻。
- **出力 (Outputs)**: オブジェクトメタ（ETag・サイズ・任意最終更新日時）、`objectKey` 昇順の一覧、取得バイト列、CORS 到達結果。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `https:` 以外の `endpointUrl`、空バケット/空キー、パストラバーサル `..`（`objectKey` および `listObjects` の `prefix` 双方で拒否）、不正な `signingDateIso`。
  - `AUTHENTICATION_FAILED`（HTTP 403 SignatureDoesNotMatch）/ `NOT_FOUND`（404）/ `CONFLICT`（412）/ `TIMEOUT` / `EXTERNAL_IO_ERROR`（CORS 拒否・`<ListBucketResult>` 欠落や不正 `<Contents>` を含む不正 XML 応答）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- R2 資格情報が復号済金庫から一時供給され、使用後に呼び出し元で参照破棄されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `endpointUrl` は `https:` スキームのみ許可する（平文 HTTP による資格情報・通信露出禁止）。
- `secretAccessKey` および署名ヘッダをエラー文言・ログへ一切出力しない。
- `x-amz-content-sha256` と正規化リクエストの HMAC-SHA256 署名連鎖を AWS SigV4 仕様どおりに計算する。`listObjects` の `CanonicalQueryString` は RFC 3986 準拠エンコード（`~` 非エンコード・空白は `%20`）でキー名昇順に正規化し、`prefix` が空文字の場合は `list-type=2` のみ、非空の場合は `list-type=2&prefix=<encoded>` を署名対象および実リクエスト URL 双方へ一致適用する。
- `listObjects` は S3 `ListObjectsV2` XML 応答に `<ListBucketResult` ルート要素が含まれることを必須検証（欠落時は `EXTERNAL_IO_ERROR`）したうえで、各 `<Contents>` から `<Key>`・`<ETag>`・`<Size>`・`<LastModified>` を DOM/eval 非依存で安全抽出し、主要 XML エンティティ（`&amp;` / `&lt;` / `&gt;` / `&quot;` / `&apos;`）を復元して `<ETag>` の前後ダブルクォートを除去する。`<Key>` 空文字または `<Size>` が非負整数でない破損 `<Contents>` は `EXTERNAL_IO_ERROR` で拒否し、正常一覧を `objectKey` 辞書順昇順で決定論返却する（`<Contents>` 0 件の有効応答は空配列 `ok([])`）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（SHA-256 算出）。
- **交換境界**: S3 互換ストレージ向け Presigned URL 方式やマルチパートアップロード（5GB 超対応）・ページネーション継続（`ContinuationToken`）へ拡張する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① サーバー側 API 経由で R2 へプロキシ転送する案。② Mode B 同期時の R2 実使用量を `10 GiB` ハードコード固定値のまま放置する案。
- **棄却理由**: ① Vercel Serverless の 4.5MB ペイロード制限および R2 秘密鍵のサーバー通過を避けるためブラウザ内 SigV4 直接通信を採用した。② Wave 4 Phase 1（REQ-002, REQ-023）では、S3 互換 `ListObjectsV2` による `listObjects` を `B-05` へ追加した。Wave 4 Phase 3（F-06）では、`prefix` パストラバーサル拒否、空 `prefix` 時の SigV4 クエリ正規化、`<ETag>` クォート除去、および不正 XML 拒否規則を決定論的に厳密化した。

## 6. ステータス（Wave 4 改定）
- **現在フェーズ**: Wave 4 Phase 8（検証）完了（Phase 1〜8 全独立フェーズ通過・全検証ゲート Pass）。
