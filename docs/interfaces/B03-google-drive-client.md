# IF定義書: B-03 GoogleDriveClient

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-03`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-storage`
- **目標契約ファイル**: `src/adapters/storage/googleDriveClient.contract.ts`
- **選択理由**: Google Drive API v3（`drive.file` 非機密スコープ・BYO Client ID 対応）固有の通信・マルチパートアップロード・残容量取得・ETag 検証を境界隔離するため。
- **責務の要約**: Google Drive API（`drive.file` スコープ・BYO Client ID 対応）で残容量取得・暗号化ファイル送受信・ETag 確認・削除を行う。
- **非責務 (Non-Responsibilities)**:
  - 他クラウドプロバイダ通信（`B-04`, `B-05` の責務）
  - 残容量に基づく保存先ルーティング判断（`D-26` の責務）
  - 暗号化・復号（`B-01` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface DriveRemoteObjectMeta {
  readonly fileId: string;
  readonly name: string;
  readonly sizeBytes: number;
  readonly etagOrMd5: string;
  readonly modifiedTimeIso: string;
}

export interface DriveByoOAuthParams {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
}

export interface GoogleDriveClient {
  buildByoOAuthAuthorizeUrl(params: DriveByoOAuthParams): Result<string>;
  getQuota(accessToken: string): Promise<Result<{ readonly limitBytes: number; readonly usageBytes: number; readonly remainingBytes: number }>>;
  uploadEncryptedFile(input: {
    readonly accessToken: string;
    readonly fileName: string;
    readonly encryptedBytes: Uint8Array;
    readonly existingFileId?: string;
    readonly expectedEtag?: string;
  }): Promise<Result<DriveRemoteObjectMeta>>;
  downloadEncryptedFile(accessToken: string, fileId: string): Promise<Result<{ readonly meta: DriveRemoteObjectMeta; readonly bytes: Uint8Array }>>;
  listAppFiles(accessToken: string): Promise<Result<readonly DriveRemoteObjectMeta[]>>;
  deleteFile(accessToken: string, fileId: string): Promise<Result<void>>;
}
```
- **入力 (Inputs)**: BYO Google OAuth Client ID・Redirect URI・CSRF 用 `state`、ユーザー自身の Google OAuth アクセストークン（`drive.file`）、ファイル名・暗号化バイト列・既存 FileID / 期待 ETag。
- **出力 (Outputs)**: `drive.file` 固定の BYO OAuth 認可 URL、残容量情報、リモートファイルメタデータ、暗号化バイト列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空 `clientId` / 空 `state` / 非 HTTPS（localhost 除く）`redirectUri`、空トークン、空ファイル名、空バイト列。
  - `AUTHENTICATION_FAILED`: HTTP 401（トークン失効）。
  - `AUTHORIZATION_DENIED`: HTTP 403（スコープ不足）。
  - `NOT_FOUND`: HTTP 404。
  - `CONFLICT`: `If-Match` / ETag 不一致（HTTP 412）。
  - `QUOTA_EXCEEDED`: Google Drive 容量不足。
  - `TIMEOUT` / `EXTERNAL_IO_ERROR`: ネットワーク・5xx 障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- Mode B またはマルチクラウド併用が有効であり、OAuth `state` の CSRF 照合およびトークンのメモリ保持が呼び出し元で行われること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `buildByoOAuthAuthorizeUrl` はスコープを `https://www.googleapis.com/auth/drive.file` に厳密固定し、`redirectUri` は HTTPS または `localhost`/`127.0.0.1` のみ許可する。
- 送信データは暗号化済バイト列のみ扱い、アクセストークンをエラーメッセージやログへ一切含めない。
- HTTP ステータスコードを漏れなく型安全 `DomainErrorCode` へ変換し、`fetch` 例外を外部へ投げない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型のみ）。
- **交換境界**: Google Drive API バージョン変更や通信クライアント差し替え時に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 広範な `drive` フルアクセススコープを採用する案。
- **棄却理由**: 最小権限原則および Google OAuth 非機密スコープ審査負荷軽減のため、`drive.file`（本アプリ作成ファイル限定）を固定仕様とした。
- **Phase 2 改定記録（Batch 3）**: Mode B で Firebase を介さず利用者自身の Google OAuth Client ID から直接 `drive.file` トークンを取得できるよう `buildByoOAuthAuthorizeUrl` を `B-03` 契約へ追加。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
