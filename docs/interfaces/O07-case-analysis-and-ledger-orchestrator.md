# IF定義書: O-07 CaseAnalysisAndLedgerOrchestrator (Rev.6)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-07`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/caseAnalysisAndLedgerOrchestrator.contract.ts`
- **選択理由**: 事案内の構造化分析（時系列・前提背景 `CTX-`・監査履歴・法定期限・事実と証跡グラフ＆エッジ編集・時系列関連エッジ双方向同期・組織図/関係図）と金銭台帳（契約予定展開・M:N 突合・遅延損害金/印紙代試算）という「検証・可視化・計算ワークフロー」を、一次資料蓄積（`O-02`）から分離して明示調停するため。
- **責務の要約**: 出来事の監査履歴付更新・日付不明挿入・**全 9 種エンティティの統一日時表現更新（`updateEntityTemporalExpression`）および時系列関連エッジ 2 種（`timeline-next`/`causes`）との単一トランザクション双方向同期**・**前提・背景・状態（`CTX-NNN`）の登録/更新（`upsertContext`）**・全 6 種統合年表および推定レンジ投影生成、**法的期限登録（採番済 `LegalDeadlineRecord` 返却：`registerLegalDeadline`）**＆緊急度評価、主張・争点（`CLM-`）登録＆認否一覧評価、事実と証跡ネットワークグラフ監査＆**既存エッジ属性編集・方向反転（`updateFactGraphEdge`、`ACT-↔ACT-` 端点/期間/根拠含む）**＆**ノード AI 検証フラグ確認状態永続化（`toggleNodeAiFlagResolved`）**、チャット発言の非破壊整理メタデータ更新（`updateMessageMetadata`）、組織図/相関図および人物別横断ドシエ集約（`CTX-` 含む全 11 種 `EntityKind`）、および契約金銭予定展開・実績 M:N 突合・遅延損害金/申立手数料試算を調停する。
- **非責務 (Non-Responsibilities)**:
  - 各ドメイン純粋計算の詳細実装（`D-05`, `D-12`, `D-13`, `D-14`, `D-15`, `D-16`, `D-17`, `D-18` へ委譲）
  - 事案作成/消去・証跡/文書/チャット取込・移設・RAM 検索（`O-02` の責務）
  - PDF/Excel 提出出力（`O-06` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface CaseAnalysisAndLedgerOrchestrator {
  upsertEventWithAudit(input: {
    readonly caseId: string;
    readonly eventId?: string;
    readonly occurredAt: string | null;
    readonly precision: DatePrecision;
    readonly temporalExpression?: TemporalExpression;
    readonly title: string;
    readonly description: string;
    readonly editReason: string;
  }): Promise<Result<{ readonly eventId: string; readonly auditEntry: ImmutableAuditEntry }>>;
  insertUnknownDateEvent(input: {
    readonly caseId: string;
    readonly prevEventId: string | null;
    readonly nextEventId: string | null;
    readonly title: string;
    readonly description: string;
  }): Promise<Result<{ readonly eventId: string; readonly estimatedRange: EstimatedDateRange }>>;
  buildUnifiedTimeline(caseId: string): Result<readonly TimelineProjectionItem[]>;
  buildUnifiedTimelineWithRanges(caseId: string): Result<readonly ProjectedTimelineEntry[]>;
  evaluateCaseDeadlines(caseId: string, todayYmd: string): Result<readonly EvaluatedDeadline[]>;
  upsertClaim(input: {
    readonly caseId: string;
    readonly claimId?: string;
    readonly side: ClaimSide;
    readonly title: string;
    readonly statement: string;
    readonly admissionStatus: ClaimAdmissionStatus;
    readonly referenceDateYmd: string | null;
    readonly temporalExpression?: TemporalExpression;
    readonly linkedRefs: readonly string[];
    readonly rebuttalNote?: string;
  }): Promise<Result<{ readonly claim: ClaimRecord; readonly summary: ClaimPleadingSummary }>>;
  evaluateClaimsAndAdmissions(caseId: string): Result<{
    readonly claims: readonly ClaimRecord[];
    readonly summary: ClaimPleadingSummary;
  }>;
  upsertContext?(input: {
    readonly caseId: string;
    readonly contextId?: string;
    readonly title: string;
    readonly description: string;
    readonly category: ContextCategory;
    readonly periodNote?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly actorIds?: readonly string[];
    readonly evidenceIds?: readonly string[];
  }): Promise<Result<{ readonly context: StoredCaseContextRecord }>>;
  updateFactGraphEdge?(input: {
    readonly caseId: string;
    readonly edgeId: string;
    readonly patch: FactGraphEdgePatch;
  }): Promise<Result<{ readonly edges: readonly FactGraphEdge[] }>>;
  toggleNodeAiFlagResolved?(input: {
    readonly caseId: string;
    readonly nodeId: string;
    readonly flagId: string;
  }): Promise<Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>>;
  registerLegalDeadline?(input: {
    readonly caseId: string;
    readonly title: string;
    readonly dueDateYmd: string;
    readonly category: LegalDeadlineRecord['category'];
    readonly temporalExpression?: TemporalExpression;
    readonly description?: string;
    readonly lawRef?: string;
    readonly originEventId?: string;
    readonly involvedActorIds?: readonly string[];
  }): Promise<Result<{ readonly deadline: LegalDeadlineRecord }>>;
  updateMessageMetadata?(input: {
    readonly caseId: string;
    readonly messageId: string;
    readonly title?: string;
    readonly memo?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }): Promise<Result<{ readonly messageId: string }>>;
  updateEntityTemporalExpression?(input: {
    readonly caseId: string;
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }): Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
      readonly edges: readonly FactGraphEdge[];
    }>
  >;
  buildFactEvidenceGraph(caseId: string): Result<{
    readonly nodes: readonly FactGraphNode[];
    readonly edges: readonly FactGraphEdge[];
    readonly audit: FactGraphAudit;
  }>;
  buildOrgOrRelationChart(caseId: string): Result<{
    readonly actors: readonly ActorNodeRecord[];
    readonly relations: readonly ActorRelationRecord[];
    readonly audit: OrgAndRelationAudit;
  }>;
  buildActorDossier(
    caseId: string,
    actorId: string,
  ): Result<{
    readonly actor: ActorNodeRecord;
    readonly relatedRelations: readonly ActorRelationRecord[];
    readonly linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>>;
    readonly linkedCounts: Readonly<Record<EntityKind, number>>;
  }>;
  registerAgreementAndExpandSchedule(caseId: string, spec: PaymentAgreementSpec): Promise<Result<{ readonly scheduledCount: number }>>;
  recordActualTransactionAndReconcile(
    caseId: string,
    tx: ActualTransaction,
    allocations: readonly MnAllocation[],
  ): Promise<Result<{ readonly reconciledRows: readonly ReconciledScheduleRow[] }>>;
  importPassbookStatementAndRecordTransactions(
    input: PassbookStatementImportInput,
  ): Promise<Result<PassbookStatementImportResult>>;
  simulateDelayDamagesAndFees(input: {
    readonly caseId: string;
    readonly delayInput: DelayDamagesInput;
    readonly claimAmountYen: number;
  }): Result<{
    readonly delayDamages: DelayDamagesResult;
    readonly smallClaimsEvaluation: SmallClaimsCapEvaluation;
    readonly stampFeeYen: number;
  }>;
}

export type PassbookDiscrepancyPolicy = 'reject' | 'allow-with-user-confirmation';

export interface PassbookStatementImportInput {
  readonly caseId: string;
  readonly rawStatementText: string;
  readonly openingBalanceYen: number;
  readonly direction: PassbookImportDirection;
  readonly sourceEvidenceId?: string;
  readonly agreementId?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly depositKind?: ActualTransaction['kind'];
  readonly withdrawalKind?: ActualTransaction['kind'];
  readonly discrepancyPolicy?: PassbookDiscrepancyPolicy; // 既定 'reject'（残高不連続時は INVARIANT_VIOLATION + details.discrepancyRowIndexes で拒否）
}

export interface PassbookStatementImportResult {
  readonly parsedRows: readonly PassbookStatementRow[];
  readonly audit: {
    readonly balanced: boolean;
    readonly discrepancyRowIndexes: readonly number[];
  };
  readonly recordedTransactions: readonly ActualTransaction[];
}
```
- **入力 (Inputs)**: 対象事案 ID、出来事編集内容＋変更理由、日付不明出来事の前後アンカー ID、基準日、法的期限登録入力（`title`/`dueDateYmd`/`category` 等）、主張・争点登録/更新入力、前提背景登録/更新入力、グラフエッジ更新パッチ（`ACT-` 端点・期間・根拠含む）、ノード AI フラグ切替入力（`nodeId`/`flagId`）、チャット非破壊メタデータ更新入力、対象人物/組織 ID（`ACT-`）、契約条件・実績取引＆M:N 配賦、銀行 CSV / PDF 抽出済明細テキスト＋期首残高＋一括登録条件（`PassbookStatementImportInput`）、遅延損害金・請求額シミュレーション入力。
- **出力 (Outputs)**: 監査履歴付出来事 ID、推定期間、全6種統合年表投影（および推定レンジ付投影）、採番済法的期限レコード（`DDL-YYYYMMDD-NNN`）＆期限緊急度評価一覧、検証済主張レコード＋認否・未立証サマリ、検証済前提背景レコード、更新済グラフエッジ一覧・永続化済 AI フラグ解決状態、事実証跡グラフ＋根拠不足監査（有効 `ACT-↔ACT-` 非誤検知）、組織図/相関図＋循環監査、人物別横断ドシエ集約結果、突合済金銭行、銀行明細解析・残高検算・一括登録済 `TX-` 一覧（`PassbookStatementImportResult`）、遅延損害金・少額訴訟上限・印紙代試算。
- **想定内エラー (Result Errors)**:
  - `AUTHORIZATION_DENIED`: 金庫ロック中での操作試行。
  - `INVALID_INPUT` / `INVARIANT_VIOLATION`（残高不連続拒否時は `details: { discrepancyRowIndexes, parsedRowCount }` 必須添付） / `NOT_FOUND` / `DUPLICATE_ENTITY` / 下位 `D-*` 由来の型安全 `DomainError`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 金庫が解錠済みかつ対象事案が存在すること（先頭ガード句で早期リターン）。
- 永続化を伴う更新（出来事更新・主張更新・契約登録・実績取引登録・銀行明細一括登録）は対象事案の暗号鍵 `CK` で暗号化後に `O-03` へ保存委譲すること。
- 銀行明細一括登録で残高不連続（`audit.balanced === false`）を許容するか否かは明示ポリシー `discrepancyPolicy`（既定 `'reject'`）で判定する。`'reject'` 時は `error.code === 'INVARIANT_VIOLATION'` かつ `error.details = { discrepancyRowIndexes: audit.discrepancyRowIndexes, parsedRowCount: parsedRows.length }` を返却して停止し、利用者が不連続行を確認のうえ `'allow-with-user-confirmation'` を明示指定した場合のみ後続登録へ進む。

### 3.2 内部不変条件（連携で保証する条件）
- 出来事の編集時は必ず `D-15` 経由で `ImmutableAuditEntry` を追記生成し、過去の監査履歴を上書き・削除しない。
- `insertUnknownDateEvent` は前後アンカー ID（`anchorPrevEventId` / `anchorNextEventId`）を出来事レコードへ必ず保存する。`prevEvent` と `nextEvent` の `lexoRank` が厳密単調（`prevRank < nextRank`）であれば `D-14.generateMidpointLexoRank(prevRank, nextRank)` を用い、過去日付の後発登録等により `prevRank >= nextRank` となっている場合は同一アンカー対 `(prevEventId, nextEventId)` に属する既存 `unknown` 出来事の末尾 `lexoRank`（存在しなければ `null`）から `D-14.generateMidpointLexoRank(lastSlotRank, null)` で決定論的ランクを採番する。
- `buildUnifiedTimeline` / `buildUnifiedTimelineWithRanges` は以下 6 種すべてを `D-14` へ投影する：
  - `EVT`（`precision`・`occurredAt`・`anchorPrevEventId`・`anchorNextEventId` 保持）
  - `MSG`（`precision: 'second'`・秒精度 ISO 保持、分精度丸め禁止）
  - `AGR`（`precision: 'day'`・`startDateYmd`）
  - `TX`（`scheduledTransactions` の `dueDateYmd` と `actualTransactions` の `actualDateYmd` の双方を `precision: 'day'` で投影）
  - `DDL`（`precision: 'day'`・`dueDateYmd`）
  - `REL`（`entityKind: 'relation'`, `precision: 'day'`：①`validFromYmd`・`validToYmd` 両方あり→`validFromYmd` で投影しタイトルへ `(${validFromYmd}〜${validToYmd})` 付記、②`validFromYmd` のみ→`validFromYmd` で投影し `(${validFromYmd}〜)` 付記、③`validToYmd` のみ→`validToYmd` で投影し `(〜${validToYmd})` 付記、④両方なし→期間不明のため年表投影から除外）。
  - 自身の `recordedAtIso` を持たない `AGR`/`TX`/`DDL`/`REL` は暗黙時刻を使わず `${occurredYmd}T00:00:00.000Z` を決定論的に設定する。
- `upsertClaim` は新規時に `D-05.allocateNextId('claim', ...)` で `CLM-NNN` を採番し、更新時に指定 `claimId` が未存在または `softDeleted === true` であれば `NOT_FOUND` を返す。`D-17.validateClaimRecord` 通過後、`graphNodes` 内に既存 `id === claim.claimId` ノードがあれば既存 `verificationFlags` を保持したまま `label` のみ更新し、なければ新規 `FactGraphNode`（`entityKind: 'claim'`, `verificationFlags: []`）を追加して `claims` と `graphNodes` を CK 暗号化永続化する。
- `buildActorDossier` は `events`（`actorIds`/`linkedIds`）・`contexts`（`actorIds`）・`messages`（`actorId`/`involvedActorIds`）・`claims`（`linkedRefs`）および `snapshot.actorLinkedEntities`（`E`/`DOC`/`AGR`/`TX`/`CLM`/`DDL`/`LAW`/`ACT` の統一人物紐づけ）から全 11 種 `EntityKind` の重複除去済 ID 一覧を構築し、`D-18.aggregateActorDossier` へ委譲する。
- `importPassbookStatementAndRecordTransactions` は Narrow Input 方針に従い、スナップショットが保持する `agreementId`（`snapshot.agreements`）および `payerActorId`/`payeeActorId`（`snapshot.actors`）の実在検証を行い（未存在は `NOT_FOUND`）、`sourceEvidenceId` の形式検証（`^E-\d{3,}$`）は `D-12` へ委譲する。続いて `D-12.parsePassbookStatement` → `D-12.auditPassbookBalances` → `discrepancyPolicy` 判定 → `D-12.buildTransactionsFromPassbookRows` → `D-05.allocateNextId('transaction', existingAndBatchTxIds, actualDateYmd.replace(/-/g, ''))` の順で重複ゼロの `TX-YYYYMMDD-NNNN` を採番する。永続化（CK 暗号化）成功後にスナップショットの `actualTransactions` および（支払/受取者指定時は）`actorLinkedEntities` を原子的に更新する。
- 事実関係グラフ（`D-17`）および組織図/関係図（`D-18`）の参照整合性は `D-05` 統合 ID ルールに準拠し、裏付けのない主張ノードや循環参照を必ず監査レポートとして返却する。
- **前提・背景（`CTX-NNN`）登録/更新・エッジ属性編集・フラグ解決永続化・期限採番返却・メッセージ非破壊メタ更新（Rev.4〜Rev.5・`REQ-145`, `REQ-148`, `REQ-151`, `REQ-167`）**:
  - `upsertContext`: 新規時は `D-05.allocateNextId('context', ...)` で `CTX-NNN` を採番し、`title` 非空・`category` 規定 6 値を検証して `snapshot.contexts` と `graphNodes`（`entityKind: 'context'`）を原子的に更新し CK 暗号化永続化する。
  - `updateFactGraphEdge`: `D-17.updateEdge` へ有効な `knownActorIds`（`snapshot.actors` 由来）とともに委譲してエッジ種別・ラベル・`direction`・`anchorMode`・`flipDirection`・`fromId`/`toId`・`periodLabel`・`basisRefs` を検証更新（完全重複エッジは `DUPLICATE_ENTITY`、自己ループは `INVALID_INPUT`）し、更新後 `graphEdges` を CK 暗号化永続化する。あわせて `buildFactEvidenceGraph` も `D-17.auditFactGraph` へ `knownActorIds` を供給し、マップ未配置の有効な `ACT-↔ACT-` 人物関係線を `danglingEdgeIds` と誤検知しない。
  - `toggleNodeAiFlagResolved`: 対象ノード内の該当 `flagId`（既存データで `flag.id` 未定義時はインデックスフォールバック ID も整合解決）の `resolved` を反転し、CK 暗号化永続化する（UI ローカル一時状態へ留めない）。存在しない `nodeId`/`flagId` は `NOT_FOUND` を返す。
  - `registerLegalDeadline`（ストア `addLegalDeadline` 同期）: 金庫ロック中は `AUTHORIZATION_DENIED`・事案不在は `NOT_FOUND`・`title` 空白または実在暦日でない `dueDateYmd` は `INVALID_INPUT` を返し、正常時は `D-05.allocateNextId('deadline', ..., dueDateYmd)` で採番した実 ID（`DDL-YYYYMMDD-NNN`）付きレコードを CK 暗号化永続化したうえで `Result` として返却し、クイック登録フォームが同一 `refId` でマップノード配置・自動接続を確実に実行できるようにする。
  - `updateMessageMetadata`: チャットメッセージ（`MSG-`）の原本証跡性フィールド（`occurredAtIso` / `secondSeq` / `senderRaw` / `body` / `fingerprint`）は 1 バイトも改変せず不変保持し、整理用メタデータ（`title` / `memo` / `temporalExpression` / `involvedActorIds` / `linkedRefs`）のみを非破壊更新して CK 暗号化永続化する。
- **統一日時表現更新 ＆ 時系列関連エッジ双方向同期の不変条件（Rev.6・`REQ-170`, `REQ-171`, `REQ-173`）**:
  - `nodeId ⇄ refId` 決定論マッピング：`FactGraphNode` の `id` と実レコード `refId`（`FactGraphNode.id` が実 ID と同一の場合も仮想/別 ID の場合も統一）の双方向マップを `snapshot.graphNodes` から構築し、`D-14.planTemporalToEdgeSync` / `D-14.planEdgeToTemporalSync` へは正規化 `refId` ベースの `placedRefIds` / `TemporalSyncEdgeSnapshot` を供給する。返却された `edgesToCreate` は配置済ノード ID へ逆写像して `FactGraphEdge` を生成する。
  - `updateEntityTemporalExpression`:
    1. 金庫ロック中は `AUTHORIZATION_DENIED`、事案または対象 `entityRefId` 不在（`events`/`contexts`/`claims`/`deadlines`/`agreements`/`scheduledTransactions`/`actualTransactions`/`messages`/`graphNodes`/`temporalExpressionsByRefId` のいずれにも存在しない）は `NOT_FOUND`、自己参照・不正暦日・`between` の日付境界逆転等は `D-14.validateTemporalExpression` 経由で `INVALID_INPUT` を返却し状態を変更しない。
    2. 対象レコードの `temporalExpression` を更新し（`EVT-` の場合は `D-15` 監査履歴を追記し、後方互換のため `anchorPrevEventId` / `anchorNextEventId` も整合更新。`E-`・`DOC-`・`MSG-` は原本フィールドを 1 バイトも変更せず非破壊整理メタおよび `temporalExpressionsByRefId[entityRefId]` として保存）、`D-14.planTemporalToEdgeSync` へ現在の配置済 `placedRefIds` と `graphEdges` を渡して差分計画を算出する。
    3. **案 A 保護（未配置ノード自動配置禁止）**: 両端が `graphNodes` に既に配置済の場合のみ `timeline-next` エッジを作成・除去し、未配置ノードを勝手に `graphNodes` へ追加しない。
    4. **非時系列 10 種エッジ・`causes` 絶対保護**: `supports` / `contradicts` / `money-flow` / `legal-basis` / `hierarchy` / `communication` / `affiliated` / `involves` / `relation` / `unset` の 10 種エッジには一切触れず、`causes` エッジも自動削除しない。
    5. レコード更新と `graphEdges` 差分適用を単一トランザクションで原子的に CK 暗号化永続化する（イベント発火連鎖による無限ループゼロ）。
  - `updateFactGraphEdge`（およびストア層でのエッジ追加・削除）における **エッジ → 日時表現同期**:
    1. 変更前後のエッジ種別が `TEMPORAL_SYNC_EDGE_KINDS`（`'timeline-next' | 'causes'`）に関わる場合のみ `D-14.planEdgeToTemporalSync` を呼び出す。非時系列 10 種エッジのみの作成・変更・削除では、対象エンティティの `temporalExpression`・`occurredAt` を一切変更しない。
    2. 対象エンティティに確定暦日（`day` / `minute` / `second` / `month` / `year`）が設定済の場合は、`planEdgeToTemporalSync` の不変条件に従い確定暦日を絶対に上書き・消去しない。
    3. エッジ更新と導出された `temporalExpression` パッチ適用を単一トランザクションで原子的に CK 暗号化永続化する。
- 金銭計算・遅延損害金・印紙代試算は `D-12`・`D-13` の整数円・決定論的演算に委譲し、浮動小数誤差を混入させない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-05`, `D-12`, `D-13`, `D-14`, `D-15`, `D-16`, `D-17`, `D-18`, `B-01`, `O-03`, `O-05`。
- **交換境界**: 将来的に金銭台帳と時系列/グラフ分析を別画面チームまたは別プラグインへ分離する場合、および GUI レイヤーを全面刷新する場合にも、本オーケストレータと下位純粋部品群の契約は無変更で独立維持できる境界を保つ。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜③ Rev.3 記載のとおり。④ `CTX-NNN` 作成やエッジ方向/アンカー更新を UI ストアから直接配列書き換えで行い、`O-07` / `D-17` の検証・CK 暗号化契約を迂回する案。⑤ UI の `useEffect` で `temporalExpression` 変更を監視してエッジ追加アクションを再発火させる双方向イベント駆動同期案、および `timeline-next` 同期時に未配置ノードを自動で関係マップへ配置する案。
- **棄却理由**: ④ 事実関係グラフの一貫性・重複エッジ禁止・`CTX-NNN` 採番とノード同期は `O-07` の構造化分析調停責務であり、v1.9 Rev.4（`REQ-148`, `REQ-151`）で `upsertContext` / `updateFactGraphEdge` を正式契約化した。⑤ `useEffect` 監視は無限ループ・二重 E2EE 保存・競合バグの温床となり、また未配置ノードの自動配置は統一未配置ジャンプ方針（案 A）に反するため、v2.3 Rev.6（`REQ-170`, `REQ-171`）では `D-14` の純粋差分計画関数と `O-07` の単一トランザクション調停へ集約した。

- **v1.9 Phase 3 リファクタリング記録（F-04 解消）**: `.contract.ts` の `updateMessageMetadata` 戻り値型を `Promise<Result<{ readonly messageId: string }>>` へ統一し、本 IF 定義書と完全一致させた。
- **v2.2 Rev.5 Phase 1 改定（REQ-167 #3, #4, #9）**: `registerLegalDeadline`（採番済 `DDL-` 返却）、`toggleNodeAiFlagResolved`（ノード AI 検証フラグの解決状態永続化）、および `updateFactGraphEdge` / `buildFactEvidenceGraph` の `ACT-↔ACT-` 関係線整合契約を追加した。
- **v2.2 Rev.5 Phase 3 リファクタリング記録（F-02 解消）**: §1 責務要約・§2.1 入出力要約および `registerLegalDeadline` のエラー境界（`AUTHORIZATION_DENIED` / `NOT_FOUND` / `INVALID_INPUT`）を Rev.5 契約へ完全同期した。
- **v2.3 Rev.6 Phase 1 改定（REQ-170, REQ-171, REQ-173）**: 全 9 種エンティティの `temporalExpression` 任意プロパティ、`updateEntityTemporalExpression`、および `D-14` 純粋差分計画を用いた単一トランザクション双方向同期契約を追加した。
- **v2.3 Rev.6 Phase 3 リファクタリング記録（F-03 解消）**: `CaseAnalysisStateSnapshot` へ任意 `temporalExpressionsByRefId` を追加し、`graphNodes` との `nodeId ⇄ refId` 決定論マッピングおよび `E-`/`DOC-` 非破壊メタ保持手順を厳密化した。

## 6. ステータス（v2.3 Rev.6）
- **現在フェーズ**: v2.3 Rev.6 Phase 10 検収済（Phase 11 原本仕様書統合完了）。
