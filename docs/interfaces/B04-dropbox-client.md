# IF定義書: B-04 DropboxClient

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-04`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-storage`
- **目標契約ファイル**: `src/adapters/storage/dropboxClient.contract.ts`
- **選択理由**: サーバー側秘密鍵を不要とする OAuth 2.0 PKCE 認証と Dropbox App Folder 固有の `Dropbox-API-Arg` ヘッダ・`rev` 楽観ロックを境界隔離するため。
- **責務の要約**: Dropbox App Folder に対し OAuth 2.0 PKCE 認証フローおよび暗号化ファイル送受信・rev/ETag 確認・削除を行う。
- **非責務 (Non-Responsibilities)**:
  - サーバー側 client_secret の保持・使用（PKCE 必須）
  - 他クラウド通信・保存先ルーティング判断（`D-26` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface DropboxPkceAuthParams {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeVerifier: string;
  readonly state: string;
}

export interface DropboxRemoteMeta {
  readonly pathLower: string;
  readonly rev: string;
  readonly sizeBytes: number;
  readonly serverModifiedIso: string;
}

export interface DropboxClient {
  buildPkceAuthorizeUrl(params: DropboxPkceAuthParams): Promise<Result<string>>;
  exchangePkceCode(input: {
    readonly clientId: string;
    readonly redirectUri: string;
    readonly code: string;
    readonly codeVerifier: string;
  }): Promise<Result<{ readonly accessToken: string; readonly expiresInSec: number }>>;
  getSpaceUsage(accessToken: string): Promise<Result<{ readonly usedBytes: number; readonly allocatedBytes: number; readonly remainingBytes: number }>>;
  uploadEncryptedFile(input: {
    readonly accessToken: string;
    readonly appFolderPath: string; // must start with "/"
    readonly encryptedBytes: Uint8Array;
    readonly expectedRev?: string;
  }): Promise<Result<DropboxRemoteMeta>>;
  downloadEncryptedFile(accessToken: string, appFolderPath: string): Promise<Result<{ readonly meta: DropboxRemoteMeta; readonly bytes: Uint8Array }>>;
  listFolderFiles(accessToken: string, folderPath?: string): Promise<Result<readonly DropboxRemoteMeta[]>>;
  deleteFile(accessToken: string, appFolderPath: string): Promise<Result<void>>;
}
```
- **入力 (Inputs)**: PKCE パラメータ（`codeVerifier` は 43〜128 文字）、アクセストークン、App Folder パス、暗号化バイト列、期待 `rev`。
- **出力 (Outputs)**: 認可 URL、トークン、残容量、リモートメタ、暗号化バイト列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `codeVerifier` 長範囲外、`/` で始まらないパス、`..` パストラバーサル。
  - `AUTHENTICATION_FAILED` / `CONFLICT`（`rev` 不一致）/ `QUOTA_EXCEEDED` / `NOT_FOUND` / `TIMEOUT` / `EXTERNAL_IO_ERROR`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- PKCE の `state` / `codeVerifier` のブラウザセッション照合（CSRF 検証）が呼び出し元で行われること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- PKCE `code_challenge_method=S256` を強制し、`plain` やサーバー秘密鍵フローを使用しない。
- `Dropbox-API-Arg` ヘッダの非 ASCII 文字を安全な `\uXXXX` エスケープでエンコードする。
- `expectedRev` 指定時は `mode: { ".tag": "update", "update": expectedRev }` により上書き競合を検知し `CONFLICT` へ変換する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型のみ）。
- **交換境界**: Dropbox API v2 仕様変更時に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: Vercel サーバー側に Dropbox `client_secret` を保持してトークン交換する案。
- **棄却理由**: サーバー側へ他者アカウントの資格情報・トークンを通過させず、Vercel Hobby 無料枠および Fork セルフホストの運用負荷をゼロにするため PKCE 直接通信を採用した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
