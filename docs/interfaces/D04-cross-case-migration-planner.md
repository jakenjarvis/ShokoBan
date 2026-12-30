# IF定義書: D-04 CrossCaseMigrationPlanner (Rev.4)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-04`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-migration`
- **目標契約ファイル**: `src/domain/migration/crossCaseMigrationPlanner.contract.ts`
- **選択理由**: 共通マスタ（`GLK`）⇄事案別隔離データ（`CK`）、事案間（`CK_A ⇄ CK_B`）の双方向移設・参照整合・2フェーズコミット条件、およびワークスペース全体の完全複製（ディープコピー・新 `CK` 独立再暗号化・保存容量増加警告算出）を外部 I/O なしで決定論的に検証するため。
- **責務の要約**: 人物(`ACT`)・法令(`LAW`)・PII辞書・基礎書類(`E`/`DOC`)・テンプレートの共通(`GLK`)⇄事案(`CK`)および事案間(`CK_A ⇄ CK_B`)双方向移設・独立コピーについて他事案参照ガードと2フェーズ再暗号化計画を生成する。また、事案（ワークスペース）全体の完全複製（ディープコピー：新規 `caseId`・新規独立 `CK_new` への全原本/Office 文書バイナリ正規 AAD 契約付再暗号化・ゴミ箱除外時の論理削除ノード/接続エッジ連動除外・共有パック完全初期化・容量増加警告文生成・ロールバック指針）の実行計画を純粋生成する。
- **非責務 (Non-Responsibilities)**:
  - 実際の再暗号化 Worker 実行・新規 `CK` 乱数生成（`B-01` の責務）
  - IndexedDB / Firestore / クラウドへの書込・削除実行・未キャッシュクラウドバイナリ取得（`B-02`, `B-06`, `O-02`, `O-03` の責務）
  - 確認モーダル表示・移設/独立コピー/ディープコピーのユーザー選択受付（`O-02`, `O-05` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type MigratableAssetKind = 'actor' | 'law' | 'pii-rule' | 'evidence' | 'document' | 'template';
export type MigrationDirection = 'global-to-case' | 'case-to-global' | 'case-to-case';
export type MigrationMode = 'move' | 'independent-copy';
export type MigrationPhaseStep =
  | 'prepare-reencrypt'
  | 'verify-digest'
  | 'write-target'
  | 'delete-source-if-move';

export interface CaseReferenceSnapshot {
  readonly caseId: string;
  readonly caseTitle: string;
  readonly referencedAssetIds: readonly string[];
}

export interface MigrationPlan {
  readonly direction: MigrationDirection;
  readonly mode: MigrationMode;
  readonly assetKind: MigratableAssetKind;
  readonly sourceAssetId: string;
  readonly sourceCaseId?: string;
  readonly targetCaseId: string;
  readonly sourceScope: VaultScope;
  readonly targetScope: VaultScope;
  readonly expectedSourceDigest: DualHashDigest;
  readonly phases: readonly ['prepare-reencrypt', 'verify-digest', 'write-target', 'delete-source-if-move'];
  readonly rollbackPolicy: 'keep-source-untouched-and-discard-target-staging';
}

export type PlanMigrationInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly targetCaseId: string;
      readonly expectedSourceDigest: DualHashDigest;
      readonly allCases: readonly CaseReferenceSnapshot[];
    }
  | {
      readonly direction: 'case-to-case';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly sourceCaseId: string;
      readonly targetCaseId: string;
      readonly expectedSourceDigest: DualHashDigest;
      readonly allCases: readonly CaseReferenceSnapshot[];
    };

export type WorkspaceDeepCopyPhaseStep =
  | 'allocate-case-key'
  | 'reencrypt-blobs-with-dual-hash-verify'
  | 'commit-cloned-case'
  | 'zeroize-temp-keys';

export interface WorkspaceDeepCopyBlobInput {
  readonly blobKey: string;
  readonly assetKind: 'evidence' | 'document';
  readonly assetId: string;
  readonly expectedDigest: DualHashDigest;
  readonly byteLength: number;
  readonly isTrashed?: boolean;
}

export interface WorkspaceDeepCopyPlanInput {
  readonly sourceCaseId: string;
  readonly sourceCaseTitle: string;
  readonly newCaseId: string;
  readonly newTitle: string;
  readonly existingCaseIds: readonly string[];
  readonly includeTrash?: boolean;
  readonly includeAiChatHistory?: boolean;
  readonly blobs: readonly WorkspaceDeepCopyBlobInput[];
}

export interface WorkspaceBlobAadSpec {
  readonly recordType: 'evidence-blob' | 'office-doc';
  readonly recordId: string;
  readonly keyVersion: 1;
}

export interface WorkspaceDeepCopyBlobStep {
  readonly assetKind: 'evidence' | 'document';
  readonly assetId: string;
  readonly sourceBlobKey: string;
  readonly targetBlobKey: string;
  readonly sourceAad: WorkspaceBlobAadSpec;
  readonly targetAad: WorkspaceBlobAadSpec;
  readonly expectedDigest: DualHashDigest;
  readonly byteLength: number;
}

export interface DeepCopyGraphNodeRef {
  readonly id: string;
  readonly refId?: string;
  readonly softDeleted?: boolean;
}

export interface DeepCopyGraphEdgeRef {
  readonly id: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
}

export interface DeepCopyGraphFilterResult {
  readonly keptNodeIds: readonly string[];
  readonly excludedNodeIds: readonly string[];
  readonly keptEdgeIds: readonly string[];
  readonly excludedEdgeIds: readonly string[];
}

export interface WorkspaceDeepCopyPlan {
  readonly sourceCaseId: string;
  readonly newCaseId: string;
  readonly newTitle: string;
  readonly includeTrash: boolean;
  readonly includeAiChatHistory: boolean;
  readonly resetSharePackages: true;
  readonly blobSteps: readonly WorkspaceDeepCopyBlobStep[];
  readonly evidenceFileCount: number;
  readonly documentBlobCount: number;
  readonly totalBlobCount: number;
  readonly estimatedAddedBytes: number;
  readonly storageGrowthWarning: string;
  readonly phases: readonly [
    'allocate-case-key',
    'reencrypt-blobs-with-dual-hash-verify',
    'commit-cloned-case',
    'zeroize-temp-keys',
  ];
  readonly rollbackPolicy: 'keep-source-untouched-and-discard-cloned-case-and-blobs';
}

export interface CrossCaseMigrationPlanner {
  scanCrossCaseReferences(
    assetId: string,
    targetCaseId: string,
    allCases: readonly CaseReferenceSnapshot[],
  ): Result<{ readonly blockingCaseIds: readonly string[]; readonly canMoveSafely: boolean }>;
  planMigration(input: PlanMigrationInput): Result<MigrationPlan>;
  verifyReencryptedCommit(
    plan: MigrationPlan,
    reencryptedPlaintextDigest: DualHashDigest,
  ): Result<{ readonly commitAllowed: boolean; readonly shouldDeleteSource: boolean }>;
  resolveBlobAadSpec(
    assetKind: 'evidence' | 'document',
    assetId: string,
    blobKey: string,
  ): Result<WorkspaceBlobAadSpec>;
  planWorkspaceDeepCopy(input: WorkspaceDeepCopyPlanInput): Result<WorkspaceDeepCopyPlan>;
  filterGraphForWorkspaceDeepCopy(input: {
    readonly includeTrash: boolean;
    readonly trashedEntityIds: readonly string[];
    readonly nodes: readonly DeepCopyGraphNodeRef[];
    readonly edges: readonly DeepCopyGraphEdgeRef[];
  }): Result<DeepCopyGraphFilterResult>;
}
```
- **入力 (Inputs)**: 移設方向・モード・対象資産情報・参照スナップショット・原本ダイジェスト、原本/Office バイナリの AAD 解決引数（`assetKind`, `assetId`, `blobKey`）、ワークスペース完全複製計画入力（複製元/先事案 ID・タイトル・既存事案 ID 一覧・ゴミ箱/AI相談履歴の複製有無・原本証跡および作成文書の全バイナリメタデータ一覧）、およびゴミ箱連動グラフフィルタ入力（`includeTrash`, `trashedEntityIds`, `nodes`, `edges`）。
- **出力 (Outputs)**: 他事案参照走査結果、ロールバック指針付 2 フェーズ `MigrationPlan`、コミット可否判定、正規 `WorkspaceBlobAadSpec`、全バイナリ正規 AAD 付独立再暗号化ステップ・増加容量見積り・容量増加警告文を含む `WorkspaceDeepCopyPlan`、および保持/除外ノード ID・エッジ ID 集合（`DeepCopyGraphFilterResult`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 非移設対象種別、空 ID、`case-to-case` 時の空 `sourceCaseId` または `sourceCaseId === targetCaseId`（自己移設禁止）。`resolveBlobAadSpec` での規定外 `assetKind`・空/空白のみ `assetId` / `blobKey`。`planWorkspaceDeepCopy` での非オブジェクト、空/空白のみ `sourceCaseId` / `sourceCaseTitle` / `newCaseId` / `newTitle`、`existingCaseIds` / `blobs` 非配列、`includeTrash` / `includeAiChatHistory` 指定時の非 boolean、各バイナリの空 `blobKey` / `assetId`・規定外 `assetKind`・不正 `expectedDigest`・負数または非整数 `byteLength`。`filterGraphForWorkspaceDeepCopy` での非オブジェクト・非 boolean `includeTrash`・非配列 `trashedEntityIds`/`nodes`/`edges`・各ノード/エッジの空 ID。
  - `CONFLICT`: `planWorkspaceDeepCopy` で `newCaseId === sourceCaseId`、`newCaseId`（トリム後）が `existingCaseIds` に既に存在する場合（`field: 'newCaseId'`）、または同一 `sourceBlobKey` の重複（`field: 'blobs'`）。
  - `REFERENCED_BY_OTHER_CASE`: `global-to-case` の `move` で対象以外の事案から参照が残存（`details.blockingCaseIds` および `independent-copy` 誘導情報を付与）。
  - `INVARIANT_VIOLATION`: 再暗号化前後の原本ダイジェスト不一致（旧スコープ削除禁止・ロールバック指示）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーが「移設」か「独立コピー」、または「ワークスペースの完全コピー（容量増加注意書きを確認のうえ実行）」を明示選択し確認モーダルで承認したこと。
- 全事案の最新参照スナップショットまたは複製元事案の全原本/文書バイナリ一覧が解錠済金庫から収集済みであること。
- 新規 `newCaseId` は呼び出し元（`O-02` / 乱数ポート）が生成して注入すること（本部品は暗黙乱数・暗黙時刻を持たない）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 時系列・ノード・チャット・契約・取引・法的期限・限定共有は絶対に共通化・事案間移設対象としない（事案間混入防止）。
- `global-to-case` の `move` は他事案参照が 0 件の場合のみ許可し、1件でも残存する場合は必ず `REFERENCED_BY_OTHER_CASE` でブロックする（`sourceScope: 'global'`, `targetScope: 'case'`, `sourceCaseId: undefined`）。`case-to-global` は `sourceScope: 'case'`, `targetScope: 'global'`, `sourceCaseId: undefined` とする。
- `case-to-case` は `sourceCaseId`（トリム後非空）と `targetCaseId`（トリム後非空）が厳密に異なることを検証し、`sourceScope: 'case'`, `targetScope: 'case'`, トリム済 `sourceCaseId` を設定した 4 フェーズ計画を生成する（事案スコープ資産は事案独立であるため `case-to-case` の `move` は他事案参照エラーとしない。`move` / `independent-copy` 双方対応）。
- コミット前に `D-02` ダイジェスト一致を必須とし、不一致時は旧スコープ削除を厳禁とする。
- **ワークスペース完全複製（ディープコピー・`planWorkspaceDeepCopy`・`REQ-133`）の不変条件**:
  - 既定値は `includeTrash = false`（ゴミ箱内アイテムは既定で複製対象外）、`includeAiChatHistory = true`（AI 相談履歴は既定で複製対象）。
  - `includeTrash === false` の場合、`isTrashed === true` のバイナリは `blobSteps`・件数・`estimatedAddedBytes` から除外する。
  - **シャローコピー禁止（全バイナリ独立再暗号化）**: 対象となったすべてのバイナリに対し、複製先事案 ID に紐づく一意の新規 `targetBlobKey`（`blob:${newCaseId}:${assetKind}:${assetId}:${index}`、`targetBlobKey !== sourceBlobKey` を必ず満たす）を割り当て、複製元バイナリの参照共有を一切行わない。
  - **正規 AAD 契約の一貫付与（Rev.4・`REQ-137`）**:
    - `resolveBlobAadSpec(assetKind, assetId, blobKey)` および各 `WorkspaceDeepCopyBlobStep` の `sourceAad` / `targetAad` は、以下の正規契約に厳密一致させる：
      - `assetKind === 'evidence'`：`{ recordType: 'evidence-blob', recordId: assetId, keyVersion: 1 }`（複製元・複製先とも対象証跡 `E-` ID を `recordId` とし、旧 `'blob'` の誤用を根絶する）
      - `assetKind === 'document'`：`{ recordType: 'office-doc', recordId: blobKey, keyVersion: 1 }`（複製元は `sourceBlobKey`、複製先は `targetBlobKey` を `recordId` とし、Office チェックアウト/チェックイン契約と完全一致させる）
    - 既存データ（`officeFileSizeBytes` 未記録の旧 Office 文書等）を保護するため、`byteLength === 0` は有効な非負整数として許容し `sourceAad`/`targetAad` 付ステップへ含める（負数・非整数のみ `INVALID_INPUT` で拒否）。
  - **ゴミ箱除外時のグラフ完全整合（`filterGraphForWorkspaceDeepCopy`・Rev.4・`REQ-137`）**:
    - `trashedEntityIds` の非文字列要素・`node.id` / `edge.id` / `edge.fromNodeId` / `edge.toNodeId` の非文字列またはトリム後空文字列は `INVALID_INPUT` で拒否する。すべての比較はトリム済 ID で行い、返却 4 配列（`keptNodeIds` / `excludedNodeIds` / `keptEdgeIds` / `excludedEdgeIds`）は入力順を保持しつつ重複排除する。
    - `includeTrash === true` の場合は全ノードを保持し、存在しないノード ID を指す孤立エッジのみを `excludedEdgeIds` へ除外して不変整合を保つ。
    - `includeTrash === false` の場合は、`node.softDeleted === true` またはトリム済 `node.refId` がトリム済 `trashedEntityIds` に含まれるノードをすべて `excludedNodeIds` へ除外し、さらに `fromNodeId` または `toNodeId` のいずれかが保持ノード集合に含まれないすべてのエッジを `excludedEdgeIds` へ除外する（亡霊ノード・孤立エッジをゼロ保証）。
  - **限定共有パック強制リセット**: `resetSharePackages` は常に `true` とし、複製先ワークスペースへ外部共有 URL・共有鍵を引き継がない。
  - **保存容量増加警告文 (`storageGrowthWarning`)**: すべてのアップロード済みファイルが独立複製され、保存容量（端末およびバックアップ容量）がおおよそ同量増加する旨と対象ファイル数・推定増加容量（MB/KB）を平易な日本語（内部管理 ID 不含）で必ず非空生成する。
  - 4 フェーズ（`allocate-case-key` → `reencrypt-blobs-with-dual-hash-verify` → `commit-cloned-case` → `zeroize-temp-keys`）および補償指針（`keep-source-untouched-and-discard-cloned-case-and-blobs`）を決定論的に返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（`DualHashDigestEngine`）。
- **交換境界**: 共通マスタと事案間の共有モデル、または事案ディープコピーのフェーズ・AAD・グラフ剪定定義を変更する場合に本部品を更新する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1. 旧 `S-01 (ActorMigrationPlanner)` のように人物マスタのみを対象とし、法令・PII辞書・基礎書類・テンプレートの移設を個別に書き散らす案。
  2. 写真等のバイナリを複製元と参照共有する「シャローコピー」案（`REQ-133` 検討）。
  3. バイナリ種別ごとの AAD 文字列組み立てやゴミ箱連動グラフ剪定を `O-02` や `useWorkspaceSlice.ts` へ重複ハードコードする案（`REQ-137` 検討）。
- **棄却理由**:
  1. 共通(`GLK`)⇄事案(`CK`)および事案間(`CK_A ⇄ CK_B`)の参照ガードと2フェーズ再暗号化プロトコルは全5資産カテゴリ共通のドメイン不変条件であるため、`D-04` に統一した。
  2. シャローコピーは事案別暗号鍵（`CK`）分離境界を破り、片方のワークスペース削除・鍵破棄で他方の原本証跡が参照不能になる致命的リスク（および利用者の誤解リスク）があるため完全見送りとし、全バイナリ独立再暗号化＋容量増加警告明示のディープコピー方式を採用した。
  3. v1.7 監査で検出された `'blob'` 誤用 AAD 不一致バグとゴミ箱除外時の亡霊ノード残存バグの再発を構造的に防止するため、正規 AAD 契約（`resolveBlobAadSpec`・`WorkspaceDeepCopyBlobStep.sourceAad/targetAad`）とゴミ箱連動グラフ剪定（`filterGraphForWorkspaceDeepCopy`）を純粋計画部品 `D-04` へ昇格し単一正本化した。
- **改定履歴**:
  - Rev.2（v1.6）: `case-to-case` 追加および F-09 解消（Phase 9 検収済）。
  - Rev.3（v1.7・`REQ-133`）: `planWorkspaceDeepCopy` および `WorkspaceDeepCopyPlan` 一式を追加（Phase 9 検収済）。
  - Rev.4（v1.8・`REQ-137`）: `WorkspaceBlobAadSpec`・`resolveBlobAadSpec`・`WorkspaceDeepCopyBlobStep.sourceAad/targetAad`・`filterGraphForWorkspaceDeepCopy` を追加起草、既存 `CONFLICT` エラーコード記載を実装実態と同期。

## 6. ステータス（v1.8 Rev.4）
- **現在フェーズ**: v1.8 Rev.4 **Phase 9 検収済**（Phase 2 再監査 10/10 Pass・Phase 8 全自動検証通過・Phase 9 検収合格）。
