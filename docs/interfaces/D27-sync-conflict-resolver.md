# IF定義書: D-27 SyncConflictResolver (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-27`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-sync`
- **目標契約ファイル**: `src/domain/sync/syncConflictResolver.contract.ts`
- **選択理由**: オフライン編集やマルチデバイス同期時の競合でデータを 1 バイトも消失させない「非破壊競合解決」、および Mode B / Mode C 間の暗号化鍵ヘッダ（`chunkId: 'vault-config'`）決定的マージ（シュレッディング和集合伝播・新規事案鍵取り込み・他端末パスフレーズ/Argon2id 変更検知）の判定規則をネットワーク I/O・暗号実装から独立検証するため。
- **責務の要約**: オフライン/マルチデバイス同期時のリビジョン番号・ETag・更新ハッシュ比較による高速前進／非破壊競合コピー保全判定、競合解決（ローカル維持／リモート採用）の非破壊実行計画生成、オフライン同期キューの決定論的統合（重複コアレス）、およびマルチデバイス暗号化鍵ヘッダ（`vault-config`）の決定的マージ計画生成（シュレッディング和集合優先・新規事案アンラップ対象抽出・他端末パスフレーズ/Argon2id 再ラップ検知時の安全ロック指示）を行う。
- **非責務 (Non-Responsibilities)**:
  - クラウド送受信・ETag 取得・オンライン回線検知（`B-03〜B-06`, `O-03` の責務）
  - 競合解決確認ダイアログ表示（`O-05`, UI 層の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface SyncChunkVersionMeta {
  readonly chunkId: string;
  readonly revision: number;
  readonly etagOrHash: string;
  readonly updatedAtIso: string;
}

export type SyncResolutionAction =
  | 'no-op-identical'
  | 'fast-forward-push-local'
  | 'fast-forward-pull-remote'
  | 'conflict-preserve-both';

export interface SyncResolutionPlan {
  readonly chunkId: string;
  readonly action: SyncResolutionAction;
  readonly nextRevision: number;
  readonly conflictBackupChunkId?: string;
  readonly reason: string;
}

export interface OfflineSyncQueueEntry {
  readonly chunkKey: string; // e.g. "global/global_main" or "case/case-001/case_main"
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly revision: number;
  readonly queuedAtIso: string;
  readonly retryCount: number;
  readonly lastErrorCode: DomainErrorCode | null;
}

export type ConflictResolutionDecision = 'keep-local' | 'adopt-remote';

export type ConflictResolutionPlan =
  | {
      readonly chunkId: string;
      readonly decision: 'keep-local';
      readonly nextRevision: number;
      readonly shouldPushToRemote: true;
    }
  | {
      readonly chunkId: string;
      readonly decision: 'adopt-remote';
      readonly nextRevision: number;
      readonly shouldPushToRemote: false;
      readonly localBackupChunkId: string; // 既存ローカル版を非破壊退避する必須 ID
    };

export const VAULT_CONFIG_CHUNK_ID = 'vault-config' as const;

export interface SyncableVaultKeyHeaderSnapshot {
  readonly version: 1;
  readonly tenantUid: string;
  readonly headerRevision: number;
  readonly kdfGeneration: number;
  readonly kdfFingerprint: string;
  readonly wrappedCaseKeyIds: readonly string[];
  readonly shreddedCaseIds: readonly string[];
  readonly updatedAtIso: string;
}

export interface VaultKeyHeaderMergePlan {
  readonly tenantUid: string;
  readonly nextHeaderRevision: number;
  readonly nextKdfGeneration: number;
  readonly adoptRemoteCredentials: boolean;
  readonly requiresRelockForCredentialChange: boolean;
  readonly mergedShreddedCaseIds: readonly string[];
  readonly caseIdsToShredLocally: readonly string[];
  readonly newRemoteCaseIdsToUnwrap: readonly string[];
  readonly localOnlyCaseIdsToKeep: readonly string[];
  readonly shouldPushMergedHeader: boolean;
  readonly hasChangesForLocal: boolean;
}

export interface SyncConflictResolver {
  evaluateSyncState(input: {
    readonly baseSyncedMeta: SyncChunkVersionMeta | null;
    readonly localMeta: SyncChunkVersionMeta;
    readonly remoteMeta: SyncChunkVersionMeta | null;
    readonly detectedAtIso: string;
  }): Result<SyncResolutionPlan>;
  coalesceOfflineQueueEntry(
    existingQueue: readonly OfflineSyncQueueEntry[],
    incoming: OfflineSyncQueueEntry,
  ): Result<readonly OfflineSyncQueueEntry[]>;
  planConflictResolution(input: {
    readonly chunkId: string;
    readonly localRevision: number;
    readonly remoteRevision: number;
    readonly decision: ConflictResolutionDecision;
    readonly hasRemoteEnvelope: boolean;
    readonly resolvedAtIso: string;
  }): Result<ConflictResolutionPlan>;
  planVaultKeyHeaderMerge(input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan>;
}
```
- **入力 (Inputs)**: 前回同期基準メタ、ローカル最新メタ、リモート最新メタ、検知時刻（注入）、既存オフライン同期キューと新規投入エントリ、競合解決判断（`keep-local` / `adopt-remote`）・リモート暗号化エンベロープ保全有無・解決時刻（注入）、またはローカル/リモート双方の `SyncableVaultKeyHeaderSnapshot`。
- **出力 (Outputs)**: 4択の解決アクション、`nextRevision`、競合時の非破壊退避 ID、重複統合済オフライン同期キュー、判別共用体の競合解決実行計画（`ConflictResolutionPlan`）、またはマルチデバイス鍵ヘッダ決定的マージ計画（`VaultKeyHeaderMergePlan`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `revision < 0` または非整数、異なる `chunkId` 間の比較、空 `etagOrHash`、空 `chunkKey`/`chunkId`、`scope === 'case'` 時の空 `caseId`、同一 `chunkKey` なのに `existingQueue` 側と `incoming` 側で `chunkId` または `scopeRef` が矛盾する場合、負または非整数の `retryCount`、不正な ISO 日時、未知の `decision`、`planVaultKeyHeaderMerge` での非オブジェクト・`version !== 1`・空 `tenantUid` / `kdfFingerprint`・不正 `updatedAtIso`・`headerRevision < 1` または非整数・`kdfGeneration < 1` または非整数・配列以外の ID 一覧・禁止プロトタイプキー（`__proto__` / `constructor` / `prototype`）または空/空白のみ事案 ID の混入。
  - `INVARIANT_VIOLATION`: `planConflictResolution` で `decision === 'adopt-remote'` にもかかわらず `hasRemoteEnvelope === false` の場合、または `planVaultKeyHeaderMerge` で `local.tenantUid !== remote.tenantUid`（異テナント鍵ヘッダの混入拒否）の場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- オンライン復帰または定期同期の実行タイミングであること（`O-03` が `isOnline()` を判定）。
- 競合解決方針（`keep-local` / `adopt-remote`）が利用者の明示操作により選択済みであること。
- `planVaultKeyHeaderMerge` に渡すリモート鍵ヘッダは、呼び出し元が `chunkId: 'vault-config'` チャンクを現行 `GLK` で二重カスケード AEAD 復号検証済みであること（未認証の平文ヘッダを直接渡さない）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- ローカル・リモートの双方が `baseSyncedMeta` から独立して変更され `etagOrHash` が異なる場合、**絶対に自動上書きせず必ず `conflict-preserve-both`** を返し、退避コピー ID（`conflictBackupChunkId`）を発行する。
- `localMeta.etagOrHash === remoteMeta.etagOrHash` の場合は常に `no-op-identical` とする。
- 勝敗判定で常に `nextRevision === Math.max(local, remote) + 1`（同期不要時を除く）の単調増加を維持する。
- `coalesceOfflineQueueEntry` は `existingQueue` 全要素および `incoming` の整合を検証し、入力配列を一切破壊変更しない。同一 `chunkKey` が既存する場合は `chunkId`/`scopeRef` 一致を検証したうえで、`incoming.revision >= existing.revision` なら同一位置で `incoming` へ置換し、`incoming.revision < existing.revision`（古い遅延イベント）なら既存エントリを無改変維持する。新規 `chunkKey` は末尾へ追記し、異なる `chunkKey` 間の FIFO 順序を保持する。
- `planConflictResolution` は双方の決定で `nextRevision = Math.max(localRevision, remoteRevision) + 1` を保証する。`'keep-local'` では `shouldPushToRemote: true` を返し、`'adopt-remote'` では `hasRemoteEnvelope === true` を必須検証したうえで `shouldPushToRemote: false` と決定論的非破壊退避 ID `localBackupChunkId = "${chunkId}__local_backup_${compactTimestamp}"`（`resolvedAtIso` の数字先頭 17 桁）を必ず発行する。
- **マルチデバイス暗号化鍵ヘッダ決定的マージ（`planVaultKeyHeaderMerge`・Rev.2・`REQ-139`）の不変条件**:
  1. `local.tenantUid !== remote.tenantUid` は即座に `INVARIANT_VIOLATION` で拒否し、別金庫ヘッダとの混在を防止する。
  2. **シュレッディング和集合最優先（Tombstone-Wins）**: `mergedShreddedCaseIds` は `local.shreddedCaseIds ∪ remote.shreddedCaseIds` の重複排除・コードポイント昇順配列とし、一度シュレッディングされた事案 ID が別端末からの同期で復活することを絶対に禁止する。`caseIdsToShredLocally` にはローカルの `wrappedCaseKeyIds` に残存している `mergedShreddedCaseIds` 要素を重複排除・昇順で列挙する（同一スナップショット内で `wrappedCaseKeyIds` と `shreddedCaseIds` が重複している場合も Tombstone-Wins により削除対象に含め、`newRemoteCaseIdsToUnwrap` および `localOnlyCaseIdsToKeep` には絶対に含めない）。
  3. **他端末パスフレーズ／Argon2id 変更検知と安全ロック優先**: `(remote.kdfGeneration > local.kdfGeneration)` または `(remote.kdfGeneration === local.kdfGeneration && remote.kdfFingerprint !== local.kdfFingerprint && remote.updatedAtIso > local.updatedAtIso)`（厳密不等号 `>`。同一タイムスタンプ同率時はローカル維持）を満たす場合、リモート側が新しいマスターパスフレーズ／Argon2id 世代であると判定し、`adoptRemoteCredentials: true`・`requiresRelockForCredentialChange: true`・`nextKdfGeneration: remote.kdfGeneration` を返す。このとき **`newRemoteCaseIdsToUnwrap` は必ず空配列 `[]`** とし、旧パスフレーズで解錠済みの現端末で不整合な事案アンラップを行わせず、ローカル鍵ヘッダ更新後の即時完全ロック（Zeroize）＋再解錠案内へ安全誘導する。
  4. **同一鍵世代での新規・複製事案自動復号対象抽出 ＆ ローカル固有事案抽出**: `requiresRelockForCredentialChange === false` の場合、`newRemoteCaseIdsToUnwrap` には `remote.wrappedCaseKeyIds` のうち `local.wrappedCaseKeyIds` にも `mergedShreddedCaseIds` にも含まれない事案 ID のみを重複排除・昇順で返す。`localOnlyCaseIdsToKeep` には `local.wrappedCaseKeyIds` のうち `remote.wrappedCaseKeyIds` にも `mergedShreddedCaseIds` にも含まれない事案 ID のみを重複排除・昇順で返す。
  5. **双方向マージ後の再送信判定 ＆ ローカル変更判定**: `localHasNewerCredentials = (local.kdfGeneration > remote.kdfGeneration) || (local.kdfGeneration === remote.kdfGeneration && local.kdfFingerprint !== remote.kdfFingerprint && local.updatedAtIso > remote.updatedAtIso)` とする。`localOnlyCaseIdsToKeep.length > 0`、または `mergedShreddedCaseIds.length > normalizedRemoteShredded.length`（ローカル側のみが保持するシュレッディング記録あり）、または `localHasNewerCredentials` のいずれかを満たす場合は `shouldPushMergedHeader: true` かつ `nextHeaderRevision = Math.max(local.headerRevision, remote.headerRevision) + 1` とする。それ以外は `shouldPushMergedHeader: false` かつ `nextHeaderRevision = Math.max(local.headerRevision, remote.headerRevision)` とする。`hasChangesForLocal` は `adoptRemoteCredentials || caseIdsToShredLocally.length > 0 || newRemoteCaseIdsToUnwrap.length > 0 || mergedShreddedCaseIds.length > normalizedLocalShredded.length || nextHeaderRevision > local.headerRevision` で決定論的に算出する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 3-way フィールド単位マージや CRDT ベース同期、鍵ヘッダ同期の将来スキーマ拡張時に本部品を更新・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 「更新日時が新しい方が勝つ（Last-Write-Wins）」による自動上書き。② オフライン同期キューの重複統合や競合解決リビジョン計算を `vaultStore.tsx` や `O-03` に直書きする案、あるいはキュー統合だけの 1 メソッド薄ラッパー部品を新設する案。③ Phase 1 初版の `localBackupChunkId?: string` オプショナル同居案。④ 鍵ヘッダ同期マージ用に新規部品 `D-37` を追加し 1 メソッド薄部品とする案、または `useSyncSlice.ts` へアドホックに直書きする案（`REQ-139` 検討）。
- **棄却理由**: ①〜③ Wave 4 記載のとおり。④ 鍵ヘッダ同期マージは「複数端末間の状態収束（シュレッディング和集合・新規事案抽出・資格情報世代判定・再送信要否）」という `D-27` と完全同一のマルチデバイス同期整合ドメインに属し、暗号バイト列や外部 I/O に依存しない純粋決定論モデルであるため、部品数を増やさず `D-27` Rev.2 へ統合した。
- **改定履歴**:
  - Rev.1（Wave 4）: `evaluateSyncState`・`coalesceOfflineQueueEntry`・`planConflictResolution` を確定（Phase 8 検証済）。
  - Rev.2（v1.8・`REQ-139`）: `VAULT_CONFIG_CHUNK_ID`（`'vault-config'`）および `planVaultKeyHeaderMerge` を追加確定（Phase 2 監査 F-03 で `hasChangesForLocal` / `localOnlyCaseIdsToKeep` / タイムスタンプ同率規則 / `updatedAtIso` 検証を厳密化）。

## 6. ステータス（v1.8 Rev.2）
- **現在フェーズ**: v1.8 Rev.2 **Phase 9 検収済**（Phase 2 再監査 10/10 Pass・Phase 8 全自動検証通過・Phase 9 検収合格）。
