# IF定義書: O-03 SyncAndPreservationOrchestrator (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md) / データフォーマット正本: [`docs/DATA_FORMAT_SPEC.md`](../DATA_FORMAT_SPEC.md)

## 1. 基本属性
- **部品ID**: `O-03`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/syncAndPreservationOrchestrator.contract.ts`
- **選択理由**: マルチクラウド保存ルーティング・ETag/Firestore 同期・暗号化鍵ヘッダー（`vault-config`）自動同期と決定的マージ調停・非破壊競合解決・原本ハッシュ一括再検証・**不透明バイナリ暗号化コンテナ（`.shokoban-vault`・全バージョン双方向互換層 `B-16` 連携）フルバックアップ/認証後完全置換復元**・クラウド間移行の実行順序と排他制御を一元調停するため。
- **責務の要約**: マルチクラウド実残量照会・事案別保存先優先ルーティング保存、Mode B/C の双方向暗号化チャンク同期（push/pull）・`GLK` 暗号化鍵ヘッダー（`chunkId: 'vault-config'`）自動プッシュ/プル＆決定的マージ調停（Tombstone-Wins 消去追従・新規事案自動アンラップ・他端末パスフレーズ/Argon2id 変更時安全ロック誘導）・オフライン自動キュー＆復旧再送・非破壊競合解決（ローカル維持/リモート採用）、原本ハッシュ一括再検証、`.shokoban-vault` バイナリ暗号化コンテナの完全バックアップ（未キャッシュクラウドバイナリ補完取得・マスターパスフレーズ一致確認・欠損明示）および **Authenticate-then-Purge-then-Write** 認証後クリーン置換復元、クラウド間移行・孤立 Blob 整理を調停する。
- **非責務 (Non-Responsibilities)**:
  - 各クラウドの HTTP/OAuth/SigV4 プロトコル実装（`B-02`, `B-03`, `B-04`, `B-05`, `B-06` の責務）
  - `.shokoban-vault` の外層 Argon2id/AEAD・DEFLATE 圧縮伸長・SemVer 双方向互換レジストリ実装（`B-16` の責務）
  - ルーティング判定・競合判定・鍵ヘッダーマージ判定・キュー重複統合・コンテナ純粋バイナリフレーミング/検証ロジック（`D-26`, `D-27`, `D-28` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type SyncLifecycleState = 'idle' | 'syncing' | 'conflict-pending' | 'error';

export interface SyncStatusSummary {
  readonly lifecycle: SyncLifecycleState;
  readonly lastSyncedAtIso: string | null;
  readonly lastErrorCode: DomainErrorCode | null;
  readonly unresolvedConflictCount: number;
  readonly pendingOfflineQueueCount: number;
  readonly providerQuotas: readonly StorageProviderQuota[];
}

export interface RemoteChunkSnapshot {
  readonly meta: SyncChunkVersionMeta;
  readonly scopeRef: VaultScopeRef;
  readonly envelope: CascadeEnvelope;
}

export interface RemoteChunkPushInput {
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly revision: number;
  readonly updatedAtIso: string;
  readonly envelope: CascadeEnvelope;
  readonly expectedRemoteEtag?: string;
}

export interface PendingSyncConflictRecord {
  readonly conflictId: string;
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly localRevision: number;
  readonly remoteRevision: number;
  readonly conflictBackupChunkId: string;
  readonly detectedAtIso: string;
  readonly reason: string;
  readonly remoteEnvelope: CascadeEnvelope;
}

export interface ConflictResolutionOutcome {
  readonly conflictId: string;
  readonly decision: ConflictResolutionDecision;
  readonly appliedRevision: number;
  readonly appliedEnvelope: CascadeEnvelope;
  readonly localBackupChunkId?: string;
}

export interface OfflineQueueFlushResult {
  readonly flushedCount: number;
  readonly failedCount: number;
  readonly remainingCount: number;
  readonly skippedOffline: boolean;
}

export interface ExportFullEncryptedBackupInput {
  readonly passphrase: string;
  readonly targetFormatVersion?: DataFormatSemVer;
  readonly paddingBlockSize?: number;
}

export interface ExportFullEncryptedBackupOutcome {
  readonly fileName: string;
  readonly containerBytes: Uint8Array;
  readonly formatVersion: DataFormatSemVer;
  readonly bundledCaseCount: number;
  readonly bundledBlobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly totalBytes: number;
  readonly compatibilityWarnings: readonly string[];
}

export interface RestoreFullEncryptedBackupInput {
  readonly containerBytes: Uint8Array;
  readonly passphrase: string;
}

export interface RestoreFullEncryptedBackupOutcome {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly restoredCaseCount: number;
  readonly restoredBlobCount: number;
}

export type VaultKeyHeaderSyncTrigger =
  | 'vault-init'
  | 'case-create'
  | 'case-deep-copy'
  | 'case-shred'
  | 'passphrase-change'
  | 'argon2-change';

export interface PushEncryptedVaultKeyHeaderInput {
  readonly trigger: VaultKeyHeaderSyncTrigger;
  readonly envelope: CascadeEnvelope;
  readonly revision: number;
}

export interface PushEncryptedVaultKeyHeaderOutcome {
  readonly pushed: boolean;
  readonly queuedOffline: boolean;
}

export interface SyncAndPreservationContextPort {
  getOperationMode(): OperationMode;
  getTenantUid(): string | null;
  isOnline?(): boolean;
  isConfirmationApproved(action: 'restore-backup' | 'cleanup-orphans'): boolean;
  getCaseEvidenceIntegrityRecords(caseId: string): readonly EvidenceIntegrityRecord[];
  loadOriginalEvidenceBytes(evidenceId: string, caseId: string): Promise<Result<Uint8Array>>;
  listReferencedBlobIds(): readonly string[];
  getCasePreferredProvider?(caseId: string): CloudProviderId | undefined;
  listRemoteChunks?(): Promise<Result<readonly RemoteChunkSnapshot[]>>;
  pushRemoteChunk?(input: RemoteChunkPushInput): Promise<Result<SyncChunkVersionMeta>>;
  listProviderBlobs?(
    provider: CloudProviderId,
  ): Promise<Result<readonly { readonly blobId: string; readonly bytes?: Uint8Array }[]>>;
  deleteProviderBlob?(provider: CloudProviderId, blobId: string): Promise<Result<void>>;
  putProviderBlob?(
    provider: CloudProviderId,
    blobId: string,
    encryptedBytes: Uint8Array,
  ): Promise<Result<void>>;
  getProviderQuotas?(): Promise<Result<readonly StorageProviderQuota[]>>;
  updateEvidenceLastVerifiedAt?(
    caseId: string,
    verifiedAtIso: string,
    passedEvidenceIds: readonly string[],
  ): Promise<Result<void>>;
  exportAllEncryptedBlobs?(): Promise<Result<Readonly<Record<string, CascadeEnvelope>>>>;
  restoreEncryptedBlobs?(
    blobs: Readonly<Record<string, CascadeEnvelope>>,
  ): Promise<Result<void>>;
  verifyMasterPassphrase?(passphrase: string): Promise<Result<true>>;
  getOuterArgon2Params?(): Argon2Params;
  getVaultKeyHeader?(): Readonly<Record<string, unknown>> | null;
  fetchRemoteEncryptedBlob?(blobKey: string): Promise<Result<CascadeEnvelope | null>>;
  verifyRestoredVaultBundle?(
    bundle: CanonicalVaultBackupBundle,
    passphrase: string,
  ): Promise<Result<void>>;
  purgeLocalVaultDataBeforeRestore?(): Promise<Result<void>>;
  applyRestoredVaultHeader?(header: Readonly<Record<string, unknown>>): Promise<Result<void>>;
}

export interface SyncAndPreservationOrchestrator {
  getSyncStatus(): SyncStatusSummary;
  refreshProviderQuotas(): Promise<Result<readonly StorageProviderQuota[]>>;
  persistEncryptedChunk(input: {
    readonly scopeRef: VaultScopeRef;
    readonly chunkId: string;
    readonly envelope: CascadeEnvelope;
  }): Promise<Result<void>>;
  persistEncryptedBlob(
    blobId: string,
    encryptedBytes: Uint8Array,
    preferredProvider?: CloudProviderId,
    caseId?: string,
  ): Promise<Result<{ readonly storedProvider: CloudProviderId }>>;
  getOfflineQueue(): readonly OfflineSyncQueueEntry[];
  flushOfflineQueue(): Promise<Result<OfflineQueueFlushResult>>;
  synchronizeNow(): Promise<Result<{ readonly pushedCount: number; readonly pulledCount: number; readonly conflictCount: number }>>;
  pushEncryptedVaultKeyHeader?(
    input: PushEncryptedVaultKeyHeaderInput,
  ): Promise<Result<PushEncryptedVaultKeyHeaderOutcome>>;
  reconcileRemoteVaultKeyHeader?(input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan>;
  listPendingConflicts(): readonly PendingSyncConflictRecord[];
  resolvePendingConflict(
    conflictId: string,
    decision: ConflictResolutionDecision,
  ): Promise<Result<ConflictResolutionOutcome>>;
  runBatchOriginalHashReverification(caseId: string): Promise<Result<BatchReverificationReport>>;
  exportFullEncryptedBackup(
    input: ExportFullEncryptedBackupInput,
  ): Promise<Result<ExportFullEncryptedBackupOutcome>>;
  restoreFullEncryptedBackup(
    input: RestoreFullEncryptedBackupInput,
  ): Promise<Result<RestoreFullEncryptedBackupOutcome>>;
  migrateBetweenClouds(source: CloudProviderId, target: CloudProviderId): Promise<Result<{ readonly migratedCount: number }>>;
  cleanupOrphanBlobs(provider: CloudProviderId, dryRun: boolean): Promise<Result<{ readonly orphanIds: readonly string[]; readonly deletedCount: number }>>;
}
```
- **入力 (Inputs)**: `VaultScopeRef` 付の暗号化済チャンク/Blob（任意 `preferredProvider` / `caseId`）、同期・キュー再送トリガー、暗号化済鍵ヘッダープッシュ入力（6種トリガー・`GLK` 暗号化済 `CascadeEnvelope`・リビジョン）、ローカル/リモート鍵ヘッダースナップショット、競合解決指示（`conflictId`, `decision`）、再検証対象事案 ID、`.shokoban-vault` 書き出し入力（マスターパスフレーズ・任意出力 SemVer・パディング粒度）、`.shokoban-vault` 復元入力（バイナリコンテナ `Uint8Array`・マスターパスフレーズ）、移行元/先プロバイダ、`dryRun` フラグ。
- **出力 (Outputs)**: 明示的 `SyncLifecycleState`・`pendingOfflineQueueCount`・`providerQuotas` を含む同期サマリ、保存先プロバイダ、オフラインキュー再送結果、双方向同期件数＆競合件数、鍵ヘッダープッシュ結果（`pushed` / `queuedOffline`）、鍵ヘッダー決定的マージ計画（`VaultKeyHeaderMergePlan`）、未解決競合一覧（リモート暗号化エンベロープ付）、競合解決適用結果、一括再検証レポート、`.shokoban-vault` バイナリ出力結果（フォーマット SemVer・同梱事案/バイナリ件数・欠損キー一覧・総バイト数・互換警告）、復元結果（検出 SemVer・復元事案/バイナリ件数）、孤立 Blob 整理結果。
- **想定内エラー (Result Errors)**:
  - `CONFLICT`: 同期排他中または競合発生（非破壊コピー生成済）。
  - `NOT_FOUND`: 存在しない `conflictId` への解決試行。
  - `UNSUPPORTED_FORMAT_VERSION`: 未登録の `.shokoban-vault` データフォーマット SemVer 指定または読込。
  - `AUTHENTICATION_FAILED`: バックアップ出力時の現行金庫マスターパスフレーズ不一致、または復元時の外層 AEAD 認証失敗・改ざん・誤パスフレーズ・内層鍵階層アンロック失敗。
  - `AUTHORIZATION_DENIED` / `QUOTA_EXCEEDED` / `INVARIANT_VIOLATION` / `INVALID_INPUT` / `EXTERNAL_IO_ERROR` / `TIMEOUT`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 運用モード（Mode A では IndexedDB のみへ保存し外部クラウド I/O ゼロ。`pushEncryptedVaultKeyHeader` も Mode A では外部送信せず `{ pushed: false, queuedOffline: false }` を返す）。
- オンライン接続状態（`context.isOnline?.() ?? true`）・同期排他ロック・確認モーダル承認（復元/孤立 Blob 削除時）。
- 事案単位の既定クラウド保存先上書き（`preferredProvider ?? (caseId ? context.getCasePreferredProvider?.(caseId) : undefined)`）。
- `pushEncryptedVaultKeyHeader` を起動する 6 種トリガー（`vault-init` / `case-create` / `case-deep-copy` / `case-shred` / `passphrase-change` / `argon2-change`）。

### 3.2 内部不変条件（連携で保証する条件）
- 常にローカル IndexedDB（`B-02`）へ先行永続化したうえで、Mode B/C のみリモートへ同期する（オフライン耐性）。
- `persistEncryptedChunk` / `flushOfflineQueue` / `synchronizeNow` / `resolvePendingConflict` / `refreshProviderQuotas` / `runBatchOriginalHashReverification` の不変条件は Wave 4 確定仕様と完全同一を維持する。
- **`.shokoban-vault` 完全バックアップ出力（`exportFullEncryptedBackup`・Rev.2・`REQ-132`）の不変条件**:
  - 旧 `.shokoban-vault.json`（v1/v2）JSON 出力は完全廃止し、常に `.shokoban-vault` 拡張子の不透明バイナリ暗号化コンテナを出力する。
  - `containerCodec` 未注入時は `INVARIANT_VIOLATION`、トリム後空 `passphrase` は `INVALID_INPUT` を返す。
  - 外層パスフレーズ誤入力による復元不能を防止するため、`context.verifyMasterPassphrase` が提供されている場合はエンコード前に必ず照合し、不一致時は `AUTHENTICATION_FAILED` で即中止する。
  - 金庫ヘッダー（`context.getVaultKeyHeader?.()`）およびローカル `B-02` の暗号化チャンク群（`global` チャンクおよび全 `case/*` チャンク）を取得し、`header` または `encryptedGlobal` が欠落している場合は `INVARIANT_VIOLATION` を返す。外層 KDF パラメータは `context.getOuterArgon2Params?.()`（未提供時は `D-30` 標準ベースライン）を使用する。
  - `context.listReferencedBlobIds()` で列挙された全参照バイナリキーについて、ローカル `context.exportAllEncryptedBlobs`（または `B-02.getEncryptedBlob` UTF-8 JSON エンベロープ）に未キャッシュのキーがあれば `context.fetchRemoteEncryptedBlob` で補完取得を試行する。取得不能なキーは黙殺せず `missingBlobKeys` に明示返却する。
  - `D-28.validateCanonicalBundle` で検証済の `CanonicalVaultBackupBundle` を `B-16.encodeContainer` へ渡し、外層カスケード AEAD＋64 KiB パディング＋DEFLATE 圧縮＋Raw バイナリフレームへエンコードして返却する（出力 SemVer 既定 `'1.0.0'`）。
- **`.shokoban-vault` 認証後完全置換復元（`restoreFullEncryptedBackup`・Rev.3・`REQ-132` / `REQ-138`）の不変条件**:
  - 確認モーダル未承認時は `AUTHORIZATION_DENIED`、空バイナリまたはトリム後空 `passphrase` は `INVALID_INPUT`、`containerCodec` 未注入時は `INVARIANT_VIOLATION` を返す。
  - **Authenticate-then-Purge-then-Write 原則（厳格 3 段階原子的置換）**:
    1. **Authenticate（完全認証・ローカル変更ゼロ）**: `B-16.decodeContainer`（外層 AEAD 認証・DEFLATE 上限伸長・`manifestSha256` 定数時間検証・`D-28.validateCanonicalBundle`）を実行し、さらに `context.verifyRestoredVaultBundle` が提供されている場合はマスターパスフレーズによる内層鍵階層（`header`＋`encryptedGlobal`）アンロック可否まで検証する。いずれか 1 つでも失敗した時点で即座にエラーを返し、ローカル IndexedDB（`B-02`）および金庫ヘッダーへ 1 バイトも変更・削除を行わない。
    2. **Purge（旧ローカルデータ完全消去）**: Stage 1 全検証が通過した後にのみ、既存のローカル金庫チャンク・旧事案・旧バイナリを完全消去する（`context.purgeLocalVaultDataBeforeRestore` が提供されていればそれを呼び出し、未提供時は `B-02.clearAll` または既存全チャンク/Blob の削除を実行する）。これにより、復元前端末にのみ存在した旧事案・旧ファイル・旧ヘッダーが残留して混在する状態を完全に防ぐ。
    3. **Write（復元データ書込）**: Purge 完了後にのみ ①`context.applyRestoredVaultHeader?.(bundle.header)`、②`B-02.putChunk`（`global` および全 `encryptedCases`）、③`context.restoreEncryptedBlobs`（未提供時は各エンベロープを UTF-8 JSON バイト列として `B-02.putEncryptedBlob` へ書込）を順に適用し、`{ detectedFormatVersion, restoredCaseCount, restoredBlobCount }` を返却する。
- **Mode B / C 暗号化鍵ヘッダー自動同期（`pushEncryptedVaultKeyHeader` / `reconcileRemoteVaultKeyHeader`・Rev.3・`REQ-139`）の不変条件**:
  - 既存許可済みチャンク ID **`VAULT_CONFIG_CHUNK_ID`（`'vault-config'`）**・スコープ `{ scope: 'global' }`・`chunkType: 'vault-config'` を使用し、`firestore.rules` の変更を一切伴わず、かつ平文メタデータを外部クラウドへ一切露出しない（`GLK` による二重カスケード AEAD 暗号化済 `CascadeEnvelope` のみ送受信）。
  - `pushEncryptedVaultKeyHeader(input)`:
    - `input.trigger` が規定 6 種（`vault-init` / `case-create` / `case-deep-copy` / `case-shred` / `passphrase-change` / `argon2-change`）以外の場合は `INVALID_INPUT`（`field: 'trigger'`）、`input.envelope` が非オブジェクトまたは `CascadeEnvelope` 必須項目欠落の場合は `INVALID_INPUT`（`field: 'envelope'`）、`input.revision` が 1 以上の正の整数でない場合は `INVALID_INPUT`（`field: 'revision'`）を返す。
    - `Mode A` では外部通信を行わず `{ pushed: false, queuedOffline: false }` を返す。
    - `Mode B / C` では `B-02.putChunk` へローカル永続化したうえで、オンラインかつ `context.pushRemoteChunk` が利用可能なら `scopeRef: { scope: 'global' }`, `chunkId: 'vault-config'` としてリモートへ即時送信する。オフライン時またはリモート送信失敗時は自動的にオフライン同期キューへ登録し `{ pushed: false, queuedOffline: true }` を返す（次回復旧時に自動再送）。
  - `reconcileRemoteVaultKeyHeader(input)`:
    - 判定ロジックを `D-27.planVaultKeyHeaderMerge` へ全面委譲する（`O-03` 内にマージ判定を重複記述しない）。
    - 結果の `requiresRelockForCredentialChange === true`（他端末でのパスフレーズ変更または Argon2id パラメータ変更を検知）時は、呼び出し元（ストア層）が安全に最新ヘッダーを保存しつつ、旧セッションでの新規事案アンラップをスキップして即座に金庫ロック＆全鍵 Zeroize へ遷移し、新しいマスターパスフレーズでの再解錠を案内する。
    - `caseIdsToShredLocally` が非空（他端末で完全消去された事案を Tombstone-Wins で検知）の場合は、当該事案のローカルチャンク・バイナリ・RAM 鍵を即時破棄する。
- すべての長時間 I/O（再検証・移行・バックアップ・復元・同期・オフラインキュー再送）を `O-05` 進捗バーへリアルタイム報告する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`, `D-07`, `D-26`, `D-27`, `D-28`, `B-01`, `B-02`, `B-03`, `B-04`, `B-05`, `B-06`, `B-16`, `O-05`。
- **交換境界**: バックグラウンド Service Worker Sync API 対応へ拡張する場合に調停戦略を交換する。将来の `.shokoban-vault` フォーマット改定は `B-16` レジストリへ新規 SemVer コーデックを追加することで `O-03` の変更を最小化する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜③ Rev.2 記載のとおり。④ `.shokoban-vault` 復元時に既存 IndexedDB データを消去せず上書きマージのみ行う案（旧事案・旧ファイルが残留し整合性破壊）。⑤ `VaultKeyHeader` を平文 JSON フィールドまたは新規 Firestore コレクションへ追加保存する案（`firestore.rules` 変更＋平文メタデータ漏洩）。
- **棄却理由**: ④ v1.8 Rev.3（`REQ-138`）で **Authenticate-then-Purge-then-Write** 3 段階置換を厳格化し、認証失敗時は 1 バイトも変更せず、認証成功後のみ旧ローカルデータを完全消去してから復元書込する契約へ確定した。⑤ v1.8 Rev.3（`REQ-139`）で既存の許可済みグローバルチャンク `vault-config` へ `GLK` 暗号化エンベロープとして格納する方式を採用し、`firestore.rules` 無変更かつ平文メタデータ露出ゼロを実現した。

## 6. ステータス（v1.8 Rev.3）
- **現在フェーズ**: v1.8 Rev.3 **Phase 9 検収済**（Phase 2 再監査 10/10 Pass・Phase 8 全自動検証通過・Phase 9 検収合格）。
