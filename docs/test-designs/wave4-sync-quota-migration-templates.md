# Wave 4 テスト設計書：クラウド双方向同期・実残量・事案別保存先・オフライン再送・仮名辞書＆テンプレート双方向移設（Phase 4 SSOT）

> **位置づけ**: 本書は Wave 4 Phase 2（IF再監査）10 / 10 項目 Pass で確定した個別 IF 定義書（`D-09`・`D-19`・`D-26`・`D-27`・`B-05`・`O-02`・`O-03`）のみを SSOT とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) の **Step 1〜4**（Confirmation / Falsification 2 ペルソナ分離）に従って作成した **Phase 4（テスト設計）** の詳細設計書である。
> **対象要件**: `REQ-002`（Mode B 双方向同期）、`REQ-020`（非人物 PII 仮名辞書の項目単位双方向移設）、`REQ-021`（共通テンプレート ⇄ 事案作成文書の双方向変換）、`REQ-023`（各クラウド実残量取得と自動フェイルオーバー）、`REQ-024`（事案別既定クラウド保存先上書き）、`REQ-027`（オフライン自動キュー＆復旧再送）、`REQ-028`（同期競合の双方保全＆完全解決）。
> **編集境界**: 本フェーズでは `*.test.ts` およびプロダクション実装コードを一切編集しない。

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析
- **既存テストファイルと連番資産**:
  - `src/domain/document/__tests__/documentRevisionEngine.test.ts`（既存 `D09-C01..C03`, `D09-F01..F03` — `DocumentRecord` / `DualHashDigest` 固定 Fixture 確立済）
  - `src/domain/privacy/__tests__/pseudonymMappingEngine.test.ts`（既存 `D19-C01..C04`, `D19-F01..F04` — `PseudonymRule` 配列＆不変性検証確立済）
  - `src/domain/sync/__tests__/multiCloudStorageRouter.test.ts`（既存 `D26-C01..C02`, `D26-F01` — `SAMPLE_QUOTAS` ＆ MB 定数確立済）
  - `src/domain/sync/__tests__/syncConflictResolver.test.ts`（既存 `D27-C01`, `D27-F01` — `BASE_META` 固定 Fixture 確立済）
  - `src/adapters/storage/__tests__/b05R2SigV4Client.test.ts`（既存 `B05-C01`, `B05-F01..F02` — `VALID_CONFIG`・`HttpFetchPort` モック・秘密鍵非露出検証確立済）
  - `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`（既存 `O02-C01..C03`, `O02-F01..F03` — `SyncAndPreservationOrchestrator` 手動モックを Phase 5 で Wave 4 新メソッドへ型整合させる必要あり）
  - `src/orchestrators/__tests__/syncAndPreservationOrchestrator.test.ts`（既存 `O03-C01..C04`, `O03-F01..F03` — `O03-C02` が `persistEncryptedChunk` 後の `synchronizeNow` 競合検知に依存しているため、`lastSyncedRevisionByKey` は `synchronizeNow`/`resolvePendingConflict` のみで更新する契約を維持必須）
  - `src/orchestrators/__tests__/caseAnalysisAndLedgerOrchestrator.test.ts`（`SyncAndPreservationOrchestrator` 手動モックを Phase 5 で型整合させる必要あり）

### 2. Step 2：仕様解析・ドメインモデル・状態遷移
- **`D-09 (DocumentRevisionEngine)`**:
  - `buildDocumentFromTemplate`: `TPL-NNN` / `DOC-NNN` / ISO 日時 / 非空タイトル・カテゴリ・本文検証 → `{{key}}` 単一パス決定論置換（固有プロパティのみ置換・未定義キー残置・再置換禁止）→ 展開後本文 UTF-8 の `D-02` 二重ハッシュ算出 → `currentVersion: 1`, `checkedOutAtIso: null`, `summary: 'テンプレート TPL-NNN から作成'` の `DocumentRecord` を返却。
  - `buildTemplateFromDocument`: `'markdown-canvas'`（他形式は `UNSUPPORTED_FORMAT`）＋版リスト非空（空は `INVARIANT_VIOLATION`）＋最新版 `kind === 'markdown'` → `sanitizedMarkdownBody` / `titleOverride` 空白拒否 → 元 `DocumentRecord` 無改変で `sourceDocumentId`/`sourceVersion` 付 `ReusableTemplateSpec` を返却。
- **`D-19 (PseudonymMappingEngine)`**:
  - `applyRuleScopeMigration`: 判別共用体 `PseudonymRuleMigrationInput`（`mode: 'move'` / `mode: 'independent-copy'`＋`allocatedCopyRuleId`）を 6 段階の決定論順序で検証（①入力構文 → ②移設元検索 `NOT_FOUND` → ③移設元ルール内容検証 → ④ID 衝突 `DUPLICATE_ENTITY` → ⑤移設先 `sourceText.trim()` 重複 `DUPLICATE_ENTITY` → ⑥非破壊配列変換＆`scope` 正規化）。
- **`D-26 (MultiCloudStorageRouter)`**:
  - `selectRoute` / `planMigration` 共通の任意計測値検証（`totalBytes >= 0` & `>= remainingBytes`、`usedBytes >= 0`、`usedBytes <= totalBytes`、`usedBytes` 単独指定許容、`measurementSource` 値検証）。`measurementSource === 'unavailable'` は `selectRoute` で非適格フェイルオーバー、`planMigration` で `feasible: false`。`casePreferredProvider` 優先＋残量不足/無効/`unavailable` 時の自動フェイルオーバー。
- **`D-27 (SyncConflictResolver)`**:
  - `coalesceOfflineQueueEntry`: 既存キュー全要素＋`incoming` 検証、同一 `chunkKey` の `chunkId`/`scopeRef` 一致検証、`incoming.revision >= existing.revision` なら同位置置換、`<` なら既存保持、新規 `chunkKey` は末尾追記（FIFO・非破壊）。
  - `planConflictResolution`: 判別共用体 `ConflictResolutionPlan` 返却。`'keep-local'` → `nextRevision = max + 1`, `shouldPushToRemote: true`；`'adopt-remote'` → `hasRemoteEnvelope === true` 必須（欠損は `INVARIANT_VIOLATION`）、`nextRevision = max + 1`, `shouldPushToRemote: false`, `localBackupChunkId = "${chunkId}__local_backup_${compact17}"`。
- **`B-05 (R2SigV4Client)`**:
  - `listObjects(config, prefix, signingDateIso)`: `https:` / 非空バケット / `prefix` の `..` 拒否 / ISO 日時検証 → RFC 3986 正規化 `CanonicalQueryString`（空 `prefix` は `list-type=2` のみ、非空は `list-type=2&prefix=<encoded>`）で AWS4-HMAC-SHA256 署名 → `<ListBucketResult` 検証・`<Contents>` 抽出・XML エンティティ復元・`<ETag>` クォート除去・破損エントリ拒否・`objectKey` 昇順返却。
- **`O-02 (CaseWorkspaceOrchestrator)`**:
  - `createDocumentFromTemplate`: 解錠＆アクティブ事案ガード → `getGlobalTemplates` 検索 → `D-05` `DOC-NNN` 採番 → `D-09.buildDocumentFromTemplate` → `B-01` (`CK` + `AadContext(case)`) → `O-03.persistEncryptedChunk` → RAM 検索インデックス＆逆引き更新。
  - `convertDocumentToGlobalTemplate`: 解錠＆アクティブ事案＆`isConfirmationApproved('convert-doc-to-template')` ガード → `TPL-NNN` 最大番号+1 採番 → `sanitizeWithPseudonyms: true` 時は**タイトル＆本文双方**へ `D-19.applyPseudonyms` → `D-09.buildTemplateFromDocument` → タイトル＆本文双方の `D-19.detectResidualPii` 結合 → `B-01` (`GLK` + `AadContext(scope: 'global', caseId: 'global')`) → `O-03.persistEncryptedChunk` + `saveGlobalTemplate`。
  - `migratePseudonymRule`: 解錠＆`isConfirmationApproved('migrate-master-asset')`＆ポート存在ガード（欠落は `INVARIANT_VIOLATION`）→ `D-04.planMigration(assetKind: 'pii-rule')` → `independent-copy` 時は非衝突 `${ruleId}__copy_${n}` 採番 → `D-19.applyRuleScopeMigration` → 移設先鍵再暗号化＋`D-04.verifyReencryptedCommit` → `O-03.persistEncryptedChunk` + `savePseudonymRuleMigration` → RAM インデックス再構築。
- **`O-03 (SyncAndPreservationOrchestrator)`**:
  - `refreshProviderQuotas`: `context.getProviderQuotas` 取得→`SyncStatusSummary.providerQuotas` 更新（ポート未設定時は `ok([])`）。
  - `persistEncryptedBlob`: `preferredProvider ?? (caseId ? getCasePreferredProvider(caseId) : undefined)` を `D-26.selectRoute` へ渡しフェイルオーバー保存。
  - `persistEncryptedChunk`: `B-02` 先行保存 → Mode A は即 `ok` → Mode B/C オフラインは通信ゼロ＋キュー積載＋`ok` → オンライン時は Mode B (`pushRemoteChunk`) / Mode C (`firebaseGateway`) 送信、リトライ可能失敗時はキュー積載＋`err` 返却＋`lifecycle = 'error'`、成功時は該当 `chunkKey` をキューから除去。
  - `flushOfflineQueue`: オフラインは `skippedOffline: true`、オンラインは `O-05` 進捗報告付きで順次送信（成功除去・失敗は `retryCount + 1` と `lastErrorCode` 更新で残置）。
  - `synchronizeNow`: リモート既存チャンク＋ローカル専有実体チャンク（`__conflict_`/`__local_backup_` 除外）を `D-27` 判定、`fast-forward-push-local` で実リモート送信、`conflict-preserve-both` で `conflictBackupChunkId` 保存＋`PendingSyncConflictRecord`（`conflictId = "${chunkKey}::${conflictBackupChunkId}"`, `remoteEnvelope` 保持）登録。
  - `resolvePendingConflict`: `D-27.planConflictResolution` に従い `'keep-local'`（リビジョン繰上げ＋再保存＋送信/キュー）または `'adopt-remote'`（ローカル版を `localBackupChunkId` 退避＋`remoteEnvelope` 本番適用）を実行し、`lastSyncedRevisionByKey` 更新・残件 0 なら `lifecycle = 'idle'` 遷移。

### 3. Step 3：Confirmation テストマトリクス（仕様準拠・17 ケース）

| Case ID | 対象部品 | 検証シナリオ（Happy Path・全組合せ・不変条件充足） | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D09-C04** | `D-09` | `buildDocumentFromTemplate` で `{{party}}`/`{{amount}}` 置換・未定義 `{{keepMe}}` 残置・置換値中の `{{amount}}` 非再置換・`titleOverride` 指定＆省略双方を実行 | `ok: true`・`currentVersion: 1`・`D-02` ハッシュ完全一致・サマリ `テンプレート TPL-001 から作成` |
| **D09-C05** | `D-09` | `buildTemplateFromDocument` で複数版 `'markdown-canvas'` から最新版の雛形を生成（`sanitizedMarkdownBody` 指定・省略双方） | `ok: true`・`sourceDocumentId`/`sourceVersion` 記録・元 `DocumentRecord` 無改変 |
| **D19-C05** | `D-19` | `applyRuleScopeMigration` の `'move'` を `global-to-case` / `case-to-global` 双方向（非人物 PII：`bank-account`/`address`/`phone`）で実行 | 移設元から除去・移設先末尾へ正規化 `scope` で追加・入力配列無改変 |
| **D19-C06** | `D-19` | `applyRuleScopeMigration` の `'independent-copy'` を双方向で `allocatedCopyRuleId` 指定実行 | 移設元完全無傷保持・移設先へ新 ID＆正規化 `scope` で複製追加 |
| **D26-C03** | `D-26` | 実測値付 `StorageProviderQuota`（`live-api`/`browser-estimate`/`configured-cap`、R2 `usedBytes` 単独指定含む）で `selectRoute`・`planMigration` 実行 | `ok: true`・`casePreferredProvider` 最優先選択および正常移行計画返却 |
| **D26-C04** | `D-26` | `casePreferredProvider` が無効・残量不足・`measurementSource: 'unavailable'` の場合に `selectRoute` が自動フェイルオーバーし、`planMigration` は `unavailable` で `feasible: false` を返す | エラー停止せず `priority` 昇順・`remainingBytes` 降順・辞書順で次点プロバイダを選択 |
| **D27-C02** | `D-27` | `coalesceOfflineQueueEntry` で新規追記（FIFO 維持）、同一 `chunkKey` の上位/同値リビジョン同位置置換、および古い遅延リビジョン到着時の既存保持を検証 | 入力非破壊・FIFO 保持・重複膨張ゼロ・古いリビジョン非上書き |
| **D27-C03** | `D-27` | `planConflictResolution` で `'keep-local'` および `'adopt-remote'`（`hasRemoteEnvelope: true`）の双方を実行 | `'keep-local'`: `shouldPushToRemote: true`；`'adopt-remote'`: `shouldPushToRemote: false`・`localBackupChunkId = "${chunkId}__local_backup_20260402010203000"`・双方 `nextRevision = max + 1` |
| **B05-C02** | `B-05` | `listObjects` で非空 `prefix`（空白/`~` 含む）と空 `prefix` 双方の RFC 3986 SigV4 クエリ署名（`list-type=2` / `list-type=2&prefix=...`）、`<Contents>` パース・XML エンティティ復元・`<ETag>` クォート除去・`objectKey` 昇順ソートを検証 | `ok: true`・URL と署名対象クエリ一致・`sizeBytes` 合算可能・`lastModifiedIso` 抽出・昇順配列 |
| **B05-C03** | `B-05` | `listObjects` が `<Contents>` 0 件の有効 `<ListBucketResult>` XML を正常受理する | `ok: true`・空配列 `[]` 返却 |
| **O02-C04** | `O-02` | `createDocumentFromTemplate` で共通 `TPL-001` から新規 `DOC-NNN` 採番→プレースホルダ展開→`CK` 暗号化保存→実名/仮名 RAM 検索＆逆引き反映を検証 | `ok: true`・重複ゼロ `DOC-`・`O-03` 永続化・検索ヒット確認 |
| **O02-C05** | `O-02` | `convertDocumentToGlobalTemplate` で `sanitizeWithPseudonyms: true` / `false` 双方を実行し、タイトル＆本文双方の仮名化・残存 PII 警告結合・`TPL-NNN` 連番採番・`GLK` + `AadContext(scope: 'global', caseId: 'global')` 暗号化保存を検証 | `ok: true`・元 `DOC-` 無改変・タイトル実名除去・残存電話/口座警告返却・`saveGlobalTemplate` 呼出 |
| **O02-C06** | `O-02` | `migratePseudonymRule` で非人物 PII ルールを `case-to-global` (`move`) および `global-to-case` (`independent-copy`：決定論 `${ruleId}__copy_1` 採番) で再暗号化・`D-04` 検証・永続化・RAM インデックス再構築まで貫通実行 | `ok: true`・`GLK`/`CK` 再暗号化・`savePseudonymRuleMigration` 呼出・仮名検索反映 |
| **O03-C05** | `O-03` | `refreshProviderQuotas` による実残量キャッシュ更新、および `persistEncryptedBlob(..., caseId)` の `getCasePreferredProvider(caseId)` 優先＆残量不足時フェイルオーバーを検証 | `getSyncStatus().providerQuotas` 更新・事案指定保存先優先（明示 `preferredProvider` がさらに最優先） |
| **O03-C06** | `O-03` | Mode B（`mode-b-byo-cloud`）で `synchronizeNow` がローカル専有チャンク実プッシュ・リモート専有チャンクプル・変更ローカル高速前進プッシュを実行し、退避チャンク（`__conflict_`/`__local_backup_`）をプッシュ除外する | `pushRemoteChunk` 実呼出・`pushedCount`/`pulledCount` 一致・退避チャンク送信 0 回 |
| **O03-C07** | `O-03` | オフライン時の `persistEncryptedChunk` 自動キュー積載（リモート通信 0 回・同一キーコアレス・`ok` 返却）→ オンライン復帰後の `flushOfflineQueue` 順次再送（`O-05` 進捗報告・キュー空化）を検証 | `pendingOfflineQueueCount` 増減一致・`flushedCount`/`remainingCount: 0`・進捗報告完了 |
| **O03-C08** | `O-03` | 競合発生時の `listPendingConflicts`（`remoteEnvelope` 保持）→ `resolvePendingConflict` の `'keep-local'`（リビジョン繰上げ＆リモート再送信）および `'adopt-remote'`（ローカル版を `localBackupChunkId` 退避＋`remoteEnvelope` 本番適用＋次回 `synchronizeNow` 再競合なし）を検証 | 双方非破壊・解決後 `unresolvedConflictCount: 0`・`lifecycle: 'idle'`・再同期時 `conflictCount: 0` |

### 4. Step 2 補足（明示した仮定）
- `O-03` の実残量取得自体は各プロバイダ境界アダプタ（`B-02.estimateStorageQuota`, `B-03.getQuota`, `B-04.getSpaceUsage`, `B-05.listObjects`）へ委譲され、`O-03` 単体テストでは `context.getProviderQuotas` ポート注入により契約を検証し、`B-05.listObjects` は独立単体テスト（`B05-C02/C03/F03/F04`）で完全検証する。
- Mode B の実プロバイダ別オブジェクト送受信配線（Google Drive / Dropbox / R2）およびブラウザ `online`/`offline` イベント連携は Phase 6 の `vaultStore.tsx` 薄層配線として `O-03` の `listRemoteChunks` / `pushRemoteChunk` / `isOnline` ポートへ接続する。

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊・境界攻撃

### 5. Step 4：11 項目エッジケースチェックリスト監査

| # | エッジケース分類 | Wave 4 対象検証ケース | 対応 Case ID |
| :-: | :--- | :--- | :--- |
| 1 | Null / Empty / Blank | 空白 `titleOverride`/`sanitizedMarkdownBody`/`category`、空 `ruleId`/`allocatedCopyRuleId`、空 `chunkKey`/`chunkId`、空 `prefix` vs 空バケット | `D09-F04`, `D09-F05`, `D19-F05`, `D27-F02`, `B05-F03` |
| 2 | 最小値 / 最大値 / 範囲外 | `remainingBytes > totalBytes`・`usedBytes > totalBytes`・負数/`NaN`/`Infinity`、`revision: -1`・小数 `retryCount`、負 `<Size>` | `D26-F02`, `D26-F03`, `D27-F02`, `D27-F03`, `B05-F04` |
| 3 | フォーマット / 文字コード / TZ | 不正 `TPL-`/`DOC-` ID、不正 ISO 日時、RFC 3986 特殊文字（空白/`~`/`/`）、XML エンティティ＆不正 XML、不正ローカルキー形式 | `D09-F04`, `D09-F05`, `B05-C02`, `B05-F04`, `O03-C06` |
| 4 | 重複データ / 一意性制約違反 | 移設先 `sourceText.trim()` 重複・`id` 衝突・`allocatedCopyRuleId` 全スコープ衝突、同一 `chunkKey` の `scopeRef`/`chunkId` 矛盾 | `D19-F06`, `D27-F02`, `O02-F06` |
| 5 | 競合状態 / 同時更新 | 古い遅延リビジョンのキュー後着（巻き戻り防止）、複数競合中 1 件解決時の `'conflict-pending'` 維持、同期排他中 `CONFLICT` | `D27-C02`, `O03-F06` |
| 6 | リトライ / タイムアウト / 部分失敗 | オンライン送信 `TIMEOUT`/`EXTERNAL_IO_ERROR` 時のキュー積載＋`err` 返却、`flushOfflineQueue` での部分失敗（成功分除去・失敗分 `retryCount+1`＆`lastErrorCode` 残置） | `O03-F04`, `O03-F05` |
| 7 | ロールバック / 整合性破綻 | `hasRemoteEnvelope: false` での `'adopt-remote'` 拒否、移設失敗時・他事案参照中 `REFERENCED_BY_OTHER_CASE` 時の旧スコープ無傷、非破壊退避チャンク保全 | `D27-F03`, `O02-F06`, `O03-C08`, `O03-F06` |
| 8 | 外部サービス障害 / 遅延 | R2 HTTP 403/500・タイムアウト・HTML エラーページ応答・秘密鍵非露出、`getProviderQuotas` 失敗、`flushOfflineQueue` オフラインスキップ | `B05-F03`, `B05-F04`, `O03-F04`, `O03-F05` |
| 9 | 権限エラー / 期限切れ / 論理削除 | 金庫ロック中・`convert-doc-to-template` / `migrate-master-asset` 確認モーダル未承認時の `AUTHORIZATION_DENIED`、未存在 `templateId`/`documentId`/`conflictId` の `NOT_FOUND` | `O02-F04`, `O02-F05`, `O02-F06`, `O03-F06` |
| 10 | 大容量データ / メモリ枯渇 | 全プロバイダ `unavailable`/容量枯渇時の `QUOTA_EXCEEDED`、同一キー連続オフライン編集時のキュー膨張抑止（要素数 1 固定） | `D26-F03`, `D27-C02`, `O03-C07` |
| 11 | セキュリティ攻撃ベクトル | `{{key}}` 正規表現インジェクション/`__proto__`/`toString` 汚染遮断、R2 `prefix` パストラバーサル `..` ＆秘密鍵ログ非露出、テンプレート化時のタイトル実名漏洩防止 | `D09-F04`, `B05-F03`, `O02-C05`, `O02-F05` |

### 6. Step 4：Falsification テストマトリクス（破壊的テスト・16 ケース）

※ 外部コンテキスト（例：`D-19` 呼出前の他事案参照ガード `D-04` や確認モーダル承認）の違反は下位部品テストから除外し、`O-02` / `O-03` テストで検証する。

| Case ID | 対象部品 | 攻撃・破壊シナリオ | 期待結果 |
| :--- | :---: | :--- | :--- |
| **D09-F04** | `D-09` | `buildDocumentFromTemplate` に不正 `templateId`/`allocatedDocumentId`・空白 `title`/`titleOverride`/`category`/`body`・不正 ISO 日時を `it.each` 投入；さらに `{{__proto__}}` / `{{toString}}` / `$&` 正規表現特殊置換文字列を投入 | 不正入力は全件 `INVALID_INPUT`；プロトタイプキーは残置され `$&` はリテラル展開 |
| **D09-F05** | `D-09` | `buildTemplateFromDocument` に `'office-docx'`/`'google-docs-link'`（`UNSUPPORTED_FORMAT`）、版 0 件（`INVARIANT_VIOLATION`）、空白 `sanitizedMarkdownBody`/`titleOverride`/`category`・不正 `allocatedTemplateId`（`INVALID_INPUT`）を投入 | 契約どおりの正確なエラーコード返却 |
| **D19-F05** | `D-19` | `applyRuleScopeMigration` に空 `ruleId`・空白 `allocatedCopyRuleId`・未知 `direction`/`mode`・移設元不在（`NOT_FOUND`）・移設元ルール自体の空 `sourceText`/`replacementText` を投入 | それぞれ `INVALID_INPUT` / `NOT_FOUND` |
| **D19-F06** | `D-19` | `applyRuleScopeMigration` に移設先の同一 `sourceText`（前後空白差異含む）重複、`'move'` 時の移設先同一 `id` 衝突、`'independent-copy'` 時の `allocatedCopyRuleId` 既存 ID（移設元・移設先双方）衝突を投入 | 全件 `DUPLICATE_ENTITY`・入力配列無改変 |
| **D26-F02** | `D-26` | `selectRoute` および `planMigration` 双方へ `totalBytes < remainingBytes`、`usedBytes > totalBytes`、負の `totalBytes`/`usedBytes`、`NaN`/`Infinity`、未知 `measurementSource` を `it.each` 投入 | 双方とも全件 `INVALID_INPUT` |
| **D26-F03** | `D-26` | `selectRoute` へ全有効プロバイダが `measurementSource: 'unavailable'` のみの配列を投入 | `ok: false` + `QUOTA_EXCEEDED` |
| **D27-F02** | `D-27` | `coalesceOfflineQueueEntry` に空 `chunkKey`/`chunkId`・`scope: 'case'` 空 `caseId`・負/小数 `revision`/`retryCount`・不正 ISO 日時・同一 `chunkKey` での `chunkId`/`scopeRef` 矛盾・既存キュー内不正要素を投入 | 全件 `INVALID_INPUT` |
| **D27-F03** | `D-27` | `planConflictResolution` に `decision: 'adopt-remote'` かつ `hasRemoteEnvelope: false`（`INVARIANT_VIOLATION`）、空 `chunkId`・負/小数リビジョン・不正 ISO 日時・未知 `decision`（`INVALID_INPUT`）を投入 | 契約どおり `INVARIANT_VIOLATION` / `INVALID_INPUT` |
| **B05-F03** | `B-05` | `listObjects` に非 `https:` URL・空バケット・`prefix: '../secret'`・不正 `signingDateIso`（通信前 `INVALID_INPUT`）、および HTTP 403 時の `AUTHENTICATION_FAILED`＋`secretAccessKey` 非露出を検証 | 不正入力は `fetch` 0 回＋`INVALID_INPUT`；403 は `AUTHENTICATION_FAILED` かつ秘密鍵文字列非含有 |
| **B05-F04** | `B-05` | `listObjects` の 200 応答へ `<ListBucketResult>` 欠落 HTML、`<Key>` 空文字の `<Contents>`、`<Size>abc</Size>` / `<Size>-5</Size>` の破損 XML を `it.each` 投入 | 全件 `EXTERNAL_IO_ERROR` |
| **O02-F04** | `O-02` | `createDocumentFromTemplate` のロック中（`AUTHORIZATION_DENIED`）・未存在 `templateId`（`NOT_FOUND`）・`getGlobalTemplates` 未提供（`NOT_FOUND`）を検証 | 暗号化/永続化 0 回で契約エラー返却 |
| **O02-F05** | `O-02` | `convertDocumentToGlobalTemplate` の確認モーダル未承認（`AUTHORIZATION_DENIED`）・未存在 `documentId`（`NOT_FOUND`）・非 Markdown 文書（`UNSUPPORTED_FORMAT`）を検証 | `B-01`/`O-03`/`saveGlobalTemplate` 呼出 0 回 |
| **O02-F06** | `O-02` | `migratePseudonymRule` の確認未承認（`AUTHORIZATION_DENIED`）・必須ポート欠落（`INVARIANT_VIOLATION`）・他事案参照中 `global-to-case` `'move'`（`REFERENCED_BY_OTHER_CASE`）・移設先重複（`DUPLICATE_ENTITY`）を検証 | 拒否時に `savePseudonymRuleMigration` 0 回・旧スコープ無傷 |
| **O03-F04** | `O-03` | オンライン `persistEncryptedChunk` で `TIMEOUT` / `EXTERNAL_IO_ERROR`（リトライ可能障害）発生時にオフラインキューへ自動積載しつつ元 `err` を返し、認証失敗（`AUTHORIZATION_DENIED`）等の非リトライ障害はキュー積載しないことを検証 | リトライ可能失敗：`err` 返却＋キュー件数 1；非リトライ失敗：`err` 返却＋キュー件数 0 |
| **O03-F05** | `O-03` | `flushOfflineQueue` のオフライン時スキップ（ネットワーク呼出 0 回・`skippedOffline: true`）、およびオンライン部分失敗（1 件目成功除去・2 件目失敗で `retryCount: 1` と `lastErrorCode` 更新残置）を検証 | `flushedCount: 1`, `failedCount: 1`, `remainingCount: 1`・失敗エントリ状態正確更新 |
| **O03-F06** | `O-03` | `resolvePendingConflict` の未存在 `conflictId`（`NOT_FOUND`）、複数競合中 1 件解決時の `lifecycle: 'conflict-pending'` 維持、および `refreshProviderQuotas` 失敗伝播を検証 | 正確なエラーコードおよびライフサイクル状態維持 |

### 7. Mutation Testing 観点の自己レビュー
- **境界・条件反転変異**: `D-19` の `sourceText.trim()` 重複判定（`D19-F06`）、`D-26` の `totalBytes >= remainingBytes` / `usedBytes <= totalBytes`（`D26-C03`/`D26-F02`）、`D-27` の `incoming.revision >= existing.revision` 境界（同値置換 vs 未満保持：`D27-C02`）、`O-03` の残存競合数 `> 0` 分岐（`O03-F06`）を全殺傷。
- **プロトタイプ・正規表現破壊変異**: `D-09` の `Object.prototype.hasOwnProperty` 欠落や `String.prototype.replace` の `$&` 特殊置換バグを `D09-F04` で殺傷。
- **副作用・セキュリティ省略変異**: `O-02` のタイトル仮名化漏れ（`O02-C05`）、`O-03` の退避チャンク誤プッシュ（`O03-C06`）、`O-03` の `'adopt-remote'` ローカル退避漏れ（`O03-C08`）、`B-05` の秘密鍵エラー露出（`B05-F03`）をスパイ＆アサーションで完全殺傷。
