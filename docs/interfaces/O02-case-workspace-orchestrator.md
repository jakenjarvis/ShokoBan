# IF定義書: O-02 CaseWorkspaceOrchestrator (Rev.5)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-02`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/caseWorkspaceOrchestrator.contract.ts`
- **選択理由**: 事案ライフサイクル（作成・**完全複製ディープコピー**・切替・暗号学的完全消去）、一次資料蓄積（証跡 `E-`・文書 `DOC-`・チャット `MSG-`・黒塗りレシピ・Office プレビュー）、共通⇄事案別および事案A⇄事案B の 2 フェーズ原子的双方向移設、文書/AIプロンプトの共通雛形化、および RAM 横断検索・逆引きというコア・ワークスペース蓄積制御を明示調停するため。
- **責務の要約**: 事案の作成/完全複製（ディープコピー：新規 `CK_new` 発行・全原本/文書バイナリ復号→二重ハッシュ検証→独立再暗号化→即時 Zeroize・共有パック強制リセット・失敗時ロールバック）/切替/暗号学的完全消去、証跡・文書・チャット等の蓄積・版管理・黒塗りレシピ・ゴミ箱状態遷移・Office プレビュー、共通テンプレート（`TPL-`）⇄事案作成文書（`DOC-`）／事案AIプロンプトの双方向変換、共通⇄事案別および事案A⇄事案B 間の 2 フェーズ原子的双方向移設（非人物 PII 仮名辞書項目移設含む）、および実名/仮名分離 RAM 横断検索・逆引きを調停する。
- **非責務 (Non-Responsibilities)**:
  - 各ドメイン計算詳細（ハッシュ・移設計画・ディープコピー計画・ID/逆引き・検索・原本保全・黒塗り・版管理・チャット差分：`D-02`, `D-04`, `D-05`, `D-06`, `D-07`, `D-08`, `D-09`, `D-11`, `D-19` へ委譲）
  - 時系列・監査履歴・法定期限・事実関係図・組織図・金銭台帳・遅延損害金計算（`O-07` へ分離）
  - マルチクラウド同期・フルバックアップ実行（`O-03` の責務）
  - AI 分析・法令ガイド（`O-04`）および提出出力・限定共有（`O-06`）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type TrashableEntityKind =
  | 'evidence'
  | 'document'
  | 'event'
  | 'context'
  | 'actor'
  | 'agreement'
  | 'transaction'
  | 'claim'
  | 'deadline'
  | 'law';

export interface TrashItemSummary {
  readonly entityKind: TrashableEntityKind;
  readonly entityId: string;
  readonly title: string;
  readonly deletedAtIso: string | null;
  readonly backlinkCount: number;
}

export type O02MigrateMasterAssetInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly targetCaseId: string;
    }
  | {
      readonly direction: 'case-to-case';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly sourceCaseId: string;
      readonly targetCaseId: string;
    };

export interface DeepCopyCaseWorkspaceInput {
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly includeTrash?: boolean;
  readonly includeAiChatHistory?: boolean;
}

export interface DeepCopyCaseWorkspaceOutcome {
  readonly newCaseId: string;
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly copiedAtIso: string;
  readonly copiedBlobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly estimatedAddedBytes: number;
}

export interface CaseWorkspaceOrchestrator {
  createCase(input: { readonly title: string; readonly disputeType: DisputeTypeKey }): Promise<Result<{ readonly caseId: string }>>;
  deepCopyCaseWorkspace?(input: DeepCopyCaseWorkspaceInput): Promise<Result<DeepCopyCaseWorkspaceOutcome>>;
  switchActiveCase(caseId: string): Promise<Result<void>>;
  cryptographicallyEraseCase(caseId: string): Promise<Result<void>>; // Case Key 破棄による完全消去
  ingestOriginalEvidence(input: {
    readonly fileBytes: Uint8Array;
    readonly fileName: string;
    readonly mimeType: string;
    readonly title: string;
    readonly groupKey?: string;
  }): Promise<Result<{ readonly evidenceId: string; readonly isDuplicate: boolean; readonly isPasswordProtectedPdf: boolean }>>;
  transitionEvidenceTrashState(evidenceId: string, action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete'): Promise<Result<void>>;
  listTrashItems(): Result<readonly TrashItemSummary[]>;
  transitionEntityTrashState(input: {
    readonly entityKind: TrashableEntityKind;
    readonly entityId: string;
    readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
  }): Promise<Result<{ readonly entityKind: TrashableEntityKind; readonly entityId: string; readonly impactedBacklinkIds: readonly string[] }>>;
  updateRedactionRecipe(evidenceId: string, recipe: NonDestructiveRecipe): Promise<Result<void>>;
  previewOfficeDocument(evidenceIdOrDocumentId: string): Promise<Result<OfficePreviewResult>>;
  saveDocumentRevision(input: {
    readonly documentId: string;
    readonly payload: DocumentRevisionPayload;
    readonly summary: string;
  }): Promise<Result<{ readonly version: number }>>;
  promoteDocumentToEvidence(documentId: string): Promise<Result<{ readonly evidenceId: string }>>;
  createDocumentFromTemplate(input: {
    readonly templateId: string;
    readonly titleOverride?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<Result<{ readonly documentId: string }>>;
  convertDocumentToGlobalTemplate(input: {
    readonly documentId: string;
    readonly category: string;
    readonly titleOverride?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<Result<{ readonly templateId: string; readonly residualPiiWarnings: readonly ResidualPiiWarning[] }>>;
  convertAiPromptToGlobalTemplate?(input: {
    readonly title: string;
    readonly category: string;
    readonly promptBody: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<Result<{ readonly templateId: string; readonly residualPiiWarnings: readonly ResidualPiiWarning[] }>>;
  applyGlobalAiPromptTemplate?(input: {
    readonly templateId: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<Result<{ readonly title: string; readonly category: string; readonly body: string }>>;
  importChatTranscript(input: {
    readonly rawText: string;
    readonly platform: ChatPlatformKind;
    readonly tzOffsetMinutes: number;
  }): Promise<Result<ChatDiffReport>>;
  migrateMasterAsset(input: O02MigrateMasterAssetInput): Promise<Result<void>>;
  migratePseudonymRule(input: {
    readonly direction: 'global-to-case' | 'case-to-global';
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly targetCaseId: string;
  }): Promise<Result<PseudonymRuleMigrationOutcome>>;
  migratePseudonymRuleBetweenCases?(input: {
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly sourceCaseId: string;
    readonly targetCaseId: string;
  }): Promise<Result<CaseToCasePseudonymRuleMigrationOutcome>>;
  searchActiveCase(query: string, displayMode: NameDisplayMode): Result<readonly SearchHit[]>;
  getBacklinks(entityId: string): Result<readonly BacklinkEntry[]>;
  normalizeLegacyActorEdgesToAttributes?(
    caseId: string,
  ): Promise<Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>>;
}
```
- **入力 (Inputs)**: 事案作成/完全複製（ディープコピー）/切替/消去要求、原本ファイル・全主要エンティティゴミ箱遷移要求・黒塗りレシピ・文書リビジョン・文書/AIプロンプトテンプレート生成/雛形化要求・チャットログ・共通⇄事案および事案A⇄事案B 移設要求（非人物 PII 仮名ルール単位移設含む）、検索語と `NameDisplayMode`。
- **出力 (Outputs)**: 採番済 ID・完全複製結果（新 `caseId`・複製バイナリ数・欠損キー一覧・推定増加容量）・重複/PW 保護検知・ゴミ箱一覧および参照影響 ID 付き遷移結果・Office プレビュー結果・生成文書/雛形 ID（残存 PII 警告付）・適用済AIプロンプト本文・移設済仮名ルール結果・チャット差分・実名/仮名分離済検索ヒット・逆引き一覧。
- **想定内エラー (Result Errors)**:
  - `AUTHORIZATION_DENIED`: 金庫ロック中（`listTrashItems` / `transitionEntityTrashState` / `deepCopyCaseWorkspace` を含む全操作）または確認モーダル未承認（`erase-case` / `permanently-delete-evidence` / `permanently-delete-entity` / `migrate-master-asset` / `convert-doc-to-template` / `deep-copy-case`）での操作試行。
  - `REFERENCED_BY_OTHER_CASE`: 他事案参照中の共通→事案移設ブロック（独立コピー誘導）。
  - `INVARIANT_VIOLATION`: アクティブ事案未選択、`deepCopyCaseWorkspace` / `migratePseudonymRule` / 非 `evidence` エンティティの `transitionEntityTrashState` に必要なセッションポートフックまたは復号済鍵リング（`GLK` / `CK`）が欠落している場合、再暗号化前後の原本二重ハッシュ不一致、またはゴミ箱に入っていないアクティブ項目（`softDeleted === false`）へ直接 `'permanently-delete'` を試行した場合。
  - `INVALID_INPUT` / `NOT_FOUND` / `DUPLICATE_ENTITY` / `UNSUPPORTED_FORMAT` / 下位 `D-*`/`B-*` 由来の型安全 `DomainError`（未知の `entityKind`・トリム後空 `entityId`・未知の `action` は `INVALID_INPUT`）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 金庫が解錠済みであること（ロック中は全操作で `AUTHORIZATION_DENIED`）。アクティブ事案を対象とする操作（証跡取込・文書保存・ゴミ箱一覧・検索等）は対象事案が選択されていること（未選択は `INVARIANT_VIOLATION`）。なお `deepCopyCaseWorkspace(input)` は非アクティブ事案の複製も許可するためアクティブ事案未選択でも `input.sourceCaseId` により実行可能とし、該当事案不在時は `NOT_FOUND` を返す。
- 破壊的操作・スコープ越境操作・大容量複製操作（事案完全消去・ゴミ箱からの個別完全削除・共通⇄事案移設・事案文書→共通テンプレート雛形化・**ワークスペース完全コピー（容量増加注意確認済）**）が `O-05` 確認モーダルで承認済みであること。
- `convertDocumentToGlobalTemplate` で事案固有実名を仮名化するか否か（`sanitizeWithPseudonyms`）の外部判断を行い、`true` の場合は対象文書の**タイトルおよび本文の双方**へ `D-19.applyPseudonyms` を適用してから `D-09.buildTemplateFromDocument` へ渡すこと。
- 検索時に現在の `NameDisplayMode`（`real-name` / `pseudonym`）に応じた独立 RAM インデックスを選択すること。

### 3.2 内部不変条件（連携で保証する条件）
- すべての事案データ書込は必ず当該事案の独立 `CK` + `AadContext(scope: 'case', caseId)` で `B-01` 暗号化した後に `O-03` へ永続化委譲し、共通マスタ（`TPL-` / 共通 `PII` 辞書）書込は `GLK` + `AadContext(scope: 'global', caseId: 'global')` で暗号化する（`00-common-contracts.md` 準拠）。
- **ワークスペース完全複製（`deepCopyCaseWorkspace`・Rev.4・`REQ-133` / `REQ-137`）の不変条件**:
  - 先頭ガードでロック中（`AUTHORIZATION_DENIED`）・`isConfirmationApproved('deep-copy-case') === false`（`AUTHORIZATION_DENIED`）・空 `sourceCaseId` / `newTitle`（`INVALID_INPUT`）・必須フック（`getCaseDeepCopySource`, `allocateAndWrapCaseKey`, `commitDeepCopiedCase`）欠落（`INVARIANT_VIOLATION`）を検証する。
  - 複製元スナップショット構築時（`getCaseDeepCopySource`）は、原本証跡（`evidence`）の `hashes`/`sizeBytes` に加え、Office 文書（`document`）についても `officeFileHash`（`DualHashDigest`）および `officeFileSizeBytes ?? 0` を正確に供給する（空ダイジェスト `''` を渡してはならない）。
  - `csprng` から複製先 `newCaseId` を採番し、`D-04.planWorkspaceDeepCopy` で全バイナリ独立再暗号化計画（`resetSharePackages: true`, `includeTrash` 既定 `false`, `includeAiChatHistory` 既定 `true`）を生成する。
  - `O-05` 進捗報告の下で新規独立 `CK_new` を確保し（`allocateAndWrapCaseKey`）、計画されたすべてのバイナリについて：
    1. ローカル `B-02.getEncryptedBlob(sourceBlobKey)`（UTF-8 JSON エンコード済 `CascadeEnvelope` バイト列を復元。ローカル未キャッシュ時は `sessionPort.fetchRemoteEncryptedBlob(sourceBlobKey)` でクラウド補完取得）から暗号化エンベロープを取得（双方不在時は `missingBlobKeys` へ記録）。
    2. 複製元 `CK_old` による復号は、手動文字列組み立てを行わず必ず `D-04.planWorkspaceDeepCopy` が返却した `step.sourceAad`（原本証跡 `evidence` は `recordType: 'evidence-blob'`, `recordId: step.assetId`、Office 文書 `document` は `recordType: 'office-doc'`, `recordId: step.sourceBlobKey`、いずれも `keyVersion: 1`）をそのまま使用し、旧誤実装の `'blob'` を一切使用しない。復号後 `D-02` で `SHA-256` / `SHA-512` 二重ハッシュ一致を必須検証（不一致時は即時 `INVARIANT_VIOLATION` でロールバック）。
    3. 複製先 `CK_new` による独立再暗号化は、必ず `D-04.planWorkspaceDeepCopy` が返却した `step.targetAad`（`evidence` は `recordType: 'evidence-blob'`, `recordId: step.assetId`、`document` は `recordType: 'office-doc'`, `recordId: step.targetBlobKey`、いずれも `keyVersion: 1`）をそのまま使用して暗号化し、UTF-8 JSON バイト列として `B-02.putEncryptedBlob(targetBlobKey, bytes)` へ保存する（これにより複製直後の原本表示・Office チェックアウト・再検証 AAD と完全一致する）。
    4. 復号済平文バイト列を各ファイル処理直後に `fill(0)` で即時 Zeroize。
  - `includeTrash === false` のとき、事案ペイロード複製では全エンティティ配列のゴミ箱項目除外と併せて `D-04.filterGraphForWorkspaceDeepCopy` を適用し、除外されたエンティティに対応する `graphNodes` および接続 `graphEdges` を漏れなく除外する。
  - 複製先事案ペイロードを `CK_new` で暗号化し `commitDeepCopiedCase` で確定する（`copiedFromCaseId` / `copiedAtIso` を記録、`shares: []` 初期化）。ストア実装層では `commitDeepCopiedCase` 完了直後に `casesRef.current` / `headerRef.current` を同期的に最新状態へ反映し、直後の編集・同期・バックアップ・切替で古い参照による不整合を発生させない。
  - 途中失敗時は `D-04` の `rollbackPolicy` に従い、書き込んだ新規バイナリ（`B-02.deleteEncryptedBlob`）および確保済み `CK_new`（`rollbackAllocatedCaseKey`）を破棄し、複製元ワークスペースを 1 バイトも改変せず無傷に保つ。終了時 `finally` で一時平文鍵 `rawCaseKey` を必ず Zeroize する。
- **前提・背景（`context`）ゴミ箱対応および案A 既存人物エッジ一括属性正規化（Rev.5・`REQ-146`, `REQ-151`）**:
  - `TrashableEntityKind` に `'context'`（`CTX-NNN`）を追加し、ゴミ箱移動・復元・完全削除を他エンティティと同一契約で扱う。
  - `normalizeLegacyActorEdgesToAttributes(caseId)` は金庫解錠・事案実在を検証したうえで `D-17.projectAndNormalizeLegacyActorEdges` を呼び出し、人物ノード⇄非人物ノード間の接続エッジを各エンティティの `involvedActorIds` 属性へ重複排除統合し、人物⇄人物以外の冗長エッジを安全除去して CK 暗号化永続化する（人物ノード自体や人物間関係エッジは保持する）。
- `listTrashItems` / `transitionEntityTrashState` / `migrateMasterAsset` / `migratePseudonymRule` / `createDocumentFromTemplate` / `convertDocumentToGlobalTemplate` / `migratePseudonymRuleBetweenCases` / `convertAiPromptToGlobalTemplate` / `applyGlobalAiPromptTemplate` / `D-06` 検索インデックスの不変条件は Rev.2〜Rev.4 と完全同一を維持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`, `D-04`, `D-05`, `D-06`, `D-07`, `D-08`, `D-09`, `D-11`, `D-17`, `D-19`, `B-01`, `B-02`, `B-09`, `B-13`, `O-03`, `O-05`。
- **交換境界**: 将来的にチャット取込専用または文書管理専用サブオーケストレータへさらなる細分化が必要になった場合に分離・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜④ Rev.3〜Rev.4 記載のとおり。⑤ 既存ワークスペースに残存する大量の人物接続エッジをユーザーが 1 本ずつ手動削除する前提とする案。
- **棄却理由**: ⑤ v1.9（`REQ-146`）で案A（人物はエンティティ属性タグ優先）へ移行する際、過去事案の既存人物接続エッジを非破壊かつ 1 クリックで `involvedActorIds` 属性へ集約・整理できる調停口（`normalizeLegacyActorEdgesToAttributes`）を `O-02` Rev.5 へ追加した。

## 6. ステータス（v1.9 Rev.5）
- **現在フェーズ**: v1.9 Rev.5 Phase 1（IF設計起草完了・Phase 2 IF監査待ち）。
