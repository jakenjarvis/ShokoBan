# IF定義書: D-14 MultiScaleTimelineEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-14`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-timeline`
- **目標契約ファイル**: `src/domain/timeline/multiScaleTimelineEngine.contract.ts`
- **選択理由**: 6 段階精度の日時順序・LexoRank による時期不明イベント挿入・異粒度間の誠実な経過期間算出に加え、v2.3（`REQ-170`, `REQ-171`, `REQ-173`, `REQ-174`）の統一日時表現（`TemporalExpression`：暦日 5 種＋範囲/相対 4 種＋未指定 1 種・日時/全 9 種レコード混在端点）の検証・後方互換自動解釈・人間向けタイトル最優先ラベル整形・時系列関連エッジ 2 種（`timeline-next` / `causes`）との決定論的双方向同期計画という純粋時間順序数学を、ストアや UI から分離して独立検証するため。
- **責務の要約**: 6 段階精度（秒/分/日/年月/年/時期不明）の発生日時と登録日時を分離管理し、LexoRank 順序キーによる時期不明イベント挿入と推定レンジ算出、秒〜10 年以上適応経過期間（異粒度範囲表記）、統合時系列投影、ならびに統一日時表現（`TemporalExpression`）の厳密検証・後方互換解決・タイトル最優先表記整形・時系列関連エッジ双方向同期差分計画（非時系列 10 種＆`causes` 因果保護・マップ未配置無断生成禁止）を算出する。
- **非責務 (Non-Responsibilities)**:
  - 出来事編集差分監査履歴の追記・検証（`D-15` の責務）
  - 法的期限・消滅時効カウントダウン（`D-16` の責務）
  - スイムレーン SVG 座標・存在可能範囲バー矩形・左右対比ジオメトリ計算（`D-34` の責務）
  - ストア状態の書換・暗号化永続化（`O-07` / Store の責務）
  - `Date.now()` の暗黙参照、UI リスト/タイムライン描画

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type TimelineProjectionEntityKind = EntityKind | 'relation';

export const TEMPORAL_SYNC_EDGE_KINDS: readonly TemporalSyncEdgeKind[] = [
  'timeline-next',
  'causes',
] as const;

export interface TimelineProjectionItem {
  readonly id: string;
  readonly entityKind: TimelineProjectionEntityKind;
  readonly occurredAt: string | null; // precision === 'unknown' 時は null
  readonly precision: DatePrecision;
  readonly recordedAtIso: string;
  readonly lexoRank: string;
  readonly title: string;
  readonly anchorPrevId?: string | null; // unknown 挿入時の直前アンカー ID（任意）
  readonly anchorNextId?: string | null; // unknown 挿入時の直後アンカー ID（任意）
  readonly temporalExpression?: TemporalExpression | null; // REQ-170 統一日時表現（任意）
}

export interface EstimatedDateRange {
  readonly earliestBound: string | null;
  readonly latestBound: string | null;
  readonly displayLabel: string;
}

export interface ProjectedTimelineEntry {
  readonly item: TimelineProjectionItem;
  readonly estimatedRange: EstimatedDateRange | null; // precision === 'unknown' 時のみ前後既知項目から算出、既知日時は null
}

export interface AdaptiveDurationLabel {
  readonly isRange: boolean;
  readonly minSeconds: number;
  readonly maxSeconds: number;
  readonly text: string; // 例: "+4秒", "+10年3ヶ月12日", "約1ヶ月〜2ヶ月"
}

export interface EffectiveTemporalResolutionInput {
  readonly temporalExpression?: TemporalExpression | null;
  readonly legacyDateText?: string | null;
  readonly legacyPrecision?: DatePrecision | 'date' | null;
  readonly legacyDisplayLabel?: string | null;
  readonly legacyAnchorPrevId?: string | null;
  readonly legacyAnchorNextId?: string | null;
}

export interface TemporalSyncEdgeSnapshot {
  readonly edgeId: string;
  readonly fromRefId: string;
  readonly toRefId: string;
  readonly kind: string;
}

export interface TemporalToEdgeSyncInput {
  readonly targetRefId: string;
  readonly previousExpression: TemporalExpression;
  readonly nextExpression: TemporalExpression;
  readonly placedRefIds: ReadonlySet<string>;
  readonly existingEdges: readonly TemporalSyncEdgeSnapshot[];
}

export interface TemporalSyncEdgeCreateSpec {
  readonly fromRefId: string;
  readonly toRefId: string;
  readonly kind: 'timeline-next';
}

export interface TemporalToEdgeSyncPlan {
  readonly edgesToCreate: readonly TemporalSyncEdgeCreateSpec[];
  readonly edgeIdsToRemove: readonly string[];
  readonly legacyEventAnchors: {
    readonly anchorPrevEventId: string | null;
    readonly anchorNextEventId: string | null;
  };
}

export interface TemporalEntityStateSnapshot {
  readonly refId: string;
  readonly effectiveExpression: TemporalExpression;
}

export interface EdgeToTemporalSyncInput {
  readonly changeKind: 'add' | 'update' | 'remove';
  readonly previousEdge?: TemporalSyncEdgeSnapshot | null;
  readonly edge: TemporalSyncEdgeSnapshot;
  readonly entityStatesByRefId: Readonly<Record<string, TemporalEntityStateSnapshot>>;
}

export interface EdgeToTemporalSyncPatch {
  readonly targetRefId: string;
  readonly nextExpression: TemporalExpression;
  readonly legacyEventAnchors: {
    readonly anchorPrevEventId: string | null;
    readonly anchorNextEventId: string | null;
  };
}

export interface MultiScaleTimelineEngine {
  projectUnifiedTimeline(items: readonly TimelineProjectionItem[]): Result<readonly TimelineProjectionItem[]>;
  projectUnifiedTimelineWithRanges(
    items: readonly TimelineProjectionItem[],
  ): Result<readonly ProjectedTimelineEntry[]>;
  generateMidpointLexoRank(prevRank: string | null, nextRank: string | null): Result<string>;
  computeEstimatedRangeForUnknown(
    prevKnown: TimelineProjectionItem | null,
    nextKnown: TimelineProjectionItem | null,
  ): Result<EstimatedDateRange>;
  formatAdaptiveElapsedDuration(
    earlier: { readonly occurredAt: string | null; readonly precision: DatePrecision },
    later: { readonly occurredAt: string | null; readonly precision: DatePrecision },
  ): Result<AdaptiveDurationLabel>;
  validateTemporalExpression?(
    expression: TemporalExpression,
    selfRefId?: string | null,
  ): Result<TemporalExpression>;
  resolveEffectiveTemporalExpression?(
    input: EffectiveTemporalResolutionInput,
  ): TemporalExpression;
  formatTemporalExpressionLabel?(
    expression: TemporalExpression,
    titleByRefId?: Readonly<Record<string, string>>,
  ): string;
  planTemporalToEdgeSync?(input: TemporalToEdgeSyncInput): Result<TemporalToEdgeSyncPlan>;
  planEdgeToTemporalSync?(
    input: EdgeToTemporalSyncInput,
  ): Result<readonly EdgeToTemporalSyncPatch[]>;
}
```
（※ 標準シングルトン `multiScaleTimelineEngine` は上記オプショナル表記メソッド全 5 本を常時実装する。）

- **入力 (Inputs)**: 各エンティティの時系列投影レコード、前後 LexoRank 文字列、経過期間比較対象 2 点、統一日時表現（`TemporalExpression`）・自己 `refId`・タイトル解決マップ（`titleByRefId`）・配置済 `placedRefIds`・既存エッジ配列・変更エッジ情報。
- **出力 (Outputs)**: 決定論的ソート済時系列配列、推定レンジ付き時系列投影配列、中点 LexoRank、時期不明イベント推定レンジ、秒〜10 年以上の適応経過期間表記、検証・正規化済 `TemporalExpression`、タイトル最優先の人間向け日時/範囲ラベル文字列、および双方向エッジ同期差分計画（`TemporalToEdgeSyncPlan` / `EdgeToTemporalSyncPatch[]`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - 既存 5 メソッド: `precision !== 'unknown'` なのに `occurredAt` が空/形式不正、`prevRank >= nextRank`、空 `recordedAtIso`、空 `lexoRank`、自己アンカー指定（`anchorPrevId === id` または `anchorNextId === id`）。
    - `validateTemporalExpression`: 非オブジェクト・未知の `kind`、暦日表現で `dateText` が空または実在暦日でない（例: `2025-02-30`、`2025-13-01`、`abc`）、`TemporalBound` が非オブジェクト・未知の `kind`・暦日境界の不正暦日・レコード境界の空/空白 `refId`、**自己参照（`bound.kind === 'entity' && bound.refId.trim() === selfRefId.trim()`）**、`between` で `lower.kind === 'entity' && upper.kind === 'entity' && lower.refId === upper.refId`（同一レコード間挟み込み）、**`between` の両端がともに暦日境界で `canonicalRangeStart(lower) > canonicalRangeEnd(upper)`（暦日境界の明らかな逆転）**。
    - `planTemporalToEdgeSync`: 空 `targetRefId`、`previousExpression` / `nextExpression` の検証不正、`existingEdges` が配列でない。
    - `planEdgeToTemporalSync`: `changeKind` が `'add' | 'update' | 'remove'` 以外、`edge` の `fromRefId` / `toRefId` が空または `fromRefId === toRefId`（自己ループ）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 統合時系列へ含めるエンティティ種別フィルタ（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`/`REL`）。
- ライブ仮名モード有効時は、`formatTemporalExpressionLabel` へ渡す `titleByRefId` に上位（Store / `O-05`）で仮名マスク済タイトルを供給すること。
- `planTemporalToEdgeSync` / `planEdgeToTemporalSync` が返却した純粋差分計画を単一ストアトランザクション内で適用・CK 暗号化永続化すること（`O-07` / Store）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 既存 Rev.1 の LexoRank 単調性・発生日/登録日分離・自己アンカー拒否・5 段階優先配置＆逆転フォールバック・異粒度経過期間レンジ表記の不変条件を 100% 維持する。
- **`validateTemporalExpression`（`REQ-170`）**:
  - 暦日検証は実在暦日チェック（うるう年含む）を行い、`2025-02-29` や `2025-04-31` を必ず `INVALID_INPUT` で拒否する。
  - 暦日精度の正規化：`'year'` は `YYYY`（4 桁年）、`'month'` は `YYYY-MM`、`'day'` は `YYYY-MM-DD`、`'minute'` / `'second'` は有効日時形式（ISO / 空白区切り・スラッシュ区切り正規化可）を受理する。
  - 自己参照（`lower` / `upper` / `anchor` のいずれかが `selfRefId` と一致）および `between(dateA, dateB)` の `dateA > dateB` 逆転を必ず `INVALID_INPUT` で拒否する。
- **`resolveEffectiveTemporalExpression`（後方互換自動解釈・`REQ-170`）**:
  - `temporalExpression` が有効に指定されている場合はそれを最優先で返す。
  - 未指定（`undefined` / `null`）時は、`legacyDateText` が有効暦日であれば `legacyPrecision`（`'date'` → `'day'` 写像、未指定時は文字列形式から `'year' | 'month' | 'day' | 'minute' | 'second'` を推定）の暦日 `TemporalExpression` を返す。
  - `legacyDateText` が空/null で `legacyAnchorPrevId` / `legacyAnchorNextId` が存在すれば、両方あり→`between(entity:prev, entity:next)`、prev のみ→`after(entity:prev)`、next のみ→`before(entity:next)` を返す。すべて空なら `{ kind: 'unknown' }` を返す。
- **`formatTemporalExpressionLabel`（タイトル最優先・誠実表記・`REQ-173`, `REQ-174`）**:
  - レコード境界 `{ kind: 'entity', refId }` は `titleByRefId[refId]`（トリム後非空）を主表記とし、`[EVT-001] タイトル` のような先頭 ID 連結を一切行わない（タイトル未解決・論理削除済時のみ `'（基準記録なし）'` を返す）。
  - 暦日境界 `{ kind: 'date' }` は `displayLabel ?? dateText` をそのまま表示し、架空の日付補完（`2025-04` → `2025-04-01`）を行わない。
  - 出力書式：`between`＝`${lowerLabel} 〜 ${upperLabel} の間`、`after`＝`${lowerLabel} より後`、`before`＝`${upperLabel} より前`、`around`＝`${anchorLabel} と同時期`、`unknown`＝`'時期・順序未指定'`、暦日 5 種＝`displayLabel ?? dateText`。
- **`planTemporalToEdgeSync`（日時表現 → 時系列エッジ同期・`REQ-171`）**:
  - 方向付きエンティティ境界のみ抽出：`between` の `lower`/`upper`、`after` の `lower`、`before` の `upper` のうち `kind === 'entity'` であるもの（`around` および `kind === 'date'` は方向付きエッジを生成しない）。
  - 生成対象：`lower: entity(A)` に対し `(A → target)`、`upper: entity(B)` に対し `(target → B)`。**`placedRefIds.has(from) && placedRefIds.has(to)` のときのみ** かつ既存エッジに同一方向の `timeline-next` または `causes` が 1 本も存在しない場合のみ `{ fromRefId, toRefId, kind: 'timeline-next' }` を `edgesToCreate` へ含める（案 A・未配置ノード無断配置禁止を厳守）。
  - 削除対象：`previousExpression` に存在し `nextExpression` から消えた方向付きエンティティ境界に一致する既存エッジのうち、**`kind === 'timeline-next'` のみ**を `edgeIdsToRemove` へ含める。**`kind === 'causes'` および非時系列 10 種エッジは絶対に `edgeIdsToRemove` へ含めない（因果意味および非時系列関係の完全保護）**。
  - `legacyEventAnchors`: `nextExpression` の `lower`/`upper` が `EVT-` プレフィックスのエンティティ境界であればその `refId` を、それ以外は `null` を返す。
- **`planEdgeToTemporalSync`（時系列エッジ → 日時表現同期・`REQ-171`）**:
  - `edge.kind`（および `update` 時の `previousEdge.kind`）がいずれも `TEMPORAL_SYNC_EDGE_KINDS`（`'timeline-next' | 'causes'`）に含まれない場合、**非時系列エッジ 10 種保護として直ちに空配列 `ok([])` を返す**。
  - 対象エッジ `A →[timeline-next | causes]→ B` の追加（`'add'`）または非時系列→時系列への種別変更（`'update'`）：
    - `B` の現在表現が確定暦日（`second`/`minute`/`day`/`month`/`year`）でない場合のみ、`B` の `lower` に `{ kind: 'entity', refId: A }` を反映する（既存に `upper`［暦日境界含む］があれば `between(entity:A, existingUpper)`、無ければ `after(entity:A)`）。確定暦日を持つ場合は上書き破壊せずパッチを生成しない。
    - `A` の現在表現が確定暦日でないかつ `A` が未指定（`unknown`）または既存 `lower` のみ（`after`）で `B` への参照がまだ無ければ、`A` の `upper` 側への冗長パッチは行わず **エッジ終点（後続側 `B`）へ正規化適用** する（※例外：`B` が確定暦日を持ち `A` が確定暦日を持たない場合は、`A` が `B` より前であることを表すため `A` の `upper` へ `{ kind: 'entity', refId: B }` を反映［既存 `lower` あれば `between(existingLower, entity:B)`、無ければ `before(entity:B)`］）。これにより `datedA → undatedX → datedB` の 2 本のエッジで `X` が自動的に `between(datedA, datedB)` へ合成される！
  - 対象エッジ `A → B` の削除（`'remove'`）または時系列→非時系列への種別変更（`'update'`）：
    - `B` の `lower` が `{ kind: 'entity', refId: A }` に一致していればその側のみ解除（`between(A, upper)` → `before(upper)`、`after(A)` → `unknown`）。
    - `A` の `upper` が `{ kind: 'entity', refId: B }` に一致していればその側のみ解除（`between(lower, B)` → `after(lower)`、`before(B)` → `unknown`）。
    - 暦日境界および無関係な反対側境界は絶対に破壊しない。
  - 対象エッジの更新（`'update'`）で端点変更または方向反転（`previousEdge.fromRefId !== edge.fromRefId || previousEdge.toRefId !== edge.toRefId`）を伴う場合：
    - まず `previousEdge`（時系列 2 種だった場合のみ）の解除フェーズを中間状態へ適用し、続いて新 `edge`（時系列 2 種の場合のみ）の追加フェーズを同一中間状態へ直列適用する。最終的に変化が発生した `targetRefId` のみを 1 レコード 1 パッチへ集約し、変化ゼロのエンティティは返却配列へ含めない（決定論・冪等）。
  - `projectUnifiedTimeline` / `projectUnifiedTimelineWithRanges` で `item.temporalExpression` が指定されている場合は、`resolveEffectiveTemporalExpression` の結果（暦日 5 種・相対表現）を誠実に解釈し、`formatTemporalExpressionLabel` により `estimatedRange.displayLabel` をタイトル最優先で出力する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（`00-common-contracts` の型参照のみ・完全純粋ゼロ I/O）。
- **交換境界**: LexoRank 符号化方式や日本語経過期間/範囲表記ガイドライン変更時に交換する。UI 描画フレームワーク・レイアウト刷新から完全に独立している。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1. 旧 `D-06 (timelineEngine)` へ監査履歴（`auditHistory[]`）と法的期限（`DDL`）を同梱する案。
  2. `unknown` 項目配置を単純 `lexoRank` 比較のみに依存させ、過去日付イベント後発追加時の順序逆転を UI 側で補正する案。
  3. 日時表現と時系列エッジの双方向同期ロジックを Zustand ストア（`useVaultStore`）の複数アクション内へ手続き的に直書きする案。
- **棄却理由**:
  1. 時系列順序・経過期間計算と、改ざん防止監査履歴・消滅時効計算は独立したドメイン概念であるため、`D-14`/`D-15`/`D-16` の 3 部品へ分離した。
  2. `unknown` 項目の前後アンカー拘束・逆転時フォールバック・推定レンジ算出を純粋部品 `D-14` 内で完結させることで、将来の GUI 全面改修時にも時系列ロジックへの影響をゼロに保つ（Wave 2 Phase 3: F-01 改定）。
  3. 双方向同期は「非時系列 10 種エッジ保護」「`causes` 因果保護」「確定暦日非破壊」「`datedA → undatedX → datedB` の `between` 合成」「案 A 未配置ノード無断配置禁止」という厳格なドメイン不変条件の集合であり、純粋関数（`D-14` `planTemporalToEdgeSync` / `planEdgeToTemporalSync`）として分離することでストア非依存の網羅的テストと循環更新防止を保証した（v2.3 Rev.2 Phase 1）。
- **v2.3 Rev.2 Phase 3 リファクタリング記録（F-03 解消）**: `planEdgeToTemporalSync` における `'update'` 時の端点変更・方向反転に対する「旧エッジ解除 → 新エッジ適用 → `targetRefId` 単位 1 パッチ集約」の直列決定論規則を明文化した。

## 6. ステータス（v2.3 Rev.2）
- **現在フェーズ**: v2.3 Rev.2 Phase 10 検収済（Phase 11 原本仕様書統合完了）。
