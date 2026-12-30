# Wave 8 詳細テスト設計書（Phase 4：3抽象層実稼働接続・ライブオーケストレータ組成・旧二重構造完全廃止）

> **位置づけ**: 本書は Wave 8 Phase 2 再監査（10 / 10 Pass）で確定した [`A-01`](../interfaces/A01-client-bootstrap-error-boundary.md)・[`D-01`](../interfaces/D01-cascade-aead-cipher.md)・[`B-06`](../interfaces/B06-firebase-vault-gateway.md)・[`src/domain/common/base64.contract.ts`](../../src/domain/common/base64.contract.ts)・[`src/store/runtime/vaultOrchestratorRuntime.contract.ts`](../../src/store/runtime/vaultOrchestratorRuntime.contract.ts)・[`docs/ARCHITECTURE_LAYERS.md`](../ARCHITECTURE_LAYERS.md) を唯一の正（SSOT）とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) の Step 1〜4 に基づき作成した **Phase 4（テスト設計）** の詳細文書である。
> **対象要件**: `REQ-086`（全 89 要件中 89 / 89 達成の最終要件）。
> **編集境界**: 本フェーズではテスト設計文書のみを作成し、`*.test.ts` およびプロダクション実装コードは一切編集しない。

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析
既存テスト資産（68 スイート・1,045 テスト）のうち Wave 8 に関連するテスト構成・規約を事前分析した。
- `src/domain/crypto/__tests__/cascadeAeadCipher.test.ts`（既存 `D01-C01..C05`, `D01-F01..F07`）：
  - `createDeterministicRng`・`createSampleKey`・`flipSingleBitInBase64` による完全決定論テスト構成。
  - `D01-F06` が `decryptCascade` に対する未知 `suite` 文字列の拒否を検証しており、`decryptLegacyV1Envelope` は `decryptCascade` の厳格性を維持したまま別メソッドとして追加検証する。
- `src/adapters/firebase/__tests__/firebaseVaultGateway.test.ts`（既存 `B06-C01`, `B06-F01..F02`）：
  - `createMockSdk` が `FirebaseSdkPort` のインメモリ実装を提供している。
  - Wave 8 で `FirebaseSdkPort` の 4 メソッド（`testConnection`, `subscribeAuthState`, `subscribeGlobalChunks`, `deleteCaseChunks`）が必須化されたため、Phase 5 で `createMockSdk` にこれら 4 メソッドのスタブを補完し、既存アサーションは一切改変しない。
- 旧レガシー実装を直接 import しているテスト群の棚卸し方針（Phase 6 で実施）：
  - 旧 `src/domain/*.ts`（13 本）および旧 `src/adapters/*.ts`（4 本）を直接 import していた旧テストは、対応する正規 `D-01〜D-31` / `B-01〜B-14` / `O-01〜O-07` スイートで全観点が既に網羅されているかを確認したうえで正規モジュールへ移行・統合し、テストカバレッジの退行ゼロを担保する。
- 新規テストスイート配置先（Phase 5 生成対象）：
  - `src/domain/common/__tests__/base64.test.ts`（`Base64Codec`）
  - `src/domain/crypto/__tests__/cascadeAeadCipher.test.ts`（`D-01` `decryptLegacyV1Envelope` 追記）
  - `src/adapters/firebase/__tests__/firebaseVaultGateway.test.ts`（`B-06` 拡張契約追記）
  - `src/store/runtime/__tests__/vaultOrchestratorRuntime.test.ts`（`VaultOrchestratorRuntime` ライブ組成・動的バインド・冪等破棄）
  - `src/store/runtime/__tests__/architectureWiringGuard.test.ts`（`REQ-086` 構造ガード：旧ファイルゼロ・`vaultStore.tsx` 500 行未満・ライブ配線検証）

### 2. Step 2：仕様解析・ドメインモデル・状態遷移

#### 2.1 `Base64Codec`（`src/domain/common/base64.contract.ts`）
- `encodeBase64(bytes: Uint8Array): string`：外部 I/O ゼロ・ブラウザ専用 API 非依存の純粋決定論 RFC 4648 Base64 エンコード。`new Uint8Array(0)` → `''`。
- `decodeBase64(encoded: string): Result<Uint8Array>`：以下をすべて `INVALID_INPUT` で拒否する：
  1. 空文字または空白のみ（`encoded.trim().length === 0`）
  2. 長さが 4 の倍数でない（`encoded.length % 4 !== 0`）
  3. 標準 Base64 文字集合以外・不正パディング（`!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)` または末尾以外への `=` 出現）

#### 2.2 `D-01: CascadeAeadCipher.decryptLegacyV1Envelope`
- **検証順序 ＆ エラーコード判定表**:

| 検証段階 | 違反条件 | 期待エラーコード |
| :---: | :--- | :---: |
| 1 | `envelope.suite !== LEGACY_V1_CIPHER_SUITE` または `expectedAad.suite !== LEGACY_V1_CIPHER_SUITE` | `INVALID_INPUT` |
| 2 | `tenantUid` / `caseId` / `entityType` / `entityId` が空・空白・`|` 混入、または `version` が正の整数以外 | `INVALID_INPUT` |
| 3 | `masterOrDekKey.length !== 32`、`blockSize` 範囲外（256..65536 の 2 の冪乗以外）、Base64 デコード失敗、`salt.length < 16`、`aesIv.length !== 12`、`xchachaNonce.length !== 24` | `INVALID_INPUT` |
| 4 | 7 要素正規旧 AAD `[suite, tenantUid, scope, caseId, entityType, entityId, String(version)].join('|')` と `envelope.aadCanonical` の不一致 | `CRYPTO_FAILURE` |
| 5 | 旧 HKDF info（`shokoban-aes-256-gcm-v1` / `shokoban-xchacha20-poly1305-v1`）での XChaCha20-Poly1305 → AES-256-GCM 復号・`unpadBytes` 失敗 | `CRYPTO_FAILURE` |
| 後処理 | 正常・異常いずれの経路でも `finally` ブロックで `kAes` / `kXChaCha` / 中間バッファを `zeroize` | 必須保証 |

#### 2.3 `B-06: FirebaseVaultGateway` 拡張契約
- `FirebaseAuthStateSnapshot` 判別共用体：
  - `{ status: 'signed-out', user: null, driveAccessToken: null }`
  - `{ status: 'signed-in', user: FirebaseAuthUserSummary, driveAccessToken: string | null }`
- `testConnection()`：`sdk.testConnection()` の戻り値を `ok({ reachable })` へ変換。ネットワーク/タイムアウト例外は `EXTERNAL_IO_ERROR` / `TIMEOUT`。
- `subscribeAuthState(onAuthChange)`：`sdk.subscribeAuthState` を呼び出し解除関数を `Result<() => void>` で返却。未認証時は必ず `status: 'signed-out', user: null, driveAccessToken: null`。
- `subscribeGlobalChunks(userId, onUpdate, onError)`・`deleteCaseChunks(userId, caseId)`：ID 正規表現（`^[a-zA-Z0-9_-]{1,128}$`）を通信前に厳格検証。
- `fetchAndIncrementScopedShare(shareId)`：インクリメント後値 `viewCount = record.viewCount + 1`、`remainingViewsAfterThis = Math.max(0, maxViews - viewCount)`、`maxViews`、`passcodeRequired`、`expiresAtIso` を完全返却。

#### 2.4 `VaultOrchestratorRuntime`（`src/store/runtime/vaultOrchestratorRuntime.contract.ts`）
- **Firebase ゲートウェイ解決優先順位**:
  1. `ports.firebaseGateway` 指定時 → そのまま採用
  2. 未指定かつ `ports.firebaseSdk` 指定時 → `createFirebaseVaultGateway({ sdk: ports.firebaseSdk, clock })`
  3. 双方未指定時 → `createFirebaseVaultGateway({ sdk: createBrowserFirebaseSdkPort(), clock })`
- **動的コンテキストバインド (`bindContextPorts`)**:
  - 生成済み `o02Workspace`〜`o07AnalysisLedger` インスタンスを再生成せず、内部のプロキシ参照ポートを差し替えることで React スライスの最新状態へ追随する。
- **既定フォールバックコンテキスト**:
  - `contextPorts` 省略時は DOM・React 非依存で安全に動作するロック状態・空コレクション読取専用ポートを既定適用する。
- **破棄 (`dispose`)**:
  - 冪等（複数回呼び出し可能・例外ゼロ）。呼び出し時に即座に `o01Session.lockVaultImmediately()` と `cryptoWorker.terminateWorker()` を実行する。

#### 2.5 3 抽象層実稼働接続 ＆ 構造ガード（`REQ-086`）
- `src/domain/` 直下の実装ファイル 0 本（型専用 `contracts.ts` のみ許可）。
- `src/adapters/` 直下の実装ファイル 0 本（型専用 `contracts.ts` のみ許可）。
- `src/store/vaultStore.tsx` は 500 行未満の薄い合成 Provider とし、7 ドメインスライス（`src/store/slices/*`）と `createVaultOrchestratorRuntime` をライブ接続する。
- `scripts/check-architecture.mjs` が上記構造不変条件を CI ゲートとして機械強制する。

### 3. Step 3：Confirmation テストマトリクス（仕様準拠：10 件）

| Case ID | 対象部品 | 検証シナリオ（Happy Path / 全組合せ / 正当遷移） | 期待結果 |
| :--- | :---: | :--- | :--- |
| **B64-C01** | `Base64Codec` | `encodeBase64` / `decodeBase64` が空配列（`encodeBase64(new Uint8Array(0)) === ''`）・1/2/3 バイトパディング境界・全 256 バイト値（`0x00..0xFF`）を決定論的に完全往復すること | 仕様一致の RFC 4648 出力・1 バイト違わず復元 |
| **D01-C06** | `D-01` | 旧 HKDF info・7 要素旧 AAD・`LEGACY_V1_CIPHER_SUITE` で暗号化した既存エンベロープ（日本語 UTF-8・`global`/`case` スコープ・空 `Uint8Array(0)`）を `decryptLegacyV1Envelope` で復号すること | `ok: true`・元平文と完全バイト一致 |
| **B06-C02** | `B-06` | `testConnection()`（`true`/`false`）、`subscribeAuthState`（`signed-out`/`signed-in` 通知＆解除）、`signInWithGoogle({ requestDriveScope: true })` 委譲、`subscribeGlobalChunks` 配信＆解除、`deleteCaseChunks` の `{ deletedCount }` 返却 | 全 5 メソッドが `ok: true`・期待値・解除動作一致 |
| **B06-C03** | `B-06` | `fetchAndIncrementScopedShare`（`maxViews: 3`, `passcodeRequired: true`, `expiresAtIso` 設定）を 1 回目・2 回目・3 回目と連続実行した際の `FetchedScopedShareResult` 全フィールド検証 | `viewCount: 1/2/3`, `remainingViewsAfterThis: 2/1/0`, `maxViews: 3`, `passcodeRequired: true`, `expiresAtIso` 一致 |
| **RT-C01** | `Runtime` | `createVaultOrchestratorRuntime()`（最小ポート注入・DOM なし）が全 7 オーケストレータ（`o01Session`〜`o07AnalysisLedger`）と `b06Firebase` を欠落なく返却し、ライブ初期化→ロック→UI フィードバック操作が一貫動作すること | 全 8 ハンドル実体存在・ライブ遷移成功 |
| **RT-C02** | `Runtime` | Firebase 解決優先順位：① `firebaseGateway` と `firebaseSdk` 双方指定時は `firebaseGateway` 採用、② `firebaseSdk` のみ指定時は `b06Firebase` が当該 SDK を経由して動作すること | 優先順位 1 > 2 > 3 完全一致 |
| **RT-C03** | `Runtime` | `bindContextPorts({ workspace, analysisLedger })` 呼出後に既存 `o02Workspace` / `o07AnalysisLedger` の参照同一性を維持したまま最新コンテキストのデータ（新規追加事案等）を読み取れること | オーケストレータ参照同一＋最新状態反映 |
| **RT-C04** | `Runtime` | 解錠済みの `VaultOrchestratorBundle` に対して `dispose()` を実行すると、`o01Session.getState().status === 'locked'` となり、`cryptoWorker.terminateWorker()` が呼ばれること | 即時ロック（Zeroize）＋Worker 終了確認 |
| **ARCH-C01** | `REQ-086` | `src/domain/` 直下および `src/adapters/` 直下に `contracts.ts` 以外の `.ts`/`.tsx` 実装ファイルが 0 件であること | レガシー実装ファイル 0 件 |
| **ARCH-C02** | `REQ-086` | `src/store/vaultStore.tsx` が 500 行未満であり、`createVaultOrchestratorRuntime` および `src/store/slices/` 配下の 7 ドメインスライスを接続していること | 500 行未満・ライブ組成＋7 スライス配線確認 |

### 4. 明示した仮定（Missing Requirements 監査）
- `src/domain/contracts.ts` および `src/adapters/contracts.ts` は型・定数のみの純粋契約ファイルであり、UI/Store DTO 互換性のため維持を許容し、ランタイム関数を持つ旧 13 + 4 ファイルのみ完全削除する。
- `D01-C06` のテスト用旧 V1 エンベロープ生成ヘルパーはテストファイル内（`@noble/ciphers` + `@noble/hashes`）に閉じ、プロダクション実装 `D-01` に旧 V1 の暗号化メソッドは一切追加しない（新規書込は常に正規 `CIPHER_SUITE_VERSION` のみ）。

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊検証

### 5. Step 4：エッジケース 11 項目チェックリスト監査

| # | エッジケース分類 | Wave 8 での該当攻撃・境界ケース | 対応 Case ID |
| :-: | :--- | :--- | :--- |
| 1 | Null / Empty / Blank | `decodeBase64('')` / `'   '`、`decryptLegacyV1Envelope` の空/空白 AAD セグメント、`subscribeGlobalChunks('')` / `deleteCaseChunks('', '')` | `B64-F01`, `D01-F08`, `B06-F03` |
| 2 | 最小値 / 最大値 / 範囲外 | `decryptLegacyV1Envelope` の鍵長 `31/33`、`blockSize: 128/300/131072`、`version: 0/-1/1.5`、`salt(15B)`/`aesIv(11B)`/`xchachaNonce(23B)`、ID 長 129 文字超、`vaultStore.tsx` 500 行上限 | `D01-F08`, `B06-F03`, `ARCH-C02` |
| 3 | フォーマット / 文字コード / 型不正 | `decodeBase64` の非 4 倍数・不正文字・不正 `=` 位置、破損 Base64 フィールド、正規 `CIPHER_SUITE_VERSION` 誤投入 | `B64-F01`, `D01-F08` |
| 4 | 重複データ / 一意性制約 | `bindContextPorts` 繰り返し呼び出し時のオーケストレータ単一性維持 | `RT-C03` |
| 5 | 競合状態 / 同時実行 | `dispose()` の多重連続呼び出し（冪等性） | `RT-F01` |
| 6 | リトライ / タイムアウト / 部分失敗 | `testConnection()` タイムアウト例外、`cryptoWorker.terminateWorker()` 例外送出時の `dispose()` 安全継続 | `B06-F04`, `RT-F01` |
| 7 | ロールバック / 整合性破綻 / Zeroize | `decryptLegacyV1Envelope` 復号失敗時の鍵・中間バッファ安全処理、`dispose()` 即時ロック＆RAM 鍵 Zeroize | `D01-F09`, `RT-C04`, `RT-F01` |
| 8 | 外部サービス障害 / 例外変換 | `testConnection` ネットワーク障害、`subscribeAuthState` 初期化例外、`deleteCaseChunks` `permission-denied`/障害 | `B06-F04` |
| 9 | 権限エラー / 不正状態遷移 | 未バインド既定コンテキスト下でのオーケストレータ呼出（ロック状態での安全拒否）、`deleteCaseChunks` 権限拒否 | `RT-F02`, `B06-F04` |
| 10 | 大容量 / 上限 | 129 文字 ID 拒否・モノリシック Store 肥大化（>=500 行）再発防止 | `B06-F03`, `ARCH-C02` |
| 11 | セキュリティ攻撃ベクトル | 旧 V1 エンベロープの 7 要素 AAD すり替え・1 bit 改ざん・誤鍵復号、`decryptCascade` への旧 suite 混入拒否、ID パストラバーサル（`../`）、非テストコードの旧レガシーモジュール残存インポート検知 | `D01-F08`, `D01-F09`, `B06-F03`, `ARCH-F01` |

*(注: IF 定義書 §3.1 の外部コンテキスト違反は対象外とし、各部品の内部不変条件と上位ランタイムの安全既定挙動のみ検証する。)*

### 6. Step 4：Falsification テストマトリクス（破壊検証：9 件）

| Case ID | 対象部品 | 観点 | 破壊シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **B64-F01** | `Base64Codec` | #1/#3 | `decodeBase64` に `''`・`'   '`・`'ABC'`（4 の倍数外）・`'@@@='`・`'QUJD\n'`・`'==AA'`・`'A==='` を投入する | 全件 `ok: false` + `INVALID_INPUT`（未捕捉例外ゼロ） |
| **D01-F08** | `D-01` | #1/#2/#3/#11 | `decryptLegacyV1Envelope` に ① 正規 `CIPHER_SUITE_VERSION` 混入、② 空/`|` 混入 AAD セグメント、③ `version: 0/-1/1.5`、④ 鍵長 `31/33`、⑤ 不正 `blockSize`、⑥ 破損 Base64、⑦ `salt(15B)`/`aesIv(11B)`/`xchachaNonce(23B)` を投入する（併せて `decryptCascade` が旧 suite を拒否し続けることも確認） | 全件 `ok: false` + `INVALID_INPUT`（`decryptCascade` も拒否維持） |
| **D01-F09** | `D-01` | #7/#11 | `decryptLegacyV1Envelope` に ① 7 要素 AAD の各項目（`tenantUid`/`caseId`/`entityType`/`entityId`/`version`）すり替え、② `ciphertextBase64` 1 bit 反転、③ 誤鍵 32 バイトを投入する | 全件 `ok: false` + `CRYPTO_FAILURE`（呼出元の入力鍵バイト列は無改変） |
| **B06-F03** | `B-06` | #1/#2/#11 | `subscribeGlobalChunks` と `deleteCaseChunks` に空文字・空白・`../escape`・`a/b`・129 文字 ID を投入する | 全件 `ok: false` + `INVALID_INPUT`・SDK メソッド呼出 0 回 |
| **B06-F04** | `B-06` | #6/#8/#9 | ① `sdk.testConnection` がタイムアウト例外・一般障害を送出、② `sdk.subscribeAuthState` が同期例外を送出、③ `sdk.deleteCaseChunks` が `permission-denied` / ネットワーク障害を送出 | ① `TIMEOUT` / `EXTERNAL_IO_ERROR`、② `EXTERNAL_IO_ERROR`、③ `AUTHORIZATION_DENIED` / `EXTERNAL_IO_ERROR`（未捕捉例外ゼロ） |
| **RT-F01** | `Runtime` | #5/#6/#7 | `cryptoWorker.terminateWorker()` が例外を投げるモック構成で `dispose()` を 2 回連続呼び出す | 1 回目・2 回目とも例外ゼロで完了し、`o01Session` は確実に `'locked'` 状態となる |
| **RT-F02** | `Runtime` | #9 | `contextPorts` を一切渡さず生成した `VaultOrchestratorBundle` に対して `o02Workspace.registerEvidence`・`o06SubmissionShare.createScopedShare`・`o07AnalysisLedger.upsertClaim` を呼び出す | 例外ゼロで安全な `Result` エラー（`AUTHORIZATION_DENIED` 等）を返却 |
| **ARCH-F01** | `REQ-086` | #11 | 非テストの `src/` 配下全 `.ts`/`.tsx` ファイルを静的走査し、廃止対象 17 ファイル（旧 `src/domain/*.ts` 13 本および旧 `src/adapters/*.ts` 4 本）への `import` が残存していないことを検証する | 残存レガシーインポート 0 件 |
| **ARCH-F02** | `REQ-086` | #2/#10 | `scripts/check-architecture.mjs` をサブプロセス実行し、全構造ガード（層依存・純粋性・禁止 API・ゼロピル・旧二重構造ゼロ・`vaultStore.tsx` 行数上限・ライブ接続）が違反 0 件で通過することを検証する | 終了コード `0`・違反 0 件 |

### 7. Mutation Testing 観点の自己レビュー
- **旧 suite 混同変異**: `decryptCascade` 内で `LEGACY_V1_CIPHER_SUITE` を誤って受理する変異や、`decryptLegacyV1Envelope` で `suite` チェックを削除する変異は `D01-F08` で確実に殺傷する。
- **インクリメント前後取り違え変異**: `B-06.fetchAndIncrementScopedShare` で `viewCount` にインクリメント前の値を返す変異、または `remainingViewsAfterThis` で `- 1` を二重減算する変異は `B06-C03` の 3 回連続取得アサーションで確実に殺傷する。
- **優先順位逆転変異**: `createVaultOrchestratorRuntime` で `firebaseSdk` を `firebaseGateway` より優先する変異は `RT-C02`（双方同時注入）で確実に殺傷する。
- **破棄時 Zeroize 欠落変異**: `dispose()` で `o01Session.lockVaultImmediately()` を省略する変異は `RT-C04` と `RT-F01` の解錠後ロック状態確認で確実に殺傷する。
- **旧ファイル残置・抜け道インポート変異**: 旧 `src/domain/*.ts` / `src/adapters/*.ts` の削除漏れや残存 import、`vaultStore.tsx` の 500 行超過は `ARCH-C01`/`ARCH-C02`/`ARCH-F01`/`ARCH-F02` で確実に殺傷する。
