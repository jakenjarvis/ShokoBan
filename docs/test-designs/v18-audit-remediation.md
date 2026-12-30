# v1.8 詳細テスト設計書（Phase 4：仕様対コード横断監査に伴う優先度 1〜3 修正・復元/同期完全化・バックグラウンド自動ロック・品質検証強化）

> **位置づけ**: 本書は v1.8 Phase 2 最終再監査（10 / 10 Pass）で確定した [`docs/SPECIFICATION.md`](../SPECIFICATION.md) §4.13・[`docs/REQUIREMENTS_CHECKLIST.md`](../REQUIREMENTS_CHECKLIST.md)（`REQ-137`〜`REQ-142`）・[`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)・[`docs/INTERFACE_SPEC.md`](../INTERFACE_SPEC.md) および改定対象 6 個別 IF 定義書（[`D-04 Rev.4`](../interfaces/D04-cross-case-migration-planner.md), [`D-27 Rev.2`](../interfaces/D27-sync-conflict-resolver.md), [`D-30 Rev.5`](../interfaces/D30-vault-config-policy.md), [`O-01 Rev.4`](../interfaces/O01-vault-session-orchestrator.md), [`O-02 Rev.4`](../interfaces/O02-case-workspace-orchestrator.md), [`O-03 Rev.3`](../interfaces/O03-sync-and-preservation-orchestrator.md)）・Store サービス契約（`S-02`, `S-04`, `src/store/contracts.ts`）を唯一の正（SSOT）とし、[`docs/norms/TEST_GENERATION_GUIDE.md`](../norms/TEST_GENERATION_GUIDE.md) の **Step 1〜4** に基づき作成した **Phase 4（テスト設計）** の詳細文書である。
> **対象要件**: `REQ-137`〜`REQ-142`（既存 136 要件の回帰ゼロ＋v1.8 全 6 要件完全達成）。
> **編集境界**: 本フェーズではテスト設計文書（`G-08`）とワークフロー状態（`G-12a`）のみを編集し、`*.test.ts(x)`（`G-09`）およびプロダクション実装コード（`G-10`）は一切編集しない。

---

## Stage A（Confirmation 担当ペルソナ）：仕様準拠の確認

### 1. Step 1：既存テストコンテキスト分析

Phase 4 着手前にリポジトリ内のテスト構成・依存関係・既存テスト規約を調査した。

- **実行基盤と制約**:
  - テストランナーは `Vitest 5.1.2`（`npm run test` → `vitest run`、Node 実行環境）。
  - `package.json`（`L1` 資産）には `react` 19 / `react-dom` 19 が含まれる一方、`jsdom` / `happy-dom` / `@testing-library/react` は未導入である。
  - 既存 UI・スライス検証の確立パターン：
    1. `src/components/ui/__tests__/MaskedSecretInput.test.tsx`：`react-dom/server` の `renderToStaticMarkup` で実 React 19 コンポーネントを描画し、実際の HTML 属性・クラス・`min-h-[44px]`・ゼロピル規律を検証。
    2. `src/store/slices/__tests__/useSyncSlice.test.ts`：`renderToStaticMarkup(React.createElement(Harness))` により実 React フック（`useSyncSlice` 等）をマウントしてアクション関数群を取得し、実非同期クロージャ／Ref 同期を実行検証。
    3. `src/store/__tests__/v17UserJourneysE2E.test.ts`：実暗号部品（`D-01` `cascadeAeadCipher`, `D-02` `dualHashDigestEngine`, `B-16` `vaultContainerCompatibilityCodec`）と決定論 CSPRNG・固定 Clock による実暗号往復検証。
- **v1.8 におけるテスト戦略（`REQ-142` の厳格充足・`package.json` 非改変）**:
  - **単体テスト（6 改定 IF 部品＋`S-02`/`S-04`）**: 既存スイート（`crossCaseMigrationPlanner.test.ts`, `syncConflictResolver.test.ts`, `vaultConfigPolicy.test.ts`, `vaultSessionOrchestrator.test.ts`, `caseWorkspaceOrchestrator.test.ts`, `syncAndPreservationOrchestrator.test.ts`, `vaultServices.test.ts`）へ v1.8 追加契約の Confirmation / Falsification ケースを追記する。
  - **実暗号化＋仮想ストレージ結合テスト（`REQ-142` ①）**: 新規 `src/store/__tests__/v18CryptoAndStorageIntegration.test.ts` で、実 `D-01`/`D-02`/`D-03`/`S-04`/`D-04`/`D-27`/`D-28`/`B-16`/`O-02`/`O-03` をインメモリ仮想 IndexedDB および仮想 2 端末クラウド（Mode B/C）へ結線し、モック暗号ではなく **実 AEAD・実二重ハッシュ・実鍵ラップ/アンラップ・実 Zeroize** で全 3 シナリオを貫通検証する。
  - **実 React 描画 ＆ 実操作イベント検証（`REQ-142` ②）**: 新規 `src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx` で、文字列一致（`fs.readFileSync`）に頼らず、**実 React 19 描画（`renderToStaticMarkup`）＋実コンポーネント/イベントハンドラ実行**（`SafeMarkdownContent` の危険 URL 無害化＆`<script>` テキスト化、`WorkspaceDeepCopyModal` の Office 容量合算 MB 表示＆注意書き＆`min-h-[44px]`＆確認実行、AI 相談のプレビュー⇄ソース切替＆仮名マスク済 `navigator.clipboard.writeText`、`AppShell` 左 6 項目ヘッダー＆バックグラウンド自動ロック 4 段階切替、`LibrarySettingsGuideView` の解錠後 `.shokoban-vault` 復元セクション、`visibilitychange`/`pagehide` リスナー駆動）を実動作検証する。
  - **未カバー状態管理スライス単体テスト（`REQ-142` ③）**: これまで専用テストファイルが未整備だった 3 スライスに対し、新規テストファイルを新設する：
    1. `src/store/slices/__tests__/useAnalysisLedgerSlice.test.ts`
    2. `src/store/slices/__tests__/useSubmissionShareSlice.test.ts`
    3. `src/store/slices/__tests__/useUiFeedbackSlice.test.ts`
  - **既存テストの契約同期点（Phase 5 Red で確認）**:
    - `src/domain/migration/__tests__/crossCaseMigrationPlanner.test.ts`: `D-04 Rev.4` で `WorkspaceDeepCopyBlobStep` に必須 `sourceAad` / `targetAad` が追加されるため、新規ケースで検証（既存ケースは `toMatchObject` / フィールド検証の互換性を維持）。
    - `src/orchestrators/__tests__/caseWorkspaceOrchestrator.test.ts`: `O-02 Rev.4` で `deepCopyCaseWorkspace` が `recordType: 'blob'` ではなく `step.sourceAad` / `step.targetAad`（`'evidence-blob'` + `assetId` / `'office-doc'` + `blobKey`）を `cryptoWorker` へ渡す契約へ是正されるため、旧 `'blob'` 前提のアサーションがあれば正規契約へ同期する。
    - `src/domain/ai/__tests__/aiConsultantToolEngine.test.ts`: `D-35` ヘルプ KB に旧名称（「バックアップ・クラウド同期」等）が残存せず、v1.8 新機能（解錠後復元・Mode B/C 鍵ヘッダ自動同期・バックグラウンド自動ロック）が含まれ、内部管理 ID が 0 件であることを検証。

---

### 2. Step 2：仕様解析・ドメインモデル・状態遷移・判定表

#### 2.1 `D-04 Rev.4: CrossCaseMigrationPlanner`（`REQ-137`）
- **新規/拡張公開契約**:
  1. `resolveBlobAadSpec(assetKind, assetId, blobKey): Result<WorkspaceBlobAadSpec>`
     - `assetKind === 'evidence'` → `{ recordType: 'evidence-blob', recordId: assetId.trim(), keyVersion: 1 }`
     - `assetKind === 'document'` → `{ recordType: 'office-doc', recordId: blobKey.trim(), keyVersion: 1 }`
     - `recordType: 'blob'` は**いかなる場合も生成禁止**。
     - `assetId` / `blobKey` の空白・空文字・`|` 混入、未知 `assetKind` は `INVALID_INPUT`。
  2. `planWorkspaceDeepCopy(input): Result<WorkspaceDeepCopyPlan>`
     - 各 `blobStep` に `sourceAad`（`resolveBlobAadSpec(assetKind, assetId, sourceBlobKey)`）および `targetAad`（`resolveBlobAadSpec(assetKind, assetId, targetBlobKey)`）を必須格納。
     - 既存レガシー Office 文書互換のため `byteLength === 0`（非負整数 `>= 0`）を許容し、負数・非整数・`NaN`・`Infinity` は `INVALID_INPUT`。
  3. `filterGraphForWorkspaceDeepCopy({ includeTrash, trashedEntityIds, nodes, edges }): Result<DeepCopyGraphFilterResult>`
     - **判定表**:

| `includeTrash` | ノード条件 | ノード結果 | エッジ条件 | エッジ結果 |
| :---: | :--- | :---: | :--- | :---: |
| `false` | `node.softDeleted === true` | `excludedNodeIds` | `fromNodeId` または `toNodeId` が `keptNodeIds` 外 | `excludedEdgeIds` |
| `false` | `node.refId?.trim()` が `trashedEntityIds` に一致 | `excludedNodeIds` | 同上 | `excludedEdgeIds` |
| `false` | 上記以外（有効ノード） | `keptNodeIds` | 両端とも `keptNodeIds` 内 | `keptEdgeIds` |
| `true` | 全ノード（`softDeleted` 含む） | `keptNodeIds` | 両端とも `keptNodeIds` 内（ダングリングのみ除外） | `keptEdgeIds` / ダングリングは `excludedEdgeIds` |

     - 全配列は `trim()` 適用・重複 ID 除外（先勝ち）・入力順維持。空 ID・非配列入力・非 boolean `includeTrash` は `INVALID_INPUT`。

#### 2.2 `D-27 Rev.2: SyncConflictResolver`（`REQ-139`）
- **定数**: `VAULT_CONFIG_CHUNK_ID = 'vault-config' as const`。
- **`planVaultKeyHeaderMerge({ local, remote }): Result<VaultKeyHeaderMergePlan>` 決定論判定表**:

| 判定項目 | 決定論計算規則 |
| :--- | :--- |
| 入力検証（Fail Fast） | `version !== 1`、空/空白 `tenantUid`/`kdfFingerprint`、`headerRevision < 1`（非整数）、`kdfGeneration < 1`（非整数）、不正 ISO-8601 `updatedAtIso`（`Date.parse` が `NaN`）、空要素/`__proto__`/`constructor`/`prototype` 混入、`local.tenantUid !== remote.tenantUid`（`INVARIANT_VIOLATION`） |
| 資格情報（パスフレーズ/Argon2id）更新判定 (`adoptRemoteCredentials`) | `remote.kdfGeneration > local.kdfGeneration` **OR** (`remote.kdfGeneration === local.kdfGeneration && remote.kdfFingerprint !== local.kdfFingerprint && Date.parse(remote.updatedAtIso) > Date.parse(local.updatedAtIso)`)。**同値（`===`）はローカル維持（`false`）**。 |
| 再ロック強制 (`requiresRelockForCredentialChange`) | `adoptRemoteCredentials` と厳密一致。`true` のときは **`newRemoteCaseIdsToUnwrap = []`**（旧 `MVK` による不整合アンラップ禁止）。 |
| Tombstone-Wins (`mergedShreddedCaseIds`) | `sort(unique(local.shreddedCaseIds ∪ remote.shreddedCaseIds))`。同一スナップショット内で `wrappedCaseKeyIds` と `shreddedCaseIds` が重複する事案 ID も Tombstone 側を最優先して破棄対象に含め、復活させない。 |
| ローカル破棄対象 (`caseIdsToShredLocally`) | `sort(local.wrappedCaseKeyIds ∩ mergedShreddedCaseIds)` |
| 新規アンラップ対象 (`newRemoteCaseIdsToUnwrap`) | `requiresRelockForCredentialChange === true` → `[]`。`false` → `sort((remote.wrappedCaseKeyIds \ local.wrappedCaseKeyIds) \ mergedShreddedCaseIds)` |
| ローカル固有保持 (`localOnlyCaseIdsToKeep`) | `sort((local.wrappedCaseKeyIds \ remote.wrappedCaseKeyIds) \ mergedShreddedCaseIds)` |
| `nextKdfGeneration` | `Math.max(local.kdfGeneration, remote.kdfGeneration)` |
| 差分・再送フラグ | `hasRemoteOnlyShreds = (remote.shreddedCaseIds \ local.shreddedCaseIds).length > 0`、`hasLocalOnlyShreds = (local.shreddedCaseIds \ remote.shreddedCaseIds).length > 0`、`localKdfNewer = local.kdfGeneration > remote.kdfGeneration || (local.kdfGeneration === remote.kdfGeneration && local.kdfFingerprint !== remote.kdfFingerprint && !adoptRemoteCredentials)`。<br>・`hasChangesForLocal = adoptRemoteCredentials || caseIdsToShredLocally.length > 0 || newRemoteCaseIdsToUnwrap.length > 0 || hasRemoteOnlyShreds`<br>・`shouldPushMergedHeader = localOnlyCaseIdsToKeep.length > 0 || hasLocalOnlyShreds || localKdfNewer`<br>・`nextHeaderRevision = (hasChangesForLocal || shouldPushMergedHeader) ? Math.max(local.headerRevision, remote.headerRevision) + 1 : Math.max(local.headerRevision, remote.headerRevision)` |

#### 2.3 `D-30 Rev.5: VaultConfigPolicy` ＆ `O-01 Rev.4: VaultSessionOrchestrator`（`REQ-140`）
- **定数**: `DEFAULT_BACKGROUND_LOCK_POLICY = '5m'`、`BACKGROUND_LOCK_POLICY_MS = { disabled: null, immediate: 0, '1m': 60_000, '5m': 300_000 }`。
- **`D-30.evaluateBackgroundLock` 判定表**:

| `policy` | `hiddenSinceEpochMs` | `elapsed = now - hiddenSince` | 結果 |
| :---: | :---: | :---: | :--- |
| `'disabled'` | 任意（`null` または非負有限数） | 任意（ただし `hiddenSince > now` は `INVALID_INPUT`） | `{ shouldLockNow: false, remainingMs: null }` |
| 任意有効値 | `null` | — | `{ shouldLockNow: false, remainingMs: null }` |
| `'immediate'` | 非負有限数 (`<= now`) | `>= 0` | `{ shouldLockNow: true, remainingMs: 0 }` |
| `'1m'` | 非負有限数 (`<= now`) | `< 60_000` / `>= 60_000` | `shouldLockNow: false, remainingMs: 60_000 - elapsed` / `true, remainingMs: 0` |
| `'5m'` | 非負有限数 (`<= now`) | `< 300_000` / `>= 300_000` | `shouldLockNow: false, remainingMs: 300_000 - elapsed` / `true, remainingMs: 0` |
| 不正値 / `NaN` / 負数 / `hiddenSince > now` | — | — | `err('INVALID_INPUT')` |

- **`O-01 Rev.4` ライフサイクル状態遷移**:
  - `updateBackgroundLockPolicy(policy)`: `owner-lock-blocked` 時は `OWNER_LOCK_MISMATCH`。それ以外（`uninitialized`/`locked`/`unlocked`）では **パスフレーズ不要** で即時反映し `state.backgroundLockPolicy` を更新。
  - `handleVisibilityChange(isHidden, nowEpochMs)`:
    - `status !== 'unlocked'` → 何もしない（`false`）。
    - `isHidden === true` かつ `'immediate'` → 即時 `lockVaultImmediately()`（Zeroize）して `true`。
    - `isHidden === true` かつ `'1m'`/`'5m'` → `hiddenSinceEpochMs = nowEpochMs` 記録して `false`（既に記録済みなら上書きせず初回非表示時刻を維持）。
    - `isHidden === true` かつ `'disabled'` → ロックしない（`false`）。
    - `isHidden === false`（復帰） → `hiddenSinceEpochMs !== null` なら `D-30.evaluateBackgroundLock` を評価。`shouldLockNow === true` なら即時 `lockVaultImmediately()` して `true`；`false`（または時刻逆行エラーの fail-safe）なら `hiddenSinceEpochMs = null` クリアして `false`。
  - `evaluateBackgroundAutoLock(nowEpochMs)`: `status !== 'unlocked'` または `hiddenSinceEpochMs === null` → `false`。`D-30.evaluateBackgroundLock` が `err`（時計逆行等）なら fail-safe で `false`。`shouldLockNow === true` なら即時 `lockVaultImmediately()` して `true`。
  - `handlePageHide()`: ポリシー（`'disabled'` を含む全設定）および現在状態にかかわらず、無条件で `hiddenSinceEpochMs = null` クリア＋`lockVaultImmediately()`（全鍵即時 Zeroize＋検索インデックス破棄）。

#### 2.4 `O-02 Rev.4: CaseWorkspaceOrchestrator`（`REQ-137`）
- `deepCopyCaseWorkspace`:
  - `D-04.planWorkspaceDeepCopy` が生成した `step.sourceAad` / `step.targetAad` をそのまま `cryptoWorker.decryptBytesAsync` / `encryptBytesAsync` の `AadContext`（`recordType: step.sourceAad.recordType`, `recordId: step.sourceAad.recordId`, `keyVersion: step.sourceAad.keyVersion`）へ渡す（手動 `'blob'` 文字列組立禁止）。
  - 原本証跡（`assetKind: 'evidence'`）は `recordType: 'evidence-blob', recordId: step.assetId`、Office 文書（`assetKind: 'document'`）は `recordType: 'office-doc', recordId: step.sourceBlobKey / step.targetBlobKey` が渡されることを検証。
  - 途中エラー（復号失敗・二重ハッシュ不一致・書込失敗）時は書込済新 Blob 削除＋`rollbackAllocatedCaseKey`＋複製元完全無傷＋`finally` で `rawCaseKey` ＆平文バッファ全バイト Zeroize。

#### 2.5 `O-03 Rev.3: SyncAndPreservationOrchestrator`（`REQ-138`, `REQ-139`）
- **`restoreFullEncryptedBackup` 厳密順序（Authenticate-then-Purge-then-Write）**:
  1. 確認承認チェック（未承認 → `AUTHORIZATION_DENIED`、呼出 0 回）
  2. `B-16.decodeContainer`（外層 AEAD 認証タグ＋内層 `manifestSha256` 検証）
  3. `context.verifyRestoredVaultBundle(bundle, passphrase)`（マスターパスフレーズによる鍵階層復号・整合検証）
  4. **上記 1〜3 全成功後に初めて** `context.purgeLocalVaultDataBeforeRestore()`（未注入時は `indexedDbStore.clearAll()`）を実行
  5. `applyRestoredVaultHeader` → `indexedDbStore.putKv`（`global`, 各 `case`）→ `restoreEncryptedBlobs`
- **`pushEncryptedVaultKeyHeader`（全 6 トリガー）**:
  - 事前検証：`trigger` が 6 種（`vault-init`, `case-create`, `case-deep-copy`, `case-shred`, `passphrase-change`, `argon2-change`）以外・不正 `envelope`・`revision < 1` 非整数 → `INVALID_INPUT`。
  - `mode-a-local` → リモート送信もキュー追加もせず `ok({ pushed: false, queuedOffline: false })`。
  - `mode-b-byo-cloud` / `mode-c1-byo-firebase` / `mode-c2-owner-firebase`：
    - オンラインかつ `pushRemoteChunk` 成功 → `scopeRef: { scope: 'global', caseId: null }`, `chunkId: 'vault-config'` へ送信し `ok({ pushed: true, queuedOffline: false })`。
    - オフラインまたは `pushRemoteChunk` 失敗 → `offlineQueue` へ `chunkId: 'vault-config'` を自動積込し `ok({ pushed: false, queuedOffline: true })`（呼び出し元操作を失敗させない）。
- **`reconcileRemoteVaultKeyHeader`**: `D-27.planVaultKeyHeaderMerge` へ委譲し決定論 `VaultKeyHeaderMergePlan` を返却。

#### 2.6 `S-02` / `S-04` / Store スライス（`REQ-137`〜`REQ-142`）
- `S-02.computeBackupBundlePreview`: `totalEvidenceCount`・`totalEstimatedSizeBytes`（`ev.sizeBytes`＋`doc.officeFileSizeBytes` 合算、未設定時は `0` フォールバック）。
- `S-04.initializeKeyHierarchy`: `headerRevision: 1`, `kdfGeneration: 1`, `shreddedCaseIds: []` を初期付与。
- `S-04.rewrapMvkWithNewKek`: `kdfGeneration = (header.kdfGeneration ?? 1) + 1`, `headerRevision = (header.headerRevision ?? 1) + 1` へインクリメントし、`shreddedCaseIds` と `MVK`/`GLK` を破壊せず保持する。
- `useWorkspaceSlice.deepCopyCaseWorkspace`: ① Office 文書に実 `officeFileHash`（空文字不可）＆`officeFileSizeBytes ?? 0` を渡す、② `includeTrash: false` 時に `D-04.filterGraphForWorkspaceDeepCopy` で `graphNodes`/`graphEdges` を剪定する、③ コピー完了直後に `casesRef.current` / `headerRef.current` を同期更新して直後の `commitActiveCase` で上書き消失しないこと。

---

### 3. Step 3：Confirmation テストマトリクス（仕様準拠）

| Case ID | 対象部品 / ファイル | 検証シナリオ（Happy Path / 全組合せ / 正当状態遷移） | 期待結果 |
| :--- | :--- | :--- | :--- |
| **`D04-C06`** | `D-04 Rev.4` (`crossCaseMigrationPlanner.test.ts`) | `resolveBlobAadSpec` が `evidence` → `{ recordType: 'evidence-blob', recordId: assetId, keyVersion: 1 }`、`document` → `{ recordType: 'office-doc', recordId: blobKey, keyVersion: 1 }` を返し、`planWorkspaceDeepCopy` の全 `blobSteps` に正規 `sourceAad` / `targetAad` が付与され、0 バイトの既存 Office 文書も受理されること | 全ステップで `'blob'` ゼロ、正規 `sourceAad`/`targetAad` 一致、`byteLength: 0` 受理 |
| **`D04-C07`** | `D-04 Rev.4` (`crossCaseMigrationPlanner.test.ts`) | `filterGraphForWorkspaceDeepCopy` が ①`includeTrash: false` で `softDeleted: true` ノードおよび `refId ∈ trashedEntityIds` ノードと接続全エッジを除外し、有効ノード＆両端生存エッジのみ入力順で残すこと、②`includeTrash: true` で論理削除ノードを保持しつつダングリングエッジのみ除外すること | 正確な `keptNodeIds`/`excludedNodeIds`/`keptEdgeIds`/`excludedEdgeIds`（入力順・重複排除） |
| **`D27-C05`** | `D-27 Rev.2` (`syncConflictResolver.test.ts`) | `VAULT_CONFIG_CHUNK_ID === 'vault-config'` かつ `planVaultKeyHeaderMerge` の全正常分岐：①完全一致 no-op（`hasChangesForLocal: false, shouldPushMergedHeader: false`）、②同一 KDF 世代での相互新規事案マージ（`newRemoteCaseIdsToUnwrap`＋`localOnlyCaseIdsToKeep`＋`shouldPushMergedHeader: true`）、③リモート単独シュレッディングの Tombstone-Wins 伝播（`caseIdsToShredLocally` 抽出・`mergedShreddedCaseIds` 和集合）、④リモート `kdfGeneration` 進捗または同世代＋異なる `kdfFingerprint`＋厳密 `remote.updatedAtIso > local.updatedAtIso` 時の `adoptRemoteCredentials: true, requiresRelockForCredentialChange: true, newRemoteCaseIdsToUnwrap: []` | 全 4 シナリオで決定論フィールド・`nextHeaderRevision`・ソート順が完全一致 |
| **`D30-C10`** | `D-30 Rev.5` (`vaultConfigPolicy.test.ts`) | `DEFAULT_BACKGROUND_LOCK_POLICY === '5m'`、`listBackgroundLockPolicies()` が厳密 4 件（`disabled`, `immediate`, `1m`, `5m`・内部 ID ゼロ）、`validateBackgroundLockPolicy` が全 4 値を受理、`evaluateBackgroundLock` が `disabled`/`null`/`immediate(0ms)`/`1m(59_999ms vs 60_000ms)`/`5m(299_999ms vs 300_000ms)` を正確に判定し、`validateRuntimeConfig` が `backgroundLockPolicy` あり/省略双方を受理すること | 境界ミリ秒単位で厳密一致・内部 ID ゼロ |
| **`O01-C07`** | `O-01 Rev.4` (`vaultSessionOrchestrator.test.ts`) | ①`initializeNewVault` が `backgroundLockPolicy` 省略時 `'5m'`・指定時指定値を反映し `appliedBackgroundLockPolicy` を返す、②`updateBackgroundLockPolicy` が `uninitialized`/`locked`/`unlocked` 全状態でパスフレーズ不要・即時反映、③`handleVisibilityChange` が `'immediate'` で即時 Zeroize、`'1m'`/`'5m'` で閾値未満復帰なら継続＋閾値超過復帰・`evaluateBackgroundAutoLock` 到達でロック＋Zeroize、`'disabled'` では非ロック、④`handlePageHide` が `'disabled'` 設定でも無条件即時ロック＋全鍵 Zeroize＋検索インデックス破棄 | 全ライフサイクル遷移・Zeroize 確認 |
| **`O02-C08`** | `O-02 Rev.4` (`caseWorkspaceOrchestrator.test.ts`) | `deepCopyCaseWorkspace` が原本証跡（`'evidence-blob'` + `assetId`）と Office 文書（`'office-doc'` + `sourceBlobKey`/`targetBlobKey`）の混在ワークスペースで、`cryptoWorker.decryptBytesAsync`/`encryptBytesAsync` へ `D-04` の `step.sourceAad`/`step.targetAad` をそのまま渡し（`'blob'` 呼出 0 回）、全 Blob 再暗号化＋`finally` Zeroize を完走すること | 呼出 AAD 完全一致・`'blob'` 0 回・全平文/一時鍵 Zeroize |
| **`O03-C08`** | `O-03 Rev.3` (`syncAndPreservationOrchestrator.test.ts`) | `restoreFullEncryptedBackup` の **Authenticate-then-Purge-then-Write** 厳密順序検証：呼出順序配列が `['decodeContainer', 'verifyRestoredVaultBundle', 'purgeLocalVaultDataBeforeRestore', 'applyRestoredVaultHeader', 'putKv', 'restoreEncryptedBlobs']` の完全昇順であること（`purge` 未注入時は `indexedDbStore.clearAll` が検証後に呼ばれること） | 順序配列完全一致・旧ローカル残骸ゼロ |
| **`O03-C09`** | `O-03 Rev.3` (`syncAndPreservationOrchestrator.test.ts`) | `pushEncryptedVaultKeyHeader` が全 6 トリガー（`it.each`）で ①Mode A は送信・キューともに 0 回（`{ pushed: false, queuedOffline: false }`）、②Mode B/C オンライン時は `scopeRef: { scope: 'global', caseId: null }, chunkId: 'vault-config'` へ送信（`{ pushed: true, queuedOffline: false }`）、③オフラインまたは送信失敗時はオフラインキューへ積込（`{ pushed: false, queuedOffline: true }`）；および `reconcileRemoteVaultKeyHeader` の `D-27` 委譲 | 全 6 トリガー × 3 状態完全一致 |
| **`S02-C03`** | `S-02` (`vaultServices.test.ts`) | `computeBackupBundlePreview` が `EvidenceRecord.sizeBytes` に加え `WorkingDocumentRecord.officeFileSizeBytes`（未設定は `0`）を合算した正確な `totalEstimatedSizeBytes` を返すこと | 原本＋Office 合計バイト数完全一致 |
| **`S04-C03`** | `S-04` (`vaultServices.test.ts`) | `initializeKeyHierarchy` が `headerRevision: 1, kdfGeneration: 1, shreddedCaseIds: []` を設定し、`rewrapMvkWithNewKek` が `kdfGeneration`/`headerRevision` を `+1` しつつ `shreddedCaseIds` と同一 `MVK`/`GLK` を保持すること | 世代/リビジョン加算・`MVK`/`GLK` 不変・`shreddedCaseIds` 維持 |
| **`INT-C01`** | 実暗号＋仮想保存結合 (`src/store/__tests__/v18CryptoAndStorageIntegration.test.ts` 新規) | **シナリオ 1（`REQ-137` 実暗号ディープコピー）**: 実 `D-01`/`D-02`/`S-04`/`D-04`/`O-02`＋仮想 IndexedDB で、原本 PDF（`'evidence-blob'` + `E-001`）と Office `.docx`（`'office-doc'` + `officeBlobKey`）および論理削除済ノード/エッジを持つ事案 A を作成→`deepCopyCaseWorkspace(includeTrash: false)` 実行→コピー先事案 B の `CK_B`＋正規 AAD で原本 PDF・Office `.docx` の双方が 1 バイト違わず実復号・二重ハッシュ一致し、旧 `CK_A` での復号は認証エラー拒否、論理削除ノード/接続エッジがコピー先から完全除外されていること | 実 AEAD 復号一致・鍵分離証明・ゴミ箱ノード/エッジ 0 件 |
| **`INT-C02`** | 実暗号＋仮想保存結合 (`v18CryptoAndStorageIntegration.test.ts`) | **シナリオ 2（`REQ-138` 実 `.shokoban-vault` 復元：失敗時無傷→成功時クリーン置換）**: 事案 A 入り金庫を実 `B-16` で `.shokoban-vault` へ出力→ローカルへ別事案 Z と余剰 Blob を追加→①誤パスフレーズ復元および 1 バイト改ざん復元を実行し事案 Z・余剰 Blob が 100% 無傷残存することを確認→②正パスフレーズで復元実行し事案 Z・余剰 Blob が完全消去され事案 A＋原本 Blob のみ実復号成功すること | 失敗時無改変 100%・成功時クリーン置換 100% |
| **`INT-C03`** | 実暗号＋仮想保存結合 (`v18CryptoAndStorageIntegration.test.ts`) | **シナリオ 3（`REQ-139` 実 `GLK` 暗号化 `vault-config` 2 端末同期）**: 仮想端末 A・B が同一金庫を共有→①端末 A が新規事案 C2 作成→`GLK` 暗号化 `vault-config` Push（仮想クラウド上の平文に事案 ID・件数ゼロ確認）→端末 B が Pull＆実 `GLK` 復号＆`D-27` マージ＆実 `MVK` 自動アンラップで C2 復号成功、②端末 A が C2 シュレッディング→`vault-config` Push→端末 B が Pull＆Tombstone-Wins で C2 鍵・ローカルデータ即破棄、③端末 A がパスフレーズ変更（`rewrapMvkWithNewKek`、`kdfGeneration: 2`）→`vault-config` Push→端末 B がまだ有効な `GLK` で実復号し `requiresRelockForCredentialChange: true` を検知、ローカルヘッダ更新後に即時完全ロック＋全鍵 Zeroize され、新パスフレーズで再解錠成功すること | 3 段階すべて実暗号で完走・クラウド平文漏洩 0 バイト |
| **`DOM-C01`** | 実 React 描画＆操作 (`src/components/ui/__tests__/v18RealUiRenderingAndInteractions.test.tsx` 新規) | **実 React 19 コンポーネント描画＋操作検証（`REQ-137`, `REQ-138`, `REQ-140`, `REQ-141`, `REQ-142` ②）**: ①`SafeMarkdownContent` 実描画で安全な `https://` リンクは `target="_blank" rel="noopener noreferrer"`、`<script>alert(1)</script>` と `javascript:alert(1)` はリンク/生 HTML 化されずエスケープテキストとしてのみ描画されること、②`WorkspaceDeepCopyModal` 実描画で原本証跡＋Office 文書（`officeFileSizeBytes`）合算 MB と容量 2 倍注意書きが表示され、全ボタンが `min-h-[44px]` を満たすこと、③`useUiFeedbackSlice`＋仮名モード ON で `maskText` 経由コピーが実名を仮名置換して `clipboard.writeText` へ渡すこと、④`useSessionSlice`＋`O-01` で `visibilitychange`（`hidden`→`visible`）と `pagehide` が仕様どおり即時/遅延ロック＆Zeroize を発火すること、⑤`LibrarySettingsGuideView` 解錠後 `同期・バックアップ` 画面に `.shokoban-vault` 復元 UI（上書き警告・パスフレーズ入力・実行ボタン）と `金庫・セキュリティ` バックグラウンド自動ロック 4 段階 UI が存在し、旧メニュー名ゼロ・残存 `< 44px` 操作ゼロであること | 実 HTML 出力＋実ハンドラ実行の完全一致 |
| **`SLICE-C13`** | `useAnalysisLedgerSlice` (`src/store/slices/__tests__/useAnalysisLedgerSlice.test.ts` 新規) | **未カバー状態管理領域 ①（`REQ-142` ③）**: `addTimelineEvent`・`editTimelineEvent`（差分 `auditHistory` 追記）・`addLegalDeadline`・`upsertClaim`/`deleteClaim`・`addGraphNode`/`addGraphEdge`/`deleteGraphEdge`・`addAgreementAndExpand`・`addFinancialTransaction`・`reconcilePaymentAllocation`（整数円突合）・`migrateActorBidirectional` の正常系と不正入力拒否を実フック実行で検証 | 全主要アクションの状態更新・整数円不変条件・監査履歴検証 |
| **`SLICE-C14`** | `useSubmissionShareSlice` (`src/store/slices/__tests__/useSubmissionShareSlice.test.ts` 新規) | **未カバー状態管理領域 ②（`REQ-142` ③）**: `createScopedSharePackage`（`offline-html` / `offline-zip` / Mode A での `firestore-link` 遮断・パスコード結合・仮名化適用）・`revokeScopedShare`・`exportECertifiedMailDocx` の正常系と Mode A / 未解錠ガードを実フック実行で検証 | 出力生成・Mode A オンライン共有遮断・取消状態反映 |
| **`SLICE-C15`** | `useUiFeedbackSlice` (`src/store/slices/__tests__/useUiFeedbackSlice.test.ts` 新規) | **未カバー状態管理領域 ③（`REQ-142` ③）**: `setLivePseudonymMode`（`O-05` 連動）・`mergedPseudonymRules`（共通＋事案＋`actorOverrides` 優先解決）・`maskText`（ON 時マスク／OFF 時原文）・`runTrackedTask`（進捗 0→100・仮名ラベルマスク・例外時タスク残骸クリア）・`noticeBanner`・`requestConfirmation`/`closeConfirmDialog` を実フック実行で検証 | 5 大漏洩ガード連動・進捗ライフサイクル・確認モーダル状態遷移 |
| **`HELP-C01`** | `D-35` ヘルプ KB ＆ 文書整合 (`aiConsultantToolEngine.test.ts`) | `listShokobanHelpTopics()` 全トピックに旧名称（「バックアップ・クラウド同期」等）および内部管理 ID（`REQ-*`, `[DOBA]-\d{2}`, `Phase`, `SSOT`, `Rev.`, `本体`）が 0 件であり、解錠後復元・鍵ヘッダ自動同期・バックグラウンド自動ロック・完全コピー 3 導線が最新名称（`同期・バックアップ` 等）で記載されていること | 旧名称 0 件・内部 ID 0 件・新導線網羅 |

---

### 4. Step 2 補足：仕様の曖昧さと明示した仮定（Missing Requirements & Assumptions）

1. **DOM テスト環境（`L1` `package.json` 非改変方針）**: `package.json` に `jsdom` や `@testing-library/react` は未導入であり、`L1` 資産の無断変更を避けるため、v1.8 の実 DOM 検証（`REQ-142` ②）は導入済みの `react` 19 + `react-dom/server`（`renderToStaticMarkup`）による **実コンポーネント HTML 出力検証**、実 React フック実行ハーネス、および実 DOM イベントハンドラ（`visibilitychange` / `pagehide` / `clipboard.writeText` / モーダル確認コールバック）の直接実行で実施する。
2. **既存ローカルデータのレガシーフィールド互換**: v1.7 以前から保存されている `VaultKeyHeader`（`headerRevision`/`kdfGeneration`/`shreddedCaseIds` 省略）や `GlobalVaultPayload`（`backgroundLockPolicy` 省略）や `WorkingDocumentRecord`（`officeFileSizeBytes` 省略）は、それぞれ `headerRevision = 1`, `kdfGeneration = 1`, `shreddedCaseIds = []`, `backgroundLockPolicy = '5m'`, `officeFileSizeBytes = 0` として安全にフォールバック解決する。
3. **同一タイムスタンプでの `kdfFingerprint` 競合**: `D-27 Rev.2` 確定契約どおり、同一 `kdfGeneration`・異なる `kdfFingerprint`・同一 `updatedAtIso` の場合は決定論的にローカル維持（`adoptRemoteCredentials: false`）とし、ローカルが再送側（`shouldPushMergedHeader: true`）となる。

---

## Stage B（Falsification 担当ペルソナ）：実装の破壊検証

### 5. Step 4：エッジケース 11 項目チェックリスト ＆ Falsification テストマトリクス

| # | エッジケース分類 | v1.8 破壊シナリオ（代表 Case ID） | 検証状態 |
| :-: | :--- | :--- | :-: |
| 1 | Null / Empty / Blank | `D-04` 空 `assetId`/`blobKey`/`sourceCaseId`/`newCaseId`・空白のみ ID、`D-27` 空 `tenantUid`/`kdfFingerprint`/空要素配列、`D-30` `null`/`undefined`/空文字ポリシー、`O-03` 空 `containerBytes`/空パスフレーズ（`D04-F06`, `D27-F05`, `D30-F08`, `O03-F08`） | 設計済 |
| 2 | 最小値 / 最大値 / 範囲外 | `D-04` 負数/小数/`NaN` `byteLength`（`0` は許容）、`D-27` `headerRevision: 0` / `kdfGeneration: 0` / 非整数、`D-30` `1m`（`59_999ms` vs `60_000ms`）・`5m`（`299_999ms` vs `300_000ms`）・負数エポック時刻・`hiddenSinceEpochMs > nowEpochMs`、`O-03` `revision: 0`（`D04-F06`, `D27-F05`, `D30-F08`, `O03-F09`） | 設計済 |
| 3 | フォーマット / 文字コード / TZ / ロケール | `D-04` `|` 区切り文字混入 `assetId`/`blobKey`、`D-27` 不正 ISO-8601 日時（`'not-a-date'`）・異なる TZ オフセット（`+09:00` vs `Z`）の厳密エポック比較、`DOM-C01` 日本語ファイル名＋実名仮名マスクコピー（`D04-F06`, `D27-F05`, `DOM-C01`） | 設計済 |
| 4 | 重複データ / 一意性制約違反 | `D-04` 重複 `blobKey`・重複 `node.id`/`edge.id` の先勝ち重複除去、`D-27` 同一スナップショット内で `wrappedCaseKeyIds` と `shreddedCaseIds` が同時重複（Tombstone-Wins で必ず破棄側優先・復活阻止）（`D04-F06`, `D27-F06`） | 設計済 |
| 5 | 競合状態 / 同時更新 / 非同期クロージャ | `useWorkspaceSlice.deepCopyCaseWorkspace` 完了直後の同期 `casesRef.current`/`headerRef.current` 更新により直後の `commitActiveCase` が新事案を上書き消失させないこと、`D-27` 同時 `updatedAtIso` での決定論ローカル維持、`O-01` 連続 `hidden` イベントで初回 `hiddenSinceEpochMs` を上書き延長させないこと（`SLICE-F01`, `D27-F06`, `O01-F07`） | 設計済 |
| 6 | リトライ / タイムアウト / 部分失敗 | `O-03.pushEncryptedVaultKeyHeader` でオンライン `pushRemoteChunk` が失敗/例外時にクラッシュせずオフラインキューへフォールバック積込すること、`O-02` 2 個目 Blob 失敗時の 1 個目新 Blob 削除＋`rollbackAllocatedCaseKey`（`O03-F09`, `O02-F08`） | 設計済 |
| 7 | ロールバック / 整合性破綻 / Zeroize | `O-03.restoreFullEncryptedBackup` で ①外層改ざん、②内層 `manifestSha256` 不一致、③`verifyRestoredVaultBundle` 失敗（誤パスフレーズ）のいずれでも **`purgeLocalVaultDataBeforeRestore` / `clearAll` / `applyRestoredVaultHeader` / `putKv` / `restoreEncryptedBlobs` の呼出回数が厳密 `0` 回**であること、`O-01.handlePageHide` で `'disabled'` 時でも全鍵全バイト `0` 化、`INT-C03` 他端末パスフレーズ変更検知時の旧 `MVK` アンラップ抑止＆即時 Zeroize（`O03-F08`, `O01-F07`, `INT-C02`, `INT-C03`） | 設計済 |
| 8 | 外部サービス障害 / オフライン | Mode B/C オフライン時の `vault-config` キュー退避、Mode A でのリモート通信 0 回保証、Mode A での `firestore-link` 共有作成ブロック（`O03-C09`, `O03-F09`, `SLICE-C14`） | 設計済 |
| 9 | 権限エラー / 期限切れ / 論理削除 | `O-01.updateBackgroundLockPolicy` の `owner-lock-blocked` 遮断（`OWNER_LOCK_MISMATCH`）、`O-03.restoreFullEncryptedBackup` の未承認遮断（`AUTHORIZATION_DENIED`）、`D-04.filterGraphForWorkspaceDeepCopy` の論理削除ノード＋接続エッジ完全除外、`D-27` シュレッディング済事案の別端末からの復活阻止（`O01-F07`, `O03-F08`, `D04-C07`, `D27-F06`） | 設計済 |
| 10 | 大容量データ / 情報整合 | Office 文書 50MB＋原本 10MB の合算表示（`S02-C03`, `DOM-C01`）、多数ノード・エッジ（100 件超）の論理削除グラフ剪定が線形時間で決定論完了すること（`D04-C07`） | 設計済 |
| 11 | セキュリティ攻撃ベクトル | ①`D-04`/`O-02` 旧 `'blob'` AAD 回帰および AAD クロス事案流用拒否、②`D-27` テナント不一致（`INVARIANT_VIOLATION`）・`__proto__`/`constructor`/`prototype` 汚染拒否、③`B-16`/`O-03` 1 バイト改ざんコンテナによるローカル金庫破壊攻撃拒否、④`SafeMarkdownContent` 実描画での `<script>`/`<img onerror>`/`javascript:`/`data:` XSS 完全無害化、⑤仮名モード時コピーでの実名漏洩防止、⑥クラウド `vault-config` 暗号文への事案 ID 平文非露出（`D04-F06`, `D27-F05`, `O02-F08`, `O03-F08`, `INT-C01`, `INT-C02`, `INT-C03`, `DOM-F01`） | 設計済 |

#### Falsification 詳細マトリクス

| Case ID | 対象部品 / ファイル | エッジ分類 | 破壊シナリオ（入力・攻撃・障害） | 期待結果 |
| :--- | :--- | :---: | :--- | :--- |
| **`D04-F06`** | `D-04 Rev.4` (`crossCaseMigrationPlanner.test.ts`) | #1/#2/#3/#4/#11 | ①`resolveBlobAadSpec` へ未知 `assetKind`・空文字・空白のみ・`|` 混入の `assetId`/`blobKey` を渡す。②`planWorkspaceDeepCopy` へ負数/小数/`NaN` `byteLength` を渡す。③`filterGraphForWorkspaceDeepCopy` へ非 boolean `includeTrash`・空 `node.id`/`edge.id`・重複 ID を渡す。 | 不正入力は全件 `err('INVALID_INPUT')`；重複 ID は先勝ちで一意正規化 |
| **`D27-F05`** | `D-27 Rev.2` (`syncConflictResolver.test.ts`) | #1/#2/#3/#11 | `planVaultKeyHeaderMerge` へ ①`local.tenantUid !== remote.tenantUid`、②`version !== 1`、③`headerRevision: 0` / `1.5`・`kdfGeneration: 0`、④不正 ISO 日時 `'invalid'`、⑤空文字 `kdfFingerprint`、⑥`wrappedCaseKeyIds`/`shreddedCaseIds` 内への空文字または `__proto__`/`constructor`/`prototype` 混入を渡す | ①は `err('INVARIANT_VIOLATION')`、②〜⑥はすべて `err('INVALID_INPUT')` |
| **`D27-F06`** | `D-27 Rev.2` (`syncConflictResolver.test.ts`) | #4/#5/#9 | ①同一スナップショット内で `case-X` が `wrappedCaseKeyIds` と `shreddedCaseIds` 双方に存在する矛盾入力、②同世代＋異なる `kdfFingerprint` かつ `local.updatedAtIso === remote.updatedAtIso`（完全同値タイムスタンプ）、③リモートが古い `kdfGeneration`（`remote < local`）かつ別 `kdfFingerprint` | ①Tombstone-Wins で `case-X` は `mergedShreddedCaseIds`＆`caseIdsToShredLocally` に入り復活不可、②`adoptRemoteCredentials: false`（ローカル維持）・`shouldPushMergedHeader: true`、③`adoptRemoteCredentials: false`・`shouldPushMergedHeader: true` |
| **`D30-F08`** | `D-30 Rev.5` (`vaultConfigPolicy.test.ts`) | #1/#2 | ①`validateBackgroundLockPolicy` へ `null`/`undefined`/`''`/`'10m'`/`0`/`{}` を渡す。②`evaluateBackgroundLock` へ不正ポリシー・`NaN`/`Infinity`/負数 `nowEpochMs`・`hiddenSinceEpochMs > nowEpochMs`（未来時刻）を渡す。③`validateRuntimeConfig` へ不正 `backgroundLockPolicy: '99m'` を渡す。④`listBackgroundLockPolicies()` の返却配列を破壊変更しても次回呼出が不変であること。 | ①〜③すべて `err('INVALID_INPUT')`、④不変性維持 |
| **`O01-F07`** | `O-01 Rev.4` (`vaultSessionOrchestrator.test.ts`) | #5/#7/#9 | ①`owner-lock-blocked` 状態で `updateBackgroundLockPolicy('1m')` → `err('OWNER_LOCK_MISMATCH')`。②不正ポリシー渡し → `err('INVALID_INPUT')`。③`locked`/`uninitialized` 状態で `handleVisibilityChange(true, now)` → `false`（無害 no-op）。④`hidden` を 2 回連続発火しても 1 回目の `hiddenSinceEpochMs` が延長リセットされないこと。⑤`evaluateBackgroundAutoLock` へ逆行時刻（`now < hiddenSince`）を渡しても例外を投げず fail-safe `false` を返すこと。⑥`policy: 'disabled'` のまま `handlePageHide()` を呼ぶと即座にロック＋全鍵全バイト `0` 化されること。 | 全ガード＆Zeroize が仕様通り動作 |
| **`O02-F08`** | `O-02 Rev.4` (`caseWorkspaceOrchestrator.test.ts`) | #6/#7/#11 | Office 文書 Blob の復号で二重ハッシュ不一致または書込失敗が発生した際、先行書込済みの原本証跡 Blob を削除し `rollbackAllocatedCaseKey` を呼び、複製元事案を 100% 無傷に保ちつつ `rawCaseKey` と平文バッファを `finally` で全バイト `0` 化すること；かつ呼出 AAD に旧 `'blob'` が 1 回も含まれないこと | ロールバック・Zeroize・`'blob'` 0 回 |
| **`O03-F08`** | `O-03 Rev.3` (`syncAndPreservationOrchestrator.test.ts`) | #1/#7/#9/#11 | `restoreFullEncryptedBackup` へ ①未承認、②改ざんコンテナ（`decodeContainer` 失敗）、③`verifyRestoredVaultBundle` 失敗（誤パスフレーズ・鍵階層不一致）を渡した場合、**`purgeLocalVaultDataBeforeRestore`・`indexedDbStore.clearAll`・`applyRestoredVaultHeader`・`indexedDbStore.putKv`・`restoreEncryptedBlobs` がすべて厳密 `0` 回**であること | ローカル金庫 1 バイトも破壊されないこと |
| **`O03-F09`** | `O-03 Rev.3` (`syncAndPreservationOrchestrator.test.ts`) | #1/#2/#6/#8 | `pushEncryptedVaultKeyHeader` へ ①不正 `trigger`、②空 `ciphertextBase64` / 不正 `envelope`、③`revision: 0` / `-1` / `1.5` を渡すと送信・キュー 0 回で `err('INVALID_INPUT')`；④Mode B/C で `pushRemoteChunk` がエラー返却または例外を投げた場合はクラッシュせずオフラインキュー（`chunkId: 'vault-config'`）へ退避し `ok({ pushed: false, queuedOffline: true })` を返すこと | 不正入力即拒否・障害時キュー退避 |
| **`SLICE-F01`** | `useWorkspaceSlice` (`useWorkspaceSlice.test.ts`) | #1/#5 | ①Office 文書に `officeFileHash` がある場合に空ハッシュではなく実 `officeFileHash` と `officeFileSizeBytes ?? 0` が `D-04` へ渡ること、②`deepCopyCaseWorkspace` 完了直後に `casesRef.current` と `headerRef.current` が即座に新事案を含む状態へ同期され、直後の別アクション（`commitActiveCase` 等）が新事案を消失させないこと、③`CaseRecord` 型に重複未使用 `caseAiPrompts` が存在しないこと | 空ハッシュ 0 件・連続操作で新事案非消失 |
| **`DOM-F01`** | 実 React 描画＆操作 (`v18RealUiRenderingAndInteractions.test.tsx`) | #9/#11 | ①`SafeMarkdownContent` 実描画で `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `[click](javascript:alert(1))`, `[x](data:text/html,boom)` が生 HTML タグや危険 `href` を一切出力しないこと、②`WorkspaceDeepCopyModal` で `open: false` または `sourceCase: null` 時に空描画（クラッシュゼロ）、③`AppShell`・`AiConsultantPanel`・`WorkspaceDeepCopyModal`・`LibrarySettingsGuideView` で内部管理 ID ゼロ＆`dangerouslySetInnerHTML` ゼロ＆残存 `< 44px` 操作ゼロ（`min-h-[44px]` 遵守） | XSS 出力 0 件・クラッシュ 0 件・タッチ領域違反 0 件 |

---

### 6. Risk Assessment（Mutation Testing 観点による自己レビュー）

以下の致命的ミューテーション（意図的なバグ注入）が v1.8 テストスイートで確実に殺傷（テスト失敗）されることを確認した：

1. **`D-04` / `O-02` で `recordType: 'blob'` へ 1 箇所でも逆戻りさせる変異** → `D04-C06`, `O02-C08`, `INT-C01`（実 AEAD 復号失敗）で即時殺傷。
2. **`useWorkspaceSlice` で Office 文書へ `{ sha256: '', sha512: '' }` を渡し続ける変異、またはコピー後の `casesRef.current` 同期を削る変異** → `SLICE-F01`, `INT-C01` で即時殺傷。
3. **`D-04.filterGraphForWorkspaceDeepCopy` で `includeTrash: false` 時にエッジ除外を忘れる（孤立エッジ残存）変異** → `D04-C07`, `INT-C01` で即時殺傷。
4. **`O-03.restoreFullEncryptedBackup` で `purgeLocalVaultDataBeforeRestore` を `verifyRestoredVaultBundle` より先に呼んでしまう（誤パスフレーズでローカル金庫全消失）変異** → `O03-C08`（順序検証）, `O03-F08`（呼出 0 回検証）, `INT-C02`（実データ無傷検証）の 3 重防御で確実に殺傷。
5. **`D-27.planVaultKeyHeaderMerge` で `remote.updatedAtIso >= local.updatedAtIso`（`>` を `>=` へ緩める）または `requiresRelockForCredentialChange: true` なのに `newRemoteCaseIdsToUnwrap` を空にしない変異、あるいはシュレッディング済事案を復活させる変異** → `D27-C05`, `D27-F06`, `INT-C03` で確実に殺傷。
6. **`O-03.pushEncryptedVaultKeyHeader` で `chunkId` を `'vault_config'`（アンダースコア）へ書き換える変異** → `O03-C09`, `INT-C03` の `VAULT_CONFIG_CHUNK_ID === 'vault-config'` アサーションで即時殺傷（`firestore.rules` 不整合を未然防止）。
7. **`D-30.evaluateBackgroundLock` で `>=` を `>` に変える（境界ミリ秒ズレ）変異、または `O-01.handlePageHide` で `'disabled'` 時に Zeroize をスキップする変異** → `D30-C10`, `O01-C07`, `O01-F07` で確実に殺傷。
8. **`S-02.computeBackupBundlePreview` または `WorkspaceDeepCopyModal` で `doc.officeFileSizeBytes` を加算し忘れる（`0` 固定のまま）変異** → `S02-C03`, `DOM-C01` で即時殺傷。
9. **未カバー 3 スライス（`useAnalysisLedgerSlice` / `useSubmissionShareSlice` / `useUiFeedbackSlice`）で Mode A 共有ブロック・仮名マスク・整数円計算を壊す変異** → `SLICE-C13`〜`SLICE-C15` で即時殺傷。
