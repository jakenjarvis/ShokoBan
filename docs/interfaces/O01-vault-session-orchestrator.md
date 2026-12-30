# IF定義書: O-01 VaultSessionOrchestrator (Rev.4)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-01`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/vaultSessionOrchestrator.contract.ts`
- **選択理由**: 4運用モード切替・認証・オーナーロック・金庫解錠/画面隠しカバー/自動ロック/バックグラウンド自動ロック/完全ロック・パスフレーズ変更という「外部コンテキスト判断と実行順序」を、下位暗号/認証計算から分離して明示調停するため。
- **責務の要約**: 運用モード選択（Mode A/B/C-1/C-2）、認証・オーナーロック確認、金庫初期化/解錠/画面隠しカバー（鍵保持・再認証猶予連携）/無操作自動ロック・バックグラウンド自動ロック（`visibilitychange` 連携・4段階設定 `disabled` / `immediate` / `1m` / `5m`）・タブ終了時無条件即時 Zeroize（`pagehide`）/完全ロック（鍵即時Zeroize）、パスフレーズ変更（MVK再ラップ）、マスターパスフレーズ本人再認証（Argon2id＋MVK検証＋即時Zeroize）、Argon2id パラメータ再設定、自動ロック時間＆バックグラウンド自動ロック方針更新、24語リカバリー復元を調停する。
- **非責務 (Non-Responsibilities)**:
  - AEAD/Argon2id/鍵ラップ計算の直接記述（`D-01`, `D-03`, `B-01` へ委譲）
  - 事案データ（証跡・文書・チャット等）の CRUD（`O-02` の責務）
  - 時系列・期限・金銭台帳・関係図の分析計算（`O-07` の責務）
  - DOM 描画およびブラウザ `document` / `window` イベントリスナー登録（UI 層の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface VaultSessionBase {
  readonly operationMode: OperationMode;
  readonly autoLockMinutes: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
  readonly lastActivityEpochMs: number;
}

/**
 * 暗黙の boolean / null 組み合わせによる不正状態（例: unlocked なのに tenantUid が null 等）を
 * 型レベルで排除する判別共用体ステートマシン。
 */
export type VaultSessionState =
  | (VaultSessionBase & {
      readonly status: 'uninitialized';
      readonly tenantUid: string | null;
    })
  | (VaultSessionBase & {
      readonly status: 'locked';
      readonly tenantUid: string | null;
      readonly isOwnerLockVerified: boolean;
    })
  | (VaultSessionBase & {
      readonly status: 'unlocking';
      readonly tenantUid: string | null;
    })
  | (VaultSessionBase & {
      readonly status: 'unlocked';
      readonly tenantUid: string;
      readonly isOwnerLockVerified: boolean;
      readonly unlockedAtEpochMs: number;
      readonly isPrivacyCoverActive?: boolean;
    })
  | (VaultSessionBase & {
      readonly status: 'owner-lock-blocked';
      readonly attemptedUid: string;
      readonly blockedReasonCode: 'OWNER_LOCK_MISMATCH';
    });

export type OperationModeSelection =
  | { readonly mode: 'mode-a-local' }
  | { readonly mode: 'mode-b-byo-cloud' }
  | { readonly mode: 'mode-c1-byo-firebase'; readonly byoFirebase: ByoFirebasePublicConfig }
  | { readonly mode: 'mode-c2-owner-firebase' };

export interface VaultInitOptions {
  readonly deviceMemoryGiB?: number | null;
  readonly argon2Params?: Partial<Argon2Params>;
  readonly autoLockMinutes?: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
}

export interface VaultInitResult {
  readonly recoveryWords: readonly string[];
  readonly appliedArgon2Params: Argon2Params;
  readonly appliedAutoLockMinutes: number;
  readonly appliedBackgroundLockPolicy?: BackgroundLockPolicy;
}

export interface VaultSessionOrchestrator {
  getState(): VaultSessionState;
  getActiveArgon2Params(): Argon2Params | null;
  selectOperationMode(selection: OperationModeSelection): Promise<Result<VaultSessionState>>;
  signInAndVerifyOwnerLock(): Promise<Result<VaultSessionState>>;
  initializeNewVault(
    passphrase: string,
    options?: VaultInitOptions,
  ): Promise<Result<VaultInitResult>>;
  unlockVault(passphrase: string): Promise<Result<void>>;
  recoverVaultWith24Words(recoveryWordsText: string, newPassphrase: string): Promise<Result<void>>;
  changePassphrase(currentPassphrase: string, newPassphrase: string): Promise<Result<void>>;
  verifyMasterPassphrase?(passphrase: string): Promise<Result<void>>;
  updateArgon2Parameters(
    currentPassphrase: string,
    nextParams: Argon2Params,
  ): Promise<Result<{ readonly appliedArgon2Params: Argon2Params }>>;
  updateAutoLockMinutes(minutes: number): Result<number>;
  updateBackgroundLockPolicy?(policy: BackgroundLockPolicy): Result<BackgroundLockPolicy>;
  activatePrivacyCover?(): Result<VaultSessionState>;
  dismissPrivacyCover?(): Result<VaultSessionState>;
  lockVaultImmediately(): void;
  recordUserActivity(nowEpochMs: number): void;
  evaluateAutoLock(nowEpochMs: number): boolean;
  handleVisibilityChange?(isHidden: boolean, nowEpochMs: number): boolean;
  evaluateBackgroundAutoLock?(nowEpochMs: number): boolean;
  handlePageHide?(): void;
}
```
- **入力 (Inputs)**: 運用モード選択（Mode C-1 時は BYO Firebase 公開設定を型レベル必須化）、パスフレーズ、初回初期化オプション（`deviceMemoryGiB`・カスタム Argon2id パラメータ・初期自動ロック時間・初期バックグラウンド自動ロック方針）、Argon2id パラメータ変更要求、自動ロック分数、バックグラウンド自動ロック方針（`'disabled' | 'immediate' | '1m' | '5m'`）、タブ非表示状態（`isHidden`）、24語リカバリーフレーズ、現在時刻。
- **出力 (Outputs)**: 判別共用体ステートマシン `VaultSessionState`、現在適用中の Argon2id パラメータ（鍵素材は非公開）、初回発行 24 語リカバリーフレーズ＋適用済 Argon2id/自動ロック設定、自動ロック・バックグラウンド自動ロック実施判定。
- **想定内エラー (Result Errors)**:
  - `OWNER_LOCK_MISMATCH`: 標準ホストで非オーナーログイン検出（Mode A/B/C-1 への安全な切替案内を返却）、または `status === 'owner-lock-blocked'` 状態での `updateAutoLockMinutes` / `updateBackgroundLockPolicy` 呼び出し。
  - `AUTHORIZATION_DENIED`: 未解錠状態（`status !== 'unlocked'`）での `changePassphrase` / `verifyMasterPassphrase` / `updateArgon2Parameters` 呼び出し。
  - `AUTHENTICATION_FAILED`: `currentPassphrase` または `verifyMasterPassphrase` の `passphrase` 不一致。
  - `INVALID_INPUT`: パスフレーズ 8 文字未満（初期化/変更/復元時）、空・空白のみの `currentPassphrase` / `passphrase`（変更/本人再認証/Argon2id 再設定時）、Argon2id 安全下限割れ/上限超過（`D-30` 検証）、`autoLockMinutes` 範囲外（`D-30` 検証）、`backgroundLockPolicy` 規定外値（`D-30` 検証）。
  - `CRYPTO_FAILURE` / `NOT_FOUND` / `TIMEOUT`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 運用モードが Mode A（外部通信ゼロ）/ B / C-1 / C-2 のいずれか。
- Mode C 時に Firebase ログイン・認証済メール・オーナーロックを通過しているか。
- 解錠済状態（`status === 'unlocked'`）か否か（`changePassphrase` / `updateArgon2Parameters` / バックグラウンド自動ロック発動の実行前提）。
- 無操作時間が `autoLockMinutes` を超過したか、またはタブ非表示（`visibilitychange`）からの経過時間が `backgroundLockPolicy` 閾値を超過したか、あるいは `pagehide` が発火したか。

### 3.2 内部不変条件（部品・オーケストレータ連携で保証する条件）
- `getActiveArgon2Params()` はオンメモリ保持中の最新 `StoredVaultHeaderPayload.kdfParams` を同期返却し、未初期化またはヘッダ未読込時は `null` を返す（鍵素材やソルトは一切露出しない）。
- `initializeNewVault` は `options?.autoLockMinutes`・`options?.backgroundLockPolicy`・`options?.argon2Params` を **Worker 鍵導出の実行前に** `D-30` で検証し、不正入力時は即座に `INVALID_INPUT` を返して副作用・計算負荷を発生させない。
- `updateArgon2Parameters(currentPassphrase, nextParams)` は `status !== 'unlocked'` を `AUTHORIZATION_DENIED` で拒否し、空・空白のみの `currentPassphrase` および `D-30.resolveSafeArgon2Params(null, nextParams)` 不適合を **Worker 呼出前に** `INVALID_INPUT` で拒否する。現行パスフレーズを検証後、新ソルト＋検証済 `nextParams` で MVK 再ラップのみを行い（既存事案データの再暗号化は行わず、中間鍵バッファは成功・失敗いずれの経路でも必ず Zeroize する）、ヘッダ永続化成功後にアクティブ Argon2id キャッシュを更新する。
- `updateAutoLockMinutes(minutes)` は `status === 'owner-lock-blocked'` 時に `OWNER_LOCK_MISMATCH` を返して状態を変更しない。それ以外の状態（`uninitialized` / `locked` / `unlocking` / `unlocked`）では `D-30.validateAutoLockMinutes(minutes)` 通過時のみ内部 `autoLockMinutes` と `VaultSessionState.autoLockMinutes` を更新し、以降の `evaluateAutoLock` に即時反映する。
- **バックグラウンド自動ロック方針と `visibilitychange` / `pagehide` 制御（標準ファクトリ常時実装・Rev.4・`REQ-140`）**:
  - 既定値は `DEFAULT_BACKGROUND_LOCK_POLICY`（`'5m'`）。既存金庫で未設定（`undefined`）の場合も `'5m'` として扱う。
  - `updateBackgroundLockPolicy(policy)` は `status === 'owner-lock-blocked'` 時に `OWNER_LOCK_MISMATCH` を返して状態を変更しない。それ以外の状態ではマスターパスフレーズ不要で `D-30.validateBackgroundLockPolicy(policy)` により検証し、通過時のみ内部 `backgroundLockPolicy` と `VaultSessionState.backgroundLockPolicy` を即時更新する。
  - `handleVisibilityChange(isHidden, nowEpochMs)`:
    - `status !== 'unlocked'` の場合は隠蔽開始時刻（`hiddenSinceEpochMs`）をクリアして `false` を返す。
    - `isHidden === true` の場合：`hiddenSinceEpochMs` が未記録なら `nowEpochMs` を記録し、`D-30.evaluateBackgroundLock` を評価する。`policy === 'immediate'` のときは即座に `lockVaultImmediately()`（全鍵 Zeroize＋検索インデックス破棄）を実行し `true` を返す。
    - `isHidden === false`（タブ復帰）の場合：`hiddenSinceEpochMs` が記録済みなら `D-30.evaluateBackgroundLock` を評価し、経過時間が閾値以上であれば即座に `lockVaultImmediately()` を実行して `true` を返す。閾値未満（または `'disabled'`）であれば `hiddenSinceEpochMs` をクリアし、`false` を返す。
  - `evaluateBackgroundAutoLock(nowEpochMs)`: `status === 'unlocked'` かつ `hiddenSinceEpochMs !== null` の場合に `D-30.evaluateBackgroundLock` を評価し、`ok && value.shouldLockNow === true` なら `lockVaultImmediately()` を実行して `true` を返す（タイマー周期評価およびスリープ復帰補償）。`nowEpochMs` が非有限・負数・または `nowEpochMs < hiddenSinceEpochMs`（端末時刻逆行）で `D-30` が `err` を返した場合は例外を投げず安全側（`false`、ロックせず次回評価へ継続）で終了する。
  - `handlePageHide()`: `backgroundLockPolicy` の設定値（`'disabled'` を含む）に一切関係なく、解錠中の全鍵および検索インデックスを無条件で即時 Zeroize（`lockVaultImmediately()`）する。
- `verifyMasterPassphrase(passphrase)`（標準ファクトリ `createVaultSessionOrchestrator` で常時実装・Rev.2・`REQ-110`）: `status !== 'unlocked'` を `AUTHORIZATION_DENIED` で、空・空白のみの `passphrase` を Worker 呼出前に `INVALID_INPUT`（`field: 'passphrase'`）で拒否する。保持中ヘッダの `kdfParams`・`passphraseSaltBase64` により `B-01` Argon2id で KEK を派生し `D-03` で MVK のアンラップ検証のみを実行する（既存鍵リング・ヘッダ・永続データを一切変更しない）。派生 KEK および検証用アンラップ MVK は成功・失敗・例外いずれの経路でも `finally` で即時 Zeroize し、MVK アンラップ失敗時は `AUTHENTICATION_FAILED` を返す。処理中は `O-05` へ進捗通知する。
- `activatePrivacyCover()` / `dismissPrivacyCover()`（標準ファクトリ常時実装・Rev.3・`REQ-116`）:
  - `status !== 'unlocked'` の状態で呼び出された場合は `AUTHORIZATION_DENIED` を返す。
  - `activatePrivacyCover()` は RAM 上の解錠鍵リングを**破棄せず**に `isPrivacyCoverActive: true` へ遷移し、画面のみを即時隠蔽する（自動ロックタイマー `evaluateAutoLock` は引き続き動作し、無操作時間超過時は完全ロック＆鍵 Zeroize へ遷移する）。
  - `dismissPrivacyCover()` は `isPrivacyCoverActive: false` へ戻し、`lastActivityEpochMs` を更新する（再認証猶予内の解除可否・パスフレーズ要否判定は呼び出し元が `D-30.evaluateProtectedActionReauth({ action: 'dismiss-privacy-cover', ... })` と `verifyMasterPassphrase` を連携して制御する）。
- `lockVaultImmediately()` および自動ロック発動時は、`isPrivacyCoverActive` と `hiddenSinceEpochMs` を含め RAM 上の全解錠鍵（`D-03.zeroizeKeyRing`）および検索インデックス参照を即時破棄し、`status: 'locked'` へ完全遷移する（復帰には必ずマスターパスフレーズ解錠が必要）。
- Mode A 選択時は `B-06`（Firebase）や外部クラウドへ 1 リクエストも発行しない。
- 全非同期処理（Argon2id 派生・MVK 再ラップ・マスターパスフレーズ再認証・Argon2id パラメータ変更等）の開始/進捗/終了を必ず `O-05` へ通知する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-03`, `D-30`, `B-01`, `B-02`, `B-06`, `O-05`。
- **交換境界**: 認証基盤（パスキー/WebAuthn PRF 解錠追加等）や状態管理コンテナ（React Context / Zustand 等）を変更する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜② Rev.3 記載のとおり。③ タブ切替時（`visibilitychange`）に常に無条件即時 Zeroize を行う案（外部ファイル選択・他アプリでのパスワード確認・証拠照合のたびに解錠が切れて作業不能になる）。
- **棄却理由**: ③ 実用性とゼロナレッジ保護を両立するため、v1.8 Rev.4（`REQ-140`）で `visibilitychange` に連動する 4 段階設定（`disabled` / `immediate` / `1m` / `5m`・既定 `'5m'`）を `D-30`＋`O-01` で調停し、`pagehide`（タブ終了）のみを無条件即時 Zeroize とした。

## 6. ステータス（v1.8 Rev.4）
- **現在フェーズ**: v1.8 Rev.4 **Phase 9 検収済**（Phase 2 再監査 10/10 Pass・Phase 8 全自動検証通過・Phase 9 検収合格）。
