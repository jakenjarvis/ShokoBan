# IF定義書: B-06 FirebaseVaultGateway

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-06`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-firebase`
- **目標契約ファイル**: `src/adapters/firebase/firebaseVaultGateway.contract.ts`
- **選択理由**: Firebase Auth・`/system/instanceConfig` オーナー限定ロック・BYO Firebase 動的接続・暗号化チャンク/限定共有 CRUD・`onSnapshot` 購読という Firebase SDK 境界を一元隔離するため。
- **責務の要約**: Firebase Auth（Google ログイン・認証済メール確認）・`/system/instanceConfig` オーナーロック取得/照合・BYO Firebase 動的接続・暗号化チャンク/限定共有の CRUD および `onSnapshot` 購読を行う。
- **非責務 (Non-Responsibilities)**:
  - 運用モード選択（Mode A/B/C-1/C-2）のビジネス判断（`O-01` の責務）
  - チャンクの暗号化・復号（`B-01` の責務）
  - BYO Firebase 設定の形式検証規則（`D-30` へ委譲）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface FirebaseAuthUserSummary {
  readonly uid: string;
  readonly emailVerified: boolean;
  readonly email?: string | null;
  readonly displayName?: string | null;
  readonly driveAccessToken?: string | null;
}

export interface FirebaseSignInOptions {
  readonly requestDriveScope?: boolean;
}

export type FirebaseAuthStateSnapshot =
  | {
      readonly status: 'signed-out';
      readonly user: null;
      readonly driveAccessToken: null;
    }
  | {
      readonly status: 'signed-in';
      readonly user: FirebaseAuthUserSummary;
      readonly driveAccessToken: string | null;
    };

export interface InstanceOwnerLockState {
  readonly initialized: boolean;
  readonly ownerUid: string | null;
  readonly allowPublicSignup: boolean;
}

export interface FirestoreEncryptedChunkDoc {
  readonly ownerId: string;
  readonly scope: VaultScope;
  readonly caseId: string;
  readonly chunkType: 'vault-config' | 'global-masters' | 'case-index' | 'case-chunk';
  readonly revision: number;
  readonly envelope: CascadeEnvelope;
}

export interface FetchedScopedShareResult {
  readonly envelope: CascadeEnvelope;
  readonly permission: SharePermissionMode;
  readonly remainingViewsAfterThis: number; // Math.max(0, maxViews - viewCount)
  readonly passcodeRequired: boolean; // record.spec.passcodeRequired
  readonly maxViews: number; // record.spec.maxViews
  readonly viewCount: number; // インクリメント後の閲覧回数（record.viewCount + 1）
  readonly expiresAtIso: string; // record.spec.expiresAtIso
}

export interface FirebaseVaultGateway {
  connectDefaultOrByo(byoConfig?: ByoFirebasePublicConfig): Promise<Result<{ readonly projectId: string; readonly isByo: boolean }>>;
  testConnection(): Promise<Result<{ readonly reachable: boolean }>>;
  subscribeAuthState(
    onAuthChange: (snapshot: FirebaseAuthStateSnapshot) => void,
  ): Result<() => void>;
  signInWithGoogle(options?: FirebaseSignInOptions): Promise<Result<FirebaseAuthUserSummary>>;
  signOut(): Promise<Result<void>>;
  readOrClaimOwnerLock(currentUser: FirebaseAuthUserSummary): Promise<Result<{ readonly state: InstanceOwnerLockState; readonly isAuthorizedTenant: boolean }>>;
  writeEncryptedChunk(path: VaultChunkPath, doc: FirestoreEncryptedChunkDoc): Promise<Result<void>>;
  readEncryptedChunk(path: VaultChunkPath): Promise<Result<FirestoreEncryptedChunkDoc | null>>;
  subscribeGlobalChunks(
    userId: string,
    onUpdate: (chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>) => void,
    onError: (err: DomainError) => void,
  ): Result<() => void>;
  subscribeEncryptedChunks(
    userId: string,
    caseId: string,
    onUpdate: (chunkId: string, doc: FirestoreEncryptedChunkDoc) => void,
    onError: (err: DomainError) => void,
  ): Result<() => void>;
  deleteCaseChunks(
    userId: string,
    caseId: string,
  ): Promise<Result<{ readonly deletedCount: number }>>;
  createScopedShare(shareId: string, ownerId: string, spec: ScopedShareSpec, envelope: CascadeEnvelope): Promise<Result<void>>;
  fetchAndIncrementScopedShare(shareId: string): Promise<Result<FetchedScopedShareResult>>;
  revokeScopedShare(shareId: string): Promise<Result<void>>;
}
```
- **入力 (Inputs)**: 任意 BYO Firebase 設定、認証オプション（`requestDriveScope`）、認証ユーザー、暗号化チャンクドキュメント、限定共有ドキュメント。
- **出力 (Outputs)**: 接続情報・到達性、認証状態購読解除関数、オーナーロック状態とアクセス可否、暗号化チャンク（共通/事案）、購読解除関数、事案チャンク削除件数、限定共有エンベロープおよびアクセス属性。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: ID 正規表現（`^[a-zA-Z0-9_-]{1,128}$`）違反、`ciphertextBase64 > 750000` bytes。
  - `AUTHENTICATION_FAILED`: 未ログインまたは `emailVerified === false`。
  - `OWNER_LOCK_MISMATCH`: 標準ホストで `allowPublicSignup === false && uid !== ownerUid`。
  - `AUTHORIZATION_DENIED`: Firestore `permission-denied`（Dirty Dozen 防御含む）。
  - `NOT_FOUND`: 指定された限定共有が存在しない。
  - `TERMINAL_STATE_LOCKED`: 失効済・上限到達済・期限切れの限定共有。
  - `EXTERNAL_IO_ERROR` / `TIMEOUT`: ネットワーク障害、到達性確認失敗、購読初期化失敗。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- Mode C-1 または Mode C-2 が選択されていること（Mode A/B では本ゲートウェイを一切呼び出さない。ただしゲスト共有リンク閲覧時は `fetchAndIncrementScopedShare` のみ許可）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 書込前に `firebase-blueprint.json` および `security_spec.md` の全フィールド制約（`hasOnly`・`ciphertextBase64 <= 750000`・ID 正規表現・`serverTimestamp()`）を満たすペイロードのみ送信する。
- `/system/instanceConfig` には `ownerUid`, `allowPublicSignup`, `createdAt` のみを記録し、メールアドレス等の PII を一切書き込まない。
- `/shares/{shareId}` 取得時は `viewCount` を `+1` 単調増加（`nextViewCount = record.viewCount + 1`）＋`lastAccessedAt: serverTimestamp()` のみ更新し、`list` クエリを絶対に発行しない。返却する `FetchedScopedShareResult` は `viewCount: nextViewCount`（インクリメント後値）、`maxViews: record.spec.maxViews`、`remainingViewsAfterThis: Math.max(0, record.spec.maxViews - nextViewCount)`、`passcodeRequired: record.spec.passcodeRequired`、`expiresAtIso: record.spec.expiresAtIso` を必ず保証する。
- `FirebaseAuthStateSnapshot` は判別共用体（`status: 'signed-out' | 'signed-in'`）とし、未認証状態では `user: null` かつ `driveAccessToken: null` を型レベルおよび実行時に強制する。Google Drive アクセストークンはメモリ内のみに保持し、`localStorage` / `sessionStorage` / Firestore へ一切永続化しない。
- `FirebaseSdkPort` は `testConnection`・`subscribeAuthState`・`subscribeGlobalChunks`・`deleteCaseChunks` をすべて必須メソッドとして要求し、不完全な SDK 実装をコンパイル時に排除する。
- `testConnection()` は SDK 到達性チェック結果を `ok({ reachable })` として返し、ネットワーク・タイムアウト例外を `err(EXTERNAL_IO_ERROR | TIMEOUT)` へ正規化する。
- `subscribeGlobalChunks` および `deleteCaseChunks` は `userId` / `caseId` の ID 正規表現を必ず事前検証し、`ownerId == userId` 制約付きクエリのみ発行する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-29`（限定共有仕様検証）、`D-30`（BYO Firebase 設定検証）。
- **交換境界**: Firebase SDK メジャー刷新や代替リアルタイム BaaS へ置換する場合に交換する。ブラウザ実環境向け SDK 実装は `src/adapters/firebase/browserFirebaseSdkPort.ts` へ隔離する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: Firestore への書込を複数の UI コンポーネントや Store から直接 `setDoc` する案、および旧 `src/adapters/firebaseAdapter.ts` を残置して二重管理する案。
- **棄却理由**: `security_spec.md` の 5 大データ不変条件と BYO Firebase 動的切替・オーナーロック判定を確実に一貫適用するため、単一ゲートウェイ `B-06` へ集約した。
- **Phase 2 リファクタリング記録**: `scope: 'case'` 時の `caseId` 欠落を型レベルで防ぐため、チャンクパス引数を共通型 `VaultChunkPath`（判別共用体 `VaultScopeRef` 内包）へ統一した。
- **Wave 8 Phase 1 改定（REQ-086）**: 旧 `src/adapters/firebaseAdapter.ts` の完全廃止に向け、`testConnection`・`subscribeAuthState`・`subscribeGlobalChunks`・`deleteCaseChunks`・Google Drive スコープ任意取得および共有メタデータ返却を `B-06` 契約へ正規統合。
- **Wave 8 Phase 3 リファクタリング（F-01 対応）**: `FirebaseAuthStateSnapshot` を判別共用体へ昇格し未認証時トークン残留を型レベルで禁止。`FirebaseSdkPort` の新設 4 メソッドを必須化し、旧語彙ドリフト型（`InstanceLockStatus` / `StoredChunkDoc`）を契約から削除、`FetchedScopedShareResult` のインクリメント後数値規約を明文化。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **Wave 8 ステータス**: Phase 1〜8 全工程完了（Phase 2 最終再監査 Pass → Phase 4〜8 全検証ゲート通過・確定 SSOT）。
