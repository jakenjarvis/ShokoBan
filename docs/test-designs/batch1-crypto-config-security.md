# Phase 3 テスト設計書 — Batch 1：基盤・暗号・設定・SSRF・サーバ境界

> **マスター設計書**: [`docs/TEST_DESIGN.md`](../TEST_DESIGN.md) / **規範**: [`TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md)
> **対象部品（8部品）**: `D-01`, `D-02`, `D-03`, `D-04`, `D-30`, `D-31`, `B-01`, `A-02`
> **共通方針**: 全ケースは Vitest（AAA パターン・1 テスト 1 責務・`it.each` 活用・完全独立）で実装予定。IF §3.1「外部コンテキスト」の違反はテスト対象外とし、§3.2「内部不変条件」と§2「契約」を 100% 網羅する。

---

## D-01: `CascadeAeadCipher`
- **SSOT**: [`docs/interfaces/D01-cascade-aead-cipher.md`](../interfaces/D01-cascade-aead-cipher.md)
- **目標テストファイル**: `src/domain/crypto/__tests__/cascadeAeadCipher.test.ts`
- **Step 2（ドメインモデル・状態遷移・仮定）**:
  - 状態なし純粋演算。処理パイプライン：`canonicalizeAad` → `padBytes` → HKDF-SHA-512 独立2鍵導出 → AES-256-GCM(12B IV) → XChaCha20-Poly1305(24B Nonce) → `finally` 内中間鍵 `zeroize`。
  - **明示仮定**: テスト時は決定論的 `CsprngPort` を注入し、`blockSize` 未指定時はデフォルト `4096` を検証する。
- **§3.1 外部コンテキスト（テスト対象外）**: どの鍵種別（`GLK`/`CK`/`SK`/`DEK`）を選ぶか・暗号化実行タイミングの判断。

### Step 3: Confirmation マトリクス（仕様準拠）
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D01-C01` | `canonicalizeAad` | 正常な `AadContext`（`scope: 'case'` および `'global'`） | 決定論的かつ `|` 区切り正規化文字列を `ok: true` で返却 |
| `D01-C02` | `padBytes` / `unpadBytes` | 長さ `0, 1, 255, 256, 257, 4096` バイト × `blockSize = 256, 4096, 65536`（`it.each`） | 常に `blockSize` の正の整数倍へパディングされ、`unpadBytes` で 1 バイト違わず復元 |
| `D01-C03` | `encryptCascade` / `decryptCascade` | 日本語 UTF-8 平文・空 `Uint8Array(0)`・バイナリ（全 0x00〜0xFF） | 暗号化→復号で完全往復、`suite === CIPHER_SUITE_VERSION`、`salt/iv/nonce` 所定長 |
| `D01-C04` | `encryptCascade` | 同一平文・同一鍵を異なる `CsprngPort` シードで 2 回暗号化 | 異なる `salt`/`aesIv`/`xchachaNonce`/`ciphertextBase64` を生成（決定論的再利用なし） |
| `D01-C05` | `zeroize` | 非ゼロ `Uint8Array(32)` | 全要素が `0` で上書きされる |

### Step 4: Falsification マトリクス（破壊的検証・11項目）
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待 `DomainErrorCode` / 検証内容 |
| :--- | :--- | :--- | :--- |
| `D01-F01` | `#2 範囲外` | 鍵長 `0, 16, 31, 33, 64` バイト（`it.each`） | `INVALID_INPUT` |
| `D01-F02` | `#2 範囲外` | `blockSize = 0, 128, 300(非2冪), 131072`（`it.each`） | `INVALID_INPUT` |
| `D01-F03` | `#1/#3 フォーマット` | AAD フィールド空文字、または `caseId` に区切り文字 `|` 混入 | `INVALID_INPUT`（AAD 注入インジェクション防止） |
| `D01-F04` | `#11 セキュリティ` | 事案 A の暗号文を事案 B の `expectedAad`（`caseId`/`recordId`/`keyVersion` 1項目変更）で復号 | `CRYPTO_FAILURE` |
| `D01-F05` | `#11 セキュリティ` | `ciphertextBase64` の先頭・中央・末尾タグを 1 bit 反転、または切り詰め | `CRYPTO_FAILURE` |
| `D01-F06` | `#3/#11` | `suite` 改変、不正 Base64 文字列、IV/Nonce 長改ざん | `INVALID_INPUT` または `CRYPTO_FAILURE`（例外送出なし） |
| `D01-F07` | `#7 整合性` | `unpadBytes` へ不正なパディング長ヘッダ／ブロック非整数倍配列を投入 | `CRYPTO_FAILURE` |
- **Mutation Testing 自己監査**: 内側 AES-GCM のみ検証し外側 XChaCha20 をスキップする変異、または `aad` を空文字固定にする変異を `D01-F04`/`D01-F05` で確実に殺せることを確認済。

---

## D-02: `DualHashDigestEngine`
- **SSOT**: [`docs/interfaces/D02-dual-hash-digest-engine.md`](../interfaces/D02-dual-hash-digest-engine.md)
- **目標テストファイル**: `src/domain/crypto/__tests__/dualHashDigestEngine.test.ts`
- **Step 2**: 状態なし。NIST FIPS 180-4 準拠の SHA-256（64桁小文字 hex）＋ SHA-512（128桁小文字 hex）同時算出・定数時間比較。仮定：テストベクタに既知の空配列・`"abc"` ハッシュ値を使用。
- **§3.1 対象外**: ファイルの読込経路・原本保存タイミング。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D02-C01` | `computeDualHash` | 空バイト列 `Uint8Array(0)`・`"abc"`・マルチバイト日本語・1MB バイナリ | NIST 既知テストベクタと完全一致（小文字 64 / 128 桁） |
| `D02-C02` | `verifyDualHash` | 原本バイト列と一致する `DualHashDigest` | `matched: true, sha256Matched: true, sha512Matched: true` |
| `D02-C03` | `validateDigestFormat` / `constantTimeEqualHex` | 正常な小文字 hex ペア | `ok: true` / `true` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D02-F01` | `#3 フォーマット` | 大文字 hex（`A-F`）、非 hex 文字（`g`）、63/65 桁 SHA-256、127/129 桁 SHA-512（`it.each`） | `INVALID_INPUT` |
| `D02-F02` | `#11 改ざん` | 原本の 1 bit 反転、または `sha256` のみ一致し `sha512` が不一致の入力 | `matched: false`（片方不一致で必ず全体不一致） |
| `D02-F03` | `#1/#2` | `constantTimeEqualHex` へ空文字・長さ不一致・末尾 1 文字違い | すべて `false`（例外なし） |
- **Mutation 監査**: `sha256Matched || sha512Matched` の論理和誤実装を `D02-F02` で確実に検知。

---

## D-03: `KeyHierarchyEngine`
- **SSOT**: [`docs/interfaces/D03-key-hierarchy-engine.md`](../interfaces/D03-key-hierarchy-engine.md)
- **目標テストファイル**: `src/domain/crypto/__tests__/keyHierarchyEngine.test.ts`
- **Step 2**: 状態遷移 `Uninitialized -> Initialized(WrappedKeySet) -> Unlocked(UnlockedKeyRing) -> Zeroized` および `Rewrapped(newMVK)`。仮定：24 語リカバリー語彙は固定チェックサム付 256bit 符号化を用いる。
- **§3.1 対象外**: パスフレーズ入力 UX・Argon2id 計算（`B-01`）・自動ロックタイマー（`O-01`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D03-C01` | `initializeHierarchy` / `unlockHierarchy` | 32B `mvk`・初期事案 `['case_1', 'case_2']`・決定論的 `CsprngPort` | 互いに独立した 32B `glk` / `ck[case_1]` / `ck[case_2]` を生成し、同一 `mvk` で完全復号一致 |
| `D03-C02` | `createWrappedCaseKey` | 新規事案 `case_3` 追加 | 既存鍵と独立な 32B `caseKey` と `WrappedKeySet` 用エンベロープを生成 |
| `D03-C03` | `rewrapMvk` | `currentMvk` → `newMvk` へ変更 | 新 `mvk` でアンラップ成功・旧 `mvk` で失敗、かつ内部の `glk` と全 `caseKeys` は 1 バイトも不変 |
| `D03-C04` | `encodeRecoveryKey` / `decodeRecoveryKey` | 32B 鍵 → 24 語配列／空白区切り文字列（前後空白・大文字混在正規化） | 24 語出力かつ元の 32B 鍵へ完全復元 |
| `D03-C05` | `zeroizeKeyRing` | 解錠済み `UnlockedKeyRing` | `glk` および全 `caseKeys` バッファが全要素 `0` 化・Map クリア |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D03-F01` | `#1/#2` | 鍵長 ≠ 32B、空 `tenantUid` / 空 `caseId`、重複 `initialCaseIds` | `INVALID_INPUT` |
| `D03-F02` | `#7 ロールバック/Zeroize` | `unlockHierarchy` で `glk` と `case_1` は正常復号できるが `case_2` の暗号文を改ざんして途中失敗させる | `CRYPTO_FAILURE` を返し、**途中まで復号された `glk` と `case_1` が確実に Zeroize されること** |
| `D03-F03` | `#11 AADすり替え` | `case_1` のラップ済鍵エンベロープを `case_2` の枠へ入れ替えてアンラップ | `CRYPTO_FAILURE`（`buildKeyWrapAad` 拘束による遮断） |
| `D03-F04` | `#3 フォーマット` | 23語・25語・未登録単語・チェックサム1語改変の `decodeRecoveryKey` | `INVALID_INPUT`（語数/語彙）または `CRYPTO_FAILURE`（チェックサム不一致） |
| `D03-F05` | `#11` | `rewrapMvk` に誤った `currentMvk` または `currentMvk === newMvk` 相当の破損データ | `CRYPTO_FAILURE`（途中鍵 Zeroize） |
- **Mutation 監査**: `D03-F02` は `finally` 内 Zeroize 漏れを直接殺す最重要ミューテーション対策。

---

## D-04: `CrossCaseMigrationPlanner`
- **SSOT**: [`docs/interfaces/D04-cross-case-migration-planner.md`](../interfaces/D04-cross-case-migration-planner.md)
- **目標テストファイル**: `src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`
- **Step 2**: 4 フェーズ順序固定 `prepare-reencrypt -> verify-digest -> write-target -> delete-source-if-move`、`rollbackPolicy: 'keep-source-untouched-and-discard-target-staging'`。
- **§3.1 対象外**: 確認モーダル承認、実際の暗号化・永続化 I/O。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D04-C01` | `planMigration` | `case-to-global` × `move` / `independent-copy` × 全 6 対象 `MigratableAssetKind`（`it.each`） | 4 フェーズ順序厳守、`rollbackPolicy` 付与、`deleteSourceAfterWrite` が `move=true` / `independent-copy=false` |
| `D04-C02` | `planMigration` | `global-to-case` × `move`（他事案参照ゼロ） | `ok: true`、旧 `global` から `case` への計画生成 |
| `D04-C03` | `planMigration` | `global-to-case` × `independent-copy`（他事案参照あり） | 独立コピーのためブロックせず `ok: true`・`deleteSourceAfterWrite: false` |
| `D04-C04` | `verifyReencryptedCommit` | 計画の `expectedSourceDigest` と完全一致する再暗号化後平文ダイジェスト | `commitAllowed: true` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D04-F01` | `#4/#7 参照整合` | `global-to-case` × `move` で対象外事案 `case_b`, `case_c` に参照が残存 | `REFERENCED_BY_OTHER_CASE`（`details.blockingCaseIds` に `['case_b', 'case_c']` と独立コピー案内を含む） |
| `D04-F02` | `#1/#3` | 非移設種別（`'timeline'` 等 runtime cast）、空 `assetId` / 空 `targetCaseId` | `INVALID_INPUT` |
| `D04-F03` | `#7 ロールバック` | `verifyReencryptedCommit` に `sha256` または `sha512` が 1 文字異なるダイジェストを投入 | `INVARIANT_VIOLATION`（旧スコープ削除禁止） |
- **Mutation 監査**: `targetCaseId` 自身の参照を `blockingCaseIds` に誤算入するバグを `D04-C02` で検知。

---

## D-30: `VaultConfigPolicy`
- **SSOT**: [`docs/interfaces/D30-vault-config-policy.md`](../interfaces/D30-vault-config-policy.md)
- **目標テストファイル**: `src/domain/config/__tests__/vaultConfigPolicy.test.ts`
- **Step 2**: `VaultRuntimeConfig` は `operationMode` 判別共用体（Mode C-1 のみ `byoFirebase` 必須）。Argon2id 安全下限 `memoryKiB >= 32768`, `iterations >= 3`, `parallelism >= 1`。
- **§3.1 対象外**: 端末メモリの実測 API 呼出、Firebase SDK 初期化。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D30-C01` | `validateRuntimeConfig` | Mode A / B / C-2 および有効な `byoFirebase` 付 Mode C-1 × `ThemeMode` × `FontSizePreset` | 正規化済設定を `ok: true` で返却 |
| `D30-C02` | `resolveSafeArgon2Params` | `deviceMemoryGiB = 16, 4, 2, null`（`it.each`） | 低メモリ時は安全下限（`32768 KiB` 以上）へ自動クランプ、高メモリ時は標準（`65536〜131072 KiB`）を返却 |
| `D30-C03` | `validateByoFirebaseConfig` | 必須キー（`apiKey`, `authDomain`, `projectId`, `storageBucket`, `appId`）完備の正規オブジェクト | `ok: true` |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D30-F01` | `#2 境界値` | `memoryKiB = 32767` / `iterations = 2` / `parallelism = 0` / `autoLockMinutes = 0, -1, 1441`（`it.each`） | `INVALID_INPUT` |
| `D30-F02` | `#1/#3` | Mode C-1 で `byoFirebase` 欠落または `authDomain` に不正スキーマ/空白、非規定フォントサイズ | `INVALID_INPUT` |
| `D30-F03` | `#11` | `validateByoFirebaseConfig` へ `null` / 配列 / 未知型 / 秘密鍵系フィールド混入 | `INVALID_INPUT` |

---

## D-31: `RelayUrlSecurityPolicy`
- **SSOT**: [`docs/interfaces/D31-relay-url-security-policy.md`](../interfaces/D31-relay-url-security-policy.md)
- **目標テストファイル**: `src/domain/security/__tests__/relayUrlSecurityPolicy.test.ts`
- **Step 2**: クライアント（`B-08`）とサーバ（`A-02`）が共有する単一 SSRF 遮断ポリシー。
- **§3.1 対象外**: HTTP リクエスト実行、DNS 解決結果の検証。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D31-C01` | `validateRelayTargetUrl` | `https://api.openai.com/v1/chat/completions`, `https://generativelanguage.googleapis.com/...` | `ok: true`（`isLocalLoopback: false`） |
| `D31-C02` | `validateBrowserDirectLocalLlmUrl` | `http://localhost:11434/v1/chat/completions`, `http://127.0.0.1:1234/v1/...`, 公開 HTTPS | `ok: true`（ループバックは `isLocalLoopback: true`） |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ（`it.each` 網羅） | 期待結果 |
| :--- | :--- | :--- | :--- |
| `D31-F01` | `#11 SSRF` | リレー向けで `http://api.openai.com`、`file:///etc/passwd`、`ftp://...`、`https://user:pass@api.openai.com` | `SSRF_BLOCKED` |
| `D31-F02` | `#11 SSRF IPv4` | `https://localhost`, `https://127.0.0.1`, `https://0.0.0.0`, `https://10.0.0.1`, `https://172.16.0.1`, `https://192.168.1.1`, `https://169.254.169.254/latest/meta-data/`, `https://100.64.0.1`, `https://foo.local`, `https://db.internal` | すべて `SSRF_BLOCKED` |
| `D31-F03` | `#11 SSRF IPv6/難読化` | `https://[::1]`, `https://[fc00::1]`, `https://[fe80::1]`, `https://[::ffff:127.0.0.1]`, `https://2130706433`（10進IP）, `https://0x7f000001`（16進IP）, `https://0177.0.0.1`（8進IP） | すべて `SSRF_BLOCKED` |
| `D31-F04` | `#11 LocalLLM境界` | `validateBrowserDirectLocalLlmUrl` へ `http://192.168.1.10:11434` / `http://169.254.169.254` / `http://example.com` | `SSRF_BLOCKED` |
| `D31-F05` | `#1/#2` | 空文字・空白・不正 URL・2049 文字超 URL | `INVALID_INPUT` |

---

## B-01: `CryptoWorkerClient`
- **SSOT**: [`docs/interfaces/B01-crypto-worker-client.md`](../interfaces/B01-crypto-worker-client.md)
- **目標テストファイル**: `src/adapters/crypto/__tests__/cryptoWorkerClient.test.ts`
- **Step 2**: Worker ライフサイクル状態 `Idle -> Running -> Completed | TimedOut(Terminated) | ErrorFallback`。仮定：Worker ポート／タイマーは DI でモック差し替え可能とする。
- **§3.1 対象外**: 鍵階層のライフサイクル管理（`D-03`, `O-01`）・UI 進捗表示（`O-05`）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B01-C01` | `deriveMvkAsync` | 有効パスフレーズ・16B 以上 Salt・安全 `Argon2Params`・`onProgress` コールバック | 32B `Uint8Array` 返却、進捗イベント通知 |
| `B01-C02` | `encryptBytesAsync` / `decryptBytesAsync` | 平文・32B 鍵・`AadContext` | Worker 経由（および Worker 非対応環境フォールバック）で完全往復 |
| `B01-C03` | `computeDualHashAsync` / `terminateWorker` | バイト列入力 → 終了呼出 | `DualHashDigest` 返却、Worker `terminate()` 実行 |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `B01-F01` | `#1/#2` | 空パスフレーズ、15B Salt、鍵長 ≠ 32B、安全下限未満 `Argon2Params` | Worker 送信前に `INVALID_INPUT` |
| `B01-F02` | `#6 タイムアウト` | Worker が `timeoutMs` 内に応答しない | `terminate()` で強制終了後に `TIMEOUT`（または安全フォールバック規約準拠）を返却しハングしない |
| `B01-F03` | `#8 障害` | Worker `onerror` 発火 | 例外送出せず `EXTERNAL_IO_ERROR` 変換または安全フォールバック |
| `B01-F04` | `#5 並行実行` | 2 件の非同期暗号リクエストを同時発行 | リクエスト ID 対応が交差せず各 Promise へ正しい結果が返る |
| `B01-F05` | `#11` | 改ざんエンベロープ／誤 AAD での `decryptBytesAsync` | `CRYPTO_FAILURE`（エラー文に鍵・平文を含まない） |

---

## A-02: `ZeroLogHttpServerBoundary`
- **SSOT**: [`docs/interfaces/A02-zero-log-http-server-boundary.md`](../interfaces/A02-zero-log-http-server-boundary.md)
- **目標テストファイル**: `server/__tests__/zeroLogHttpServerBoundary.test.ts`
- **Step 2**: `/api/ai/relay` 専用無ログ HTTP 境界。`upstreamFetch` とログフックを DI スパイして「本文・Authorization ヘッダ・API キーのログ出力ゼロ」を機械検証する。
- **§3.1 対象外**: プロンプトの仮名化有無（`O-04`, `D-19` の責務）。

### Step 3: Confirmation
| Case ID | 対象メソッド | 入力条件 | 期待結果 |
| :--- | :--- | :--- | :--- |
| `A02-C01` | `handleAiRelay` | 公開 HTTPS `targetUrl`・`POST`・正常ボディ・`Authorization` 付 | 上流へ転送し応答ステータス/ボディ返却、ログスパイに `Authorization`・`body` が一切出力されない |

### Step 4: Falsification
| Case ID | チェック項目 | 攻撃・異常シナリオ | 期待結果 |
| :--- | :--- | :--- | :--- |
| `A02-F01` | `#11 SSRF` | `targetUrl` に `http://169.254.169.254` / `https://127.0.0.1` / `https://10.0.0.1` | 上流 `fetch` を 1 回も呼ばず `SSRF_BLOCKED` |
| `A02-F02` | `#10 大容量` | リクエストボディまたは上流レスポンスが `maxBodyBytes` を 1 バイト超過 | `SIZE_LIMIT_EXCEEDED` |
| `A02-F03` | `#6 タイムアウト` | 上流応答が `upstreamTimeoutMs` を超過 | `AbortController` で中断し `TIMEOUT`（キー文字列非露出） |
| `A02-F04` | `#1/#3` | `method !== 'POST'`（`GET`/`PUT`）、空 `targetUrl`、不正 JSON | `INVALID_INPUT` |
| `A02-F05` | `#8/#11 ログ保護` | 上流が 500 応答またはネットワーク例外を発生（`Authorization: Bearer sk-secret-999` 付与時） | `EXTERNAL_IO_ERROR` を返し、エラーメッセージ・例外ログのいずれにも `sk-secret-999` が出ない |
