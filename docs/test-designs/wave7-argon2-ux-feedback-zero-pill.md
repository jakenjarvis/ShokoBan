# Wave 7 詳細テスト設計書（Phase 4：Argon2idカスタマイズ・初回ウェルカム/自動ロック・3領域/モバイル登録ドロワー・タイポグラフィ・全非同期進捗）

> **位置づけ**: 本書は Wave 7 Phase 2 再監査（10 / 10 Pass）で確定した [`D-30`](../interfaces/D30-vault-config-policy.md)・[`O-01`](../interfaces/O01-vault-session-orchestrator.md)・[`O-05`](../interfaces/O05-workspace-ui-feedback-orchestrator.md) を唯一の正（SSOT）とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) の Step 1〜4 に基づき作成した **Phase 4（テスト設計）** の詳細文書である。
> **対象要件**: `REQ-010`, `REQ-078`, `REQ-079`, `REQ-080`, `REQ-081`, `REQ-082`, `REQ-083`。
> **編集境界**: 本フェーズではテスト設計文書のみを作成し、`*.test.ts` およびプロダクション実装コードは一切編集しない。

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析
対象 3 ファイルの既存テスト構成・規約を事前分析した。
- `src/domain/config/__tests__/vaultConfigPolicy.test.ts`（既存 `D30-C01..C03`, `D30-F01..F03`）：
  - Vitest の `describe('[Confirmation] ...')` / `describe('[Falsification] ...')` と `it.each` を採用。
  - `D30-C02` は `resolveSafeArgon2Params(16)` に `iterations >= 3` を要求しており、`desktop-high-128mib`（`131072 / 4 / 1`）への整合更新と完全互換。
- `src/orchestrators/__tests__/vaultSessionOrchestrator.test.ts`（既存 `O01-C01..C03`, `O01-F01..F03`）：
  - `createDeterministicRng`・`createFakeClock`・`createInMemoryIdb`・`createDeterministicCryptoWorker`・`createMockFirebaseGateway`・`createMockUiFeedback` による完全 DI 構成。
  - `O-05` 契約拡張に伴い、`createMockUiFeedback`（他 5 オーケストレータテストファイル含む）へ新状態項目（`rootFontPx`, `quickActionSheetOpen`, `pendingQuickAction`）と新メソッド（`runTrackedTask`, `dismissFinishedTasks`, `listQuickActions`, `openQuickActionSheet`, `closeQuickActionSheet`, `triggerQuickAction`, `consumePendingQuickAction`）のモックスタブ追加が Phase 5 の型整合に必要となる（既存アサーションは一切改変しない）。
- `src/orchestrators/__tests__/workspaceUiFeedbackOrchestrator.test.ts`（既存 `O05-C01..C03`, `O05-F01..F02`）：
  - 実部品 `liveLeakGuardPolicy` + `vaultConfigPolicy` を注入して仮名マスク・サムネイル保護・文字サイズ・タスク隔離を検証。

### 2. Step 2：仕様解析・ドメインモデル・状態遷移

#### 2.1 `D-30: VaultConfigPolicy`
- **公開定数**:
  - `ARGON2_MEMORY_KIB_BOUNDS = { min: 32768, max: 262144, uiStepKiB: 8192 }`（任意整数許容、`uiStepKiB` は UI 刻み幅専用）
  - `ARGON2_ITERATIONS_BOUNDS = { min: 3, max: 16 }`
  - `ARGON2_PARALLELISM_BOUNDS = { min: 1, max: 4 }`
  - `AUTO_LOCK_MINUTES_BOUNDS = { min: 1, max: 120, defaultMinutes: 15 }`
  - `FONT_SIZE_PRESET_PX = { 'small-14': 14, 'medium-16': 16, 'large-19': 19 }`
- **3 階層プリセット ⇔ `resolveSafeArgon2Params` 1対1 判定表**:

| `deviceMemoryGiB` | ベースライン `Argon2Params` | `listArgon2Presets` / `classifyArgon2Preset` ID |
| :--- | :--- | :--- |
| `null` または `< 4` | `{ memoryKiB: 32768, iterations: 4, parallelism: 1 }` | `'mobile-safe-32mib'` |
| `4 <= x < 8` | `{ memoryKiB: 65536, iterations: 3, parallelism: 1 }` | `'standard-64mib'` |
| `>= 8` | `{ memoryKiB: 131072, iterations: 4, parallelism: 1 }` | `'desktop-high-128mib'` |
| 境界内の任意カスタム値 | `32768..262144` / `3..16` / `1..4` の整数 | `'custom'` |

#### 2.2 `O-01: VaultSessionOrchestrator`
- **状態遷移と操作許可表**:

| 状態 (`status`) | `getActiveArgon2Params()` | `initializeNewVault` | `updateArgon2Parameters` | `updateAutoLockMinutes` |
| :--- | :--- | :--- | :--- | :--- |
| `'uninitialized'` | `null` | 許可（事前 `D-30` 検証必須） | `AUTHORIZATION_DENIED` | 許可（`D-30` 検証） |
| `'locked'` | 読込済ヘッダ値 or `null` | 既存仕様 | `AUTHORIZATION_DENIED` | 許可（`D-30` 検証） |
| `'unlocking'` | 読込済ヘッダ値 or `null` | — | `AUTHORIZATION_DENIED` | 許可（`D-30` 検証） |
| `'unlocked'` | 現行 `header.kdfParams` | — | 許可（事前検証→現行検証→MVK再ラップ→永続化→キャッシュ更新） | 許可（`evaluateAutoLock` 即時反映） |
| `'owner-lock-blocked'` | `null` | — | `AUTHORIZATION_DENIED` | `OWNER_LOCK_MISMATCH`（状態不変） |

#### 2.3 `O-05: WorkspaceUiFeedbackOrchestrator`
- **`runTrackedTask` ライフサイクル**:
  - 開始: 単調増加 `taskId` 採番 + 空/空白 `rawLabel` は `'処理中'` 正規化 + `beginTask`
  - 実行中: `reportProgress(percent, counts?, rawStepLabel?)` → `updateTaskProgress`（仮名モード時は自動マスク）
  - 終了（3 経路すべてで必ず `finishTask`、`'running'` 放置ゼロ）:
    1. `executor` が `{ ok: true, value }` → `finishTask(taskId, { ok: true })` → そのまま返却
    2. `executor` が `{ ok: false, error }` → `finishTask(taskId, { ok: false, rawErrorMessage: error.message })` → そのまま返却
    3. `executor` が例外 `throw` → 生文言抽出（空なら `'予期せぬエラーが発生しました。'`）→ 仮名モード時は `D-20.sanitizeOperationalText` を **`task.errorSummary` と返却 `Result.error.message` の双方** へ適用 → `{ ok: false, error: { code: 'EXTERNAL_IO_ERROR', message } }` 返却
- **クイック登録 6 項目マッピング (`D-06` 正規型)**:
  - `upload-evidence` → `{ kind: 'navigate', section: 'evidence', subTab: 'originals' }`
  - `new-document` → `{ kind: 'navigate', section: 'evidence', subTab: 'documents' }`
  - `import-chat` → `{ kind: 'navigate', section: 'evidence', subTab: 'chats' }`
  - `add-timeline-event` → `{ kind: 'navigate', section: 'timeline', subTab: 'timeline' }`
  - `add-transaction` → `{ kind: 'navigate', section: 'payments', subTab: 'transactions' }`
  - `new-case` → `{ kind: 'open-modal', modal: 'new-case' }`

### 3. Step 3：Confirmation テストマトリクス（仕様準拠：10 件）

| Case ID | 対象部品 | 検証シナリオ（Happy Path / 全組合せ / 正当遷移） | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D30-C04** | `D-30` | `listArgon2Presets()` が決定論的 3 プリセットを返し全件が `resolveSafeArgon2Params` を通過すること。また `ARGON2_MEMORY_KIB_BOUNDS.uiStepKiB === 8192` でありつつ、`8192` 非倍数の任意整数（例: `40000`）が許容されること | 3 プリセット完全一致・`40000` 許容 `ok: true` |
| **D30-C05** | `D-30` | `resolveSafeArgon2Params` の 3 階層（`null`, `2`, `4`, `7.9`, `8`, `16`）が 3 プリセットと 1対1 一致し、`classifyArgon2Preset` が各プリセット ID および境界内カスタム値（`49152/5/2`, 下限 `32768/3/1`, 上限 `262144/16/4`）を `'custom'` と分類すること | 全階層 1対1 一致・カスタム `'custom'` 返却 |
| **D30-C06** | `D-30` | `validateAutoLockMinutes` が境界整数（`1`, `15`, `60`, `120`）を受理し、`validateFontSizePreset` が 3 プリセットを `FONT_SIZE_PRESET_PX`（`14 / 16 / 19`）へ解決すること | 全件 `ok: true`・値完全一致 |
| **O01-C04** | `O-01` | `initializeNewVault(passphrase, { argon2Params, autoLockMinutes })` がカスタム設定を適用して `VaultInitResult`（24 語＋適用済設定）を返し、`getState().autoLockMinutes` および `getActiveArgon2Params()`（初期化前 `null`→初期化後適用値）が同期すること | 24 語・適用値一致・初期化前 `null`→後一致 |
| **O01-C05** | `O-01` | 解錠中の `updateArgon2Parameters(currentPassphrase, nextParams)` が新ソルト＋新パラメータで MVK のみ再ラップし（無関係事案チャンク不変）、ヘッダ永続化・`getActiveArgon2Params()` 更新・再ロック後解錠成功・`O-05` タスク開閉対を実現すること | `ok: true`・事案データ無改変・再解錠成功・進捗対一致 |
| **O01-C06** | `O-01` | `updateAutoLockMinutes` が `uninitialized` / `locked` / `unlocked` で即時反映し、短縮変更後（`15`→`5` 分）に 5 分経過で `evaluateAutoLock` が `true`（自動ロック発動）を返すこと | `ok: true`・5 分到達で自動ロック発動 |
| **O05-C04** | `O-05` | コンストラクタ `initialFontSize: 'large-19'` および `setFontSize`（`small-14` / `medium-16` / `large-19`）で `state.fontSize` と `state.rootFontPx`（`14 / 16 / 19`）が常に同期すること | `fontSize` と `rootFontPx` 常に一致 |
| **O05-C05** | `O-05` | `runTrackedTask` が単調増加 `taskId` を採番し、進捗更新・`ok: true` 完了・`ok: false` 失敗（仮名モード自動マスク）を記録し、`dismissFinishedTasks()` が完了/失敗のみ除去して実行中タスクを保持すること | 状態遷移一致・仮名マスク適用・実行中保護 |
| **O05-C06** | `O-05` | `listQuickActions()` が `D-06` 正規型 `QuickActionDestination` の決定論 6 項目を返し、`openQuickActionSheet` → `triggerQuickAction`（自動閉鎖＋予約設定）→ `consumePendingQuickAction`（1 回消費後 `null`）が一貫動作すること | 6 項目一致・自動閉鎖・二重消費ゼロ |

### 4. 明示した仮定（Missing Requirements 監査）
- `O-01` の `initializeNewVault` に `options` を省略した場合は従来互換として `deviceMemoryGiB = null` ベースライン（`mobile-safe-32mib`: `32768 / 4 / 1`）と `initialAutoLockMinutes ?? 15` を適用する。
- `REQ-078`〜`REQ-082` のうち DOM/CSS レイヤ（初回ウェルカム画面の説明・ガイドモーダル、デスクトップ 3 領域・モバイル 4 タブ＋ボトムシート、`index.css` タイポグラフィ、ゼロピル `rounded-full` 全撤去＋CI ガード）は Phase 6 で実装し、Phase 8 で `scripts/check-architecture.mjs` 静的検査＋ビルド検証を実施する。

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊検証

### 5. Step 4：エッジケース 11 項目チェックリスト監査

| # | エッジケース分類 | Wave 7 での該当攻撃・境界ケース | 対応 Case ID |
| :-: | :--- | :--- | :--- |
| 1 | Null / Empty / Blank | `validateFontSizePreset(null / '' / ' ')`、`updateArgon2Parameters('', ...)` / 空白パスフレーズ、`runTrackedTask('   ', ...)`、空文字例外 `throw ''` | `D30-F06`, `O01-F05`, `O05-F04`, `O05-F05` |
| 2 | 最小値 / 最大値 / 範囲外 | `memoryKiB: 32767 / 262145`、`iterations: 2 / 17`、`parallelism: 0 / 5`、`autoLockMinutes: 0 / -1 / 121 / 15.5` | `D30-F04`, `D30-F05`, `O01-F04`, `O01-F07` |
| 3 | フォーマット / 文字コード / 型不正 | 小数・`NaN`・`Infinity`・末尾空白プリセット `'medium-16 '`・数値 `16`・不正 `initialFontSize` | `D30-F04`, `D30-F05`, `D30-F06`, `O05-F03` |
| 4 | 重複データ / 一意性制約 | `runTrackedTask` 連続呼び出し時の `taskId` 単調一意性、`consumePendingQuickAction` 二重消費防止 | `O05-C05`, `O05-C06`, `O05-F05` |
| 5 | 競合状態 / 同時実行 | 複数 `runTrackedTask` 並行実行中の片方失敗および `dismissFinishedTasks()` による実行中タスク保護 | `O05-F05` |
| 6 | リトライ / タイムアウト / 部分失敗 | `updateArgon2Parameters` 中の IDB `putChunk` 失敗、`runTrackedTask` 内部例外捕捉 | `O01-F06`, `O05-F04` |
| 7 | ロールバック / 整合性破綻 / Zeroize | 事前検証失敗時の Worker/IDB 呼出 0 回、`updateArgon2Parameters` 認証失敗/保存失敗時のキャッシュ・ヘッダ無改変＆中間鍵 Zeroize | `O01-F04`, `O01-F06` |
| 8 | 外部サービス障害 / 例外変換 | `indexedDbStore.putChunk` 失敗伝播、`executor` 予期せぬ `throw` → `EXTERNAL_IO_ERROR` 正規化 | `O01-F06`, `O05-F04` |
| 9 | 権限エラー / 不正状態遷移 | 未解錠状態での `updateArgon2Parameters`（`AUTHORIZATION_DENIED`）、`owner-lock-blocked` での `updateAutoLockMinutes`（`OWNER_LOCK_MISMATCH`） | `O01-F05`, `O01-F07` |
| 10 | 大容量 / メモリ枯渇 | Argon2id 上限超過（`262145 KiB`）の拒否（ブラウザ OOM 防止） | `D30-F04`, `O01-F05` |
| 11 | セキュリティ攻撃ベクトル | パスフレーズ不一致（`AUTHENTICATION_FAILED`）、仮名モードでの `runTrackedTask` 例外メッセージ経由の生実名漏洩防止（`task.errorSummary` と `Result.error.message` 双方マスク） | `O01-F06`, `O05-F04` |

*(注: IF 定義書 §3.1 に分類された外部コンテキスト違反はテスト対象外とし、オーケストレータ側の状態ガードのみ検証する。)*

### 6. Step 4：Falsification テストマトリクス（破壊検証：10 件）

| Case ID | 対象部品 | 観点 | 破壊シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- | :--- |
| **D30-F04** | `D-30` | #2/#3/#10 | `classifyArgon2Preset` に下限割れ（`32767`/`2`/`0`）・上限超過（`262145`/`17`/`5`）・非整数（`65536.5`/`3.5`/`NaN`/`Infinity`）を渡す | 全件 `INVALID_INPUT`（`'custom'` 誤分類ゼロ） |
| **D30-F05** | `D-30` | #2/#3 | `validateAutoLockMinutes` に `0`（無効化）・`-1`・`121`・`15.5`・`NaN`・`Infinity` を渡す | 全件 `INVALID_INPUT`（`field: 'autoLockMinutes'`） |
| **D30-F06** | `D-30` | #1/#3 | `validateFontSizePreset` に `null`・`undefined`・`''`・`' '`・`'medium-16 '`・`'huge-32'`・数値 `16` を渡す | 全件 `INVALID_INPUT`（`field: 'fontSize'`） |
| **O01-F04** | `O-01` | #2/#7 | `initializeNewVault` に不正 `autoLockMinutes`（`0`/`121`）または安全下限割れ `argon2Params`（`memoryKiB: 16384`/`iterations: 2`）を渡す | `INVALID_INPUT`・`cryptoWorker.deriveMvkAsync` 0 回・IDB `putChunk` 0 回・状態 `'uninitialized'` 維持 |
| **O01-F05** | `O-01` | #1/#2/#9/#10 | `updateArgon2Parameters` を ① 未初期化/ロック中、② 空・空白 `currentPassphrase`、③ 範囲外 `nextParams`（`16384` / `262145`）で呼び出す | ① `AUTHORIZATION_DENIED`、②③ `INVALID_INPUT`・すべて Worker 呼出 0 回 |
| **O01-F06** | `O-01` | #6/#7/#8/#11 | `updateArgon2Parameters` で ① 誤 `currentPassphrase`、② ヘッダ `putChunk` 失敗を発生させる | ① `AUTHENTICATION_FAILED`、② 永続化エラー伝播・双方で既存ヘッダ/`getActiveArgon2Params()` 無改変・`O-05.finishTask(ok: false)` 完了 |
| **O01-F07** | `O-01` | #2/#9 | `updateAutoLockMinutes` を ① `owner-lock-blocked` 状態で有効値 `10` 指定、② 解錠状態で `0` / `121` / `10.5` 指定で呼び出す | ① `OWNER_LOCK_MISMATCH`、② `INVALID_INPUT`・双方で `autoLockMinutes` 無改変 |
| **O05-F03** | `O-05` | #1/#3 | コンストラクタに不正 `initialFontSize`（`'giant-99'`）を渡した場合の既定フォールバック、および不正 `setFontSize` 呼出時の既存状態保護 | 初期化は `'medium-16'` / `16` へ安全フォールバック・不正 `setFontSize` は `INVALID_INPUT` かつ既存値維持 |
| **O05-F04** | `O-05` | #1/#6/#8/#11 | 仮名モード（`山田太郎` → `甲氏`）で `runTrackedTask('   ', () => { throw new Error('山田太郎の保存処理が墜落'); })` を実行する | 未捕捉例外ゼロ・ラベル `'処理中'`・タスク `'failed'`（無限スピナーゼロ）・`Result.error.code === 'EXTERNAL_IO_ERROR'`・**`task.errorSummary` と `Result.error.message` の双方**が `'山田太郎'` 非含有かつ `'甲氏'` 含有 |
| **O05-F05** | `O-05` | #1/#4/#5/#7 | `runTrackedTask` で空文字 `throw ''` を既定文言へ正規化し、並行実行中タスク存在下で `dismissFinishedTasks()` が実行中タスクを残すこと、および `consumePendingQuickAction()` の `null` 時冪等性を検証する | 空例外→`'予期せぬエラーが発生しました。'`・実行中タスク保護・`null` 冪等返却 |

### 7. Mutation Testing 観点の自己レビュー
- **境界条件変異 (`<` ⇄ `<=`, `>` ⇄ `>=`)**: `memoryKiB` (`32767 / 32768 / 262144 / 262145`)、`iterations` (`2 / 3 / 16 / 17`)、`parallelism` (`0 / 1 / 4 / 5`)、`autoLockMinutes` (`0 / 1 / 120 / 121`)、`deviceMemoryGiB` (`3.9 / 4 / 7.9 / 8`) の全境界を網羅し 1 単位ズレ変異を確実に殺傷する。
- **事前検証順序変異**: `O-01` で `D-30` 検証を Worker 呼出の後に回す変異は `O01-F04` / `O01-F05` の `expect(cryptoWorker.deriveMvkAsync).toHaveBeenCalledTimes(0)` で確実に殺傷する。
- **プライバシーマスク片落ち変異**: `O-05` の `runTrackedTask` で `task.errorSummary` のみマスクし `Result.error.message` に生例外メッセージを返す変異は `O05-F04` の双方アサーションで確実に殺傷する。
- **無限スピナー変異**: `finally` / `catch` 内の `finishTask` 呼び出し削除変異は `O05-F04` の `task.status === 'failed'` で確実に殺傷する。
