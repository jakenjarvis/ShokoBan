# IF定義書: D-17 FactEvidenceGraphEngine (Rev.4)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-17`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-graph`
- **目標契約ファイル**: `src/domain/graph/factEvidenceGraphEngine.contract.ts`
- **選択理由**: 全11種エンティティ統合ノードグラフの整合性・複数本関係線の方向/アンカー/期間/根拠編集契約・案A人物タグ射影（有効 `ACT-↔ACT-` 関係線の非誤検知保全含む）・孤立主張ノード検知を、描画ライブラリや組織図階層管理から独立させて検証するため。
- **責務の要約**: 全11種エンティティ（`CTX-` 含む）統合ノードグラフの構造整合、主張・争点（`CLM-`）実体および認否検証、全12種エッジ（`direction` / `anchorMode` / `periodLabel` / `basisRefs`・複数平行線・逆方向線許可・完全重複のみ拒否・端点/属性編集および方向反転）、案A（人物ノード接続エッジの非破壊タグ射影＋`involvedActorIds` 正規化・マップ未配置の有効 `ACT-↔ACT-` 人物関係線監査整合）、孤立主張ノード検知、および AI 検証フラグの紐づけを検証・算出する。
- **非責務 (Non-Responsibilities)**:
  - SVG / Canvas 描画・物理フォースレイアウト計算（UI 層の責務）
  - 階層型組織図の循環親子検知・人物相関図 Mermaid 出力（`D-18` の責務）
  - 主張書面の立場別文章整形・出力（`D-23` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type FactGraphEdgeKind =
  | 'unset'
  | 'supports'
  | 'contradicts'
  | 'money-flow'
  | 'legal-basis'
  | 'hierarchy'
  | 'causes'
  | 'timeline-next'
  | 'communication'
  | 'affiliated'
  | 'involves'
  | 'relation';

export type ClaimSide = 'self-claim' | 'opponent-allegation' | 'neutral';

export type ClaimAdmissionStatus = 'admitted' | 'denied' | 'unknown' | 'pending';

export interface ClaimRecord {
  readonly claimId: string; // CLM-001 (統一ID形式 /^CLM-\d{3,}$/ 厳守)
  readonly side: ClaimSide;
  readonly title: string;
  readonly statement: string;
  readonly admissionStatus: ClaimAdmissionStatus;
  readonly referenceDateYmd: string | null; // 基準日 (YYYY-MM-DD | null)
  readonly linkedRefs: readonly string[]; // 根拠・反証ID (E- / MSG- / TX- / AGR- / EVT- / LAW- 等)
  readonly involvedActorIds?: readonly string[];
  readonly rebuttalNote?: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
}

export interface ClaimPleadingSummary {
  readonly totalActiveCount: number;
  readonly selfClaimCount: number;
  readonly opponentAllegationCount: number;
  readonly neutralClaimCount: number;
  readonly admittedCount: number;
  readonly deniedCount: number;
  readonly unknownCount: number;
  readonly pendingCount: number;
  readonly unbackedClaimIds: readonly string[]; // 客観証跡・法令が linkedRefs かつグラフ接続ともに未設定の CLM
  readonly disputedClaimIds: readonly string[]; // admissionStatus === 'denied' | 'unknown' の争点 CLM
}

export interface FactGraphVerificationFlag {
  readonly flagId: string;
  readonly severity: 'info' | 'warning' | 'risk';
  readonly note: string;
}

export interface FactGraphNode {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly label: string;
  readonly verificationFlags: readonly FactGraphVerificationFlag[];
}

export interface FactGraphEdge {
  readonly edgeId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: FactGraphEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
  readonly periodLabel?: string;
  readonly basisRefs?: readonly string[];
}

export interface FactGraphEdgePatch {
  readonly fromId?: string;
  readonly toId?: string;
  readonly kind?: FactGraphEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
  readonly periodLabel?: string | null;
  readonly basisRefs?: readonly string[];
  readonly flipDirection?: boolean;
}

export interface FactGraphAuditOptions {
  readonly knownActorIds?: readonly string[];
}

export interface LegacyActorEdgeProjectionResult {
  readonly projectedActorIdsByNodeId: Readonly<Record<string, readonly string[]>>;
  readonly legacyActorEdgeIds: readonly string[];
  readonly remainingEdgesAfterNormalization: readonly FactGraphEdge[];
}

export interface FactGraphAudit {
  readonly orphanClaimIds: readonly string[]; // 客観証跡(E/MSG/TX/AGR)または法令(LAW)が未接続の CLM
  readonly contradictionEdgeIds: readonly string[];
  readonly danglingEdgeIds: readonly string[];
}

export interface FactEvidenceGraphEngine {
  validateAndAddEdge(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    candidate: FactGraphEdge,
    options?: FactGraphAuditOptions,
  ): Result<readonly FactGraphEdge[]>;
  updateEdge(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    edgeId: string,
    patch: FactGraphEdgePatch,
    options?: FactGraphAuditOptions,
  ): Result<readonly FactGraphEdge[]>;
  auditFactGraph(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    options?: FactGraphAuditOptions,
  ): Result<FactGraphAudit>;
  attachVerificationFlag(
    nodes: readonly FactGraphNode[],
    targetNodeId: string,
    flag: FactGraphVerificationFlag,
  ): Result<readonly FactGraphNode[]>;
  validateClaimRecord(claim: ClaimRecord): Result<ClaimRecord>;
  summarizeClaimsAndAdmissions(
    claims: readonly ClaimRecord[],
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
  ): Result<ClaimPleadingSummary>;
  projectAndNormalizeLegacyActorEdges(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
  ): Result<LegacyActorEdgeProjectionResult>;
}
```
- **入力 (Inputs)**: ノード配列、エッジ配列、追加候補エッジ（`kind` 全 12 種、`direction` 3 種、`anchorMode` 3 種）、エッジ編集パッチ、AI 検証フラグ、主張・争点レコード（`ClaimRecord`）および主張配列。
- **出力 (Outputs)**: 検証済エッジ配列、孤立主張/矛盾/ダングリング監査結果、フラグ付与済ノード配列、検証・正規化済 `ClaimRecord`、認否・未立証サマリ（`ClaimPleadingSummary`）、案A人物タグ射影・正規化結果（`LegacyActorEdgeProjectionResult`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 自己ループ（`fromId === toId`）、未定義の `kind` / `direction` / `anchorMode`、空フラグ文言、`/^CLM-\d{3,}$/` に違反する `claimId`（`CLAIM-1` 等）、空の `title` / `statement`、不正な `side` / `admissionStatus`、暦上不正な `referenceDateYmd`（`2026-02-30`・空文字等）、不正な ISO 日時、`Date.parse(updatedAtIso) < Date.parse(createdAtIso)`、`linkedRefs` 内の空白のみ要素。
  - `NOT_FOUND`: 存在しない `fromId` / `toId` / `targetNodeId` / `edgeId`。
  - `DUPLICATE_ENTITY`: `(fromId, toId, kind, normalizedLabel)` の 4 要素完全一致エッジ（異なるラベル・種別・逆方向の複数平行線は許可）、または有効主張内の重複 `claimId`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名モード時は表示ラベル・主張テキストに仮名適用済テキストが渡されること（表示時）。
- 収集時は立場ニュートラル（`self-claim` / `opponent-allegation` / `neutral` のみ区別し、原告/被告の訴訟立場呼称は提出出力層 `D-23` が切替える）。
- ユーザーがどのノード間を結線するか、どの認否ステータスを選択するか。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 主張（`entityKind === 'claim'`）に対し、直接または事実（`event`）経由で客観裏付け（`evidence`/`message`/`transaction`/`agreement`/`law`）が 0 件の場合、必ず `orphanClaimIds` へ抽出する。
- `validateAndAddEdge` は `FactGraphEdgeKind` 12 種（`'unset'`・`'supports'`・`'contradicts'`・`'money-flow'`・`'legal-basis'`・`'hierarchy'`・`'causes'`・`'timeline-next'`・`'communication'`・`'affiliated'`・`'involves'`・`'relation'`）のみ受理し、未知の `kind` は `INVALID_INPUT` で拒否する。自己ループ（`fromId === toId`）は常に `INVALID_INPUT` で拒否し、`options?.knownActorIds` 指定時は有効 `ACT-` 端点も既知端点として受理する（`basisRefs` に空白のみ要素が含まれる場合は `INVALID_INPUT`）。完全重複 `(fromId, toId, kind, normalizedLabel)` 一致のみ `DUPLICATE_ENTITY` とする（異なるラベル・種別・逆方向の平行線は許可）。なお未分類 `'unset'` や `'contradicts'` のみのエッジは客観裏付け接続として認定しない。
- すべてのエッジの端点は既知ノード ID に存在しなければならない。ただし案 A（`REQ-146` / `REQ-167`）環境下で `options?.knownActorIds` が供給された場合、両端が `knownActorIds`（または `nodes` 内の既知ノード）に実在する有効な `ACT-↔ACT-` 人物関係線については、`auditFactGraph` は `danglingEdgeIds` へ誤計上しない（一方、論理削除済み・未登録の `ACT-` ID を指すエッジは引き続き `danglingEdgeIds` へ抽出する）。
- `updateEdge` は `patch.fromId` / `patch.toId` / `patch.flipDirection` の適用後について自己ループ（`nextFromId === nextToId` → `INVALID_INPUT`）、端点実在性（`nodes` または `options?.knownActorIds` に未存在 → `NOT_FOUND`）、完全重複（`DUPLICATE_ENTITY`）、および `periodLabel`（`null` または空白のみでクリア）・`basisRefs`（トリム＆初出順重複除去、空白のみ要素混入は `INVALID_INPUT`）を検証・正規化する。
- `validateClaimRecord(claim)` は以下を検証し、正規化済レコードを返却する：
  - `claimId` はトリム後に統一 ID 規約 `/^CLM-\d{3,}$/` を満たすこと（`CLAIM-1` 等の非準拠 ID は `INVALID_INPUT`）。
  - `side` は `'self-claim' | 'opponent-allegation' | 'neutral'` の 3 値のみ受理する。
  - `title`・`statement` はトリム後に空でないこと。`rebuttalNote` 指定時はトリムする。
  - `referenceDateYmd` が非 `null` の場合は厳密な実在暦日 `YYYY-MM-DD` のみ許可する。
  - `createdAtIso`・`updatedAtIso` は有効な ISO-8601 日時かつ `Date.parse(updatedAtIso) >= Date.parse(createdAtIso)` を満たすこと。
  - `linkedRefs` に空白のみ要素が含まれる場合は `INVALID_INPUT` とし、有効要素は前後空白トリム・初出順重複除去して正規化する。
- `summarizeClaimsAndAdmissions(claims, nodes, edges)` は以下を保証する：
  - `softDeleted === true` の主張は集計・検証対象から除外する。
  - 有効主張はすべて `validateClaimRecord` 規約で検証し（不正レコード混入時は `INVALID_INPUT`）、重複 `claimId` は `DUPLICATE_ENTITY` とする。
  - `selfClaimCount + opponentAllegationCount + neutralClaimCount === totalActiveCount` を満たす。
  - `linkedRefs` による直接客観裏付けは `/^(?:E|MSG|TX|AGR|LAW)-\d+(?:-\d+)?(?:[#@][^\s]+)?$/` に一致する参照のみを認定する（作成文書 `DOC-...`・出来事 `EVT-...`・人物 `ACT-...`・他主張 `CLM-...` のみの紐づけは客観裏付けと認めない）。
  - 直接客観裏付けも、グラフ上の直接・`event` 経由の客観ノード（`evidence`/`message`/`transaction`/`agreement`/`law`）接続も持たない有効主張を必ず `unbackedClaimIds`（`claimId` 昇順）へ抽出する。
  - `admissionStatus === 'denied' || admissionStatus === 'unknown'` の有効主張を `disputedClaimIds`（`claimId` 昇順）へ抽出する。
- `projectAndNormalizeLegacyActorEdges(nodes, edges)` は案A規則に従い、`ACT ↔ 非ACT` エッジを相手ノードの `projectedActorIdsByNodeId` へ非破壊射影・`legacyActorEdgeIds` へ抽出する一方、両端ともに人物ノードである `ACT ↔ ACT` エッジ（組織親子・所属・関係線）は `remainingEdgesAfterNormalization` へ保持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 要件事実論ベースの論証ツリー自動評価（請求原因・抗弁・再抗弁構造）へ拡張する場合に交換・拡張する。GUI の表示形式・レイアウト変更から完全に独立している。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1. 旧 `D-07 (factGraph)` のように全10種ノードグラフと組織図/人物相関図 Mermaid 生成を混在させる案。
  2. 主張（`CLM-`）実体管理を `agreements.length` からの仮ID生成や UI ローカル状態へ委ねる案、または独立部品 `D-32` を新設して `D-17` と裏付け判定ロジックを二重化する案。
- **棄却理由**:
  1. 論証・証拠裏付けグラフと、組織親子階層・人物相関図出力は対象モデルと不変条件が異なるため、`D-17` と `D-18` へ分離した。
  2. 主張（`CLM-`）の認否・立証不足判定は `D-17` の「主張・事実・客観証跡の論証整合性」という同一の意味的最小責務に属するため、`D-17` へ凝集して裏付け判定不変条件を一元化した（Wave 2 Phase 3: F-04 改定で `DOC-` 非客観扱い・サブアンカー受理・決定論ソートを明文化）。
  3. v1.6 Rev.2（REQ-112）では、`D-33`（UIノードキャンバス）と `D-17` の間でエッジ種別の方言乖離をなくし、因果（`'causes'`）・時系列（`'timeline-next'`）・連絡（`'communication'`）・所属（`'affiliated'`）・未設定（`'unset'`）を含む全 12 種へ統一した。

- **v1.9 Rev.3 Phase 1 改定（REQ-146, REQ-148）**: 同一ノード間の複数平行線・双方向線・矢印方向/アンカー方式編集（`updateEdge`）を正式対応し、完全重複（`(fromId, toId, kind, normalizedLabel)` 一致時のみ拒否）へルールを精密化。さらに案A（人物ノード非表示時の非破壊タグ射影および `involvedActorIds` 正規化 `projectAndNormalizeLegacyActorEdges`）を純粋契約化した。

- **v1.9 Rev.3 Phase 3 リファクタリング記録（F-04 解消）**: `ClaimRecord.involvedActorIds?: readonly string[]` を `.contract.ts` と同期記載した。
- **v2.2 Rev.4 Phase 1 改定（REQ-167 #9）**: 案 A 運用下でマップノード未配置の有効な `ACT-↔ACT-` 関係線が `auditFactGraph` で `danglingEdgeIds` と誤検知される不具合を根治するため `FactGraphAuditOptions.knownActorIds` を導入し、あわせて人物関係線の完全編集に必要な `fromId`/`toId`/`periodLabel`/`basisRefs` 契約を `FactGraphEdge` / `FactGraphEdgePatch` / `updateEdge` へ追加した。

- **v2.2 Rev.4 Phase 3 リファクタリング記録（F-01 解消）**: `validateAndAddEdge` にも任意 `options?: FactGraphAuditOptions` を追加し、`updateEdge` / `auditFactGraph` との案 A `ACT-↔ACT-` 対称性および `basisRefs` 検証境界を統一した。

## 6. ステータス（v2.2 Rev.4）
- **現在フェーズ**: v2.2 Rev.4 実装・Phase 9 検収済。
