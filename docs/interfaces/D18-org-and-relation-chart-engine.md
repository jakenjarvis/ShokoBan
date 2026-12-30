# IF定義書: D-18 OrgAndRelationChartEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-18`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-graph`
- **目標契約ファイル**: `src/domain/graph/orgAndRelationChartEngine.contract.ts`
- **選択理由**: 事実ベースの階層型「組織図」（循環親子検知）とネットワーク型「人物相関図」（根拠 ID 検証・Mermaid / 純粋決定論 SVG 出力）および人物別ビュー集約を純粋論理として保証し、将来の GUI 刷新からも完全に独立させるため。
- **責務の要約**: 事実ベースの階層型「組織図」（循環親子検知付）とネットワーク型「人物相関図」（根拠 ID 検証・根拠なし「要裏付け」警告）、人物別ビュー横断集約、および決定論的 Mermaid コード／関係一覧表／XML エスケープ済 SVG マークアップを生成する。
- **非責務 (Non-Responsibilities)**:
  - Canvas/DOM による PNG ラスタライズ I/O（`B-09` の責務）、PDF バイナリ生成（`B-10` の責務）、ブラウザファイルダウンロード I/O（UI 層の責務）
  - 仮名化辞書合成そのもの（`D-19` の責務）
  - 全11種主張裏付けノードグラフ（`D-17` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface ActorNodeRecord {
  readonly actorId: string; // ACT-NNN
  readonly kind: 'person' | 'organization' | 'account';
  readonly displayName: string; // 呼び出し元で実名/仮名適用済
  readonly roleTitle?: string;
  readonly parentOrgActorId?: string | null;
}

export interface ActorRelationRecord {
  readonly relationId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly relationType: string; // 例: "代表者", "業務委託元", "連帯保証人"
  readonly validFromYmd?: string;
  readonly validToYmd?: string;
  readonly basisEntityIds: readonly string[]; // E- / MSG- / TX- / AGR-
}

export interface OrgAndRelationAudit {
  readonly cyclicOrgActorIds: readonly string[];
  readonly unsubstantiatedRelationIds: readonly string[]; // basisEntityIds が空
  readonly invalidPeriodRelationIds: readonly string[];
  readonly warnings: readonly string[];
}

export interface OrgChartSvgResult {
  readonly svgMarkup: string;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface OrgChartLayoutNode {
  readonly actorId: string;
  readonly kind: 'person' | 'organization' | 'account';
  readonly displayName: string;
  readonly roleTitle?: string;
  readonly parentOrgActorId?: string | null;
  readonly depth: number; // 0-indexed（org-hierarchy ではルート=0、actor-network では 0 固定）
  readonly column: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface OrgChartLayoutEdge {
  readonly edgeId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly label: string;
  readonly periodLabel?: string;
  readonly basisEntityIds: readonly string[];
  readonly isSubstantiated: boolean;
  readonly isDashed: boolean;
}

export interface OrgChartLayoutResult {
  readonly mode: 'org-hierarchy' | 'actor-network';
  readonly widthPx: number;
  readonly heightPx: number;
  readonly nodes: readonly OrgChartLayoutNode[];
  readonly edges: readonly OrgChartLayoutEdge[];
}

export interface OrgAndRelationChartEngine {
  auditOrgAndRelations(
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgAndRelationAudit>;
  computeChartLayout(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgChartLayoutResult>;
  generateChartExports(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<{ readonly mermaidCode: string; readonly markdownRelationTable: string }>;
  generateChartSvgMarkup(
    mode: 'org-hierarchy' | 'actor-network',
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
  ): Result<OrgChartSvgResult>;
  aggregateActorDossier(
    actorId: string,
    actors: readonly ActorNodeRecord[],
    relations: readonly ActorRelationRecord[],
    linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>>,
  ): Result<{ readonly actor: ActorNodeRecord; readonly relatedRelations: readonly ActorRelationRecord[]; readonly linkedCounts: Readonly<Record<EntityKind, number>> }>;
}
```
- **入力 (Inputs)**: 人物・組織一覧（事案別仮名・役割上書き適用後の表示名確定済）、関係線一覧、図種別（`'org-hierarchy'` / `'actor-network'`）、人物別紐づけ ID 群。
- **出力 (Outputs)**: 循環親子・要裏付け関係線・期間不正の監査結果、モード別決定論座標レイアウト（`OrgChartLayoutResult`）、Mermaid コード＋Markdown 関係一覧表、XML エスケープ済独立 SVG ドキュメント（幅・高さ px 付）、人物別集約結果。
- **想定内エラー (Result Errors)**:
  - `NOT_FOUND`: `aggregateActorDossier` で指定 `actorId` が存在しない。
  - `INVALID_INPUT`: 空の `displayName`、重複 `actorId`、自己関係線、未知の `mode`、`computeChartLayout` / `generateChartSvgMarkup` における空の `actors` 配列。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 実名モードか仮名モードか、および事案別人物プロファイル上書き（`D-19.resolveActorCaseOverride`）が適用されたうえで、`displayName`・`roleTitle` が事前確定して渡されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 組織親子リンク（`parentOrgActorId`）の循環参照（A→B→A および A→A）を DFS で漏れなく検知する。
- `basisEntityIds.length === 0` の関係線は「要裏付け」警告として必ず抽出し、Mermaid 図・関係一覧表・レイアウトエッジ（`isSubstantiated: false, isDashed: true`）・SVG 図（破線強調 `stroke-dasharray="5,4"`＋`[要裏付け]` ラベル）へ明示注記する。
- Mermaid ラベル内の構文破壊文字（`"`, `[`, `]`, `-->`, 改行等）を安全にエスケープする。
- `computeChartLayout` は DOM / Canvas 非依存の純粋幾何計算であり、以下を保証する：
  - **キャンバス最小境界とノード内包**: `widthPx`・`heightPx` は正の整数で `widthPx >= 760`・`heightPx >= 320` とし、全ノード矩形が `0 <= x`, `0 <= y`, `x + width <= widthPx`, `y + height <= heightPx` を満たす。
  - **`'org-hierarchy'` モード**:
    - 親子リンク（`parentOrgActorId`）から各ノードの階層深さ `depth` を算出する。親未指定・存在しない親 ID 参照・自己参照（`parentOrgActorId === actorId`）はレイアウトエッジを生成せずルート（`depth = 0`）として扱う（循環・自己参照の監査検知自体は `auditOrgAndRelations` が担う）。複数ノード循環は訪問済集合で無限再帰を防止し、ルート未到達の循環ノードは `depth = 0` へフォールバック配置する。
    - 同一 `depth` 内のノードは `actorId` 昇順で整列し（`column = 0..k-1`）、階層レベル別のトップダウン行配置座標（`(x, y)`）を割り当てる。
    - 有効な親子エッジは `edgeId: "org:${parentId}->${childId}"`（`edgeId` 昇順、`label: '所属'`、`basisEntityIds: []`、`isSubstantiated: true`、`isDashed: false`）で出力する。
  - **`'actor-network'` モード**:
    - 全ノードを `actorId` 昇順（`depth = 0`, `column = 0..n-1`）で放射/円周ネットワーク配置へ決定論配置する（`org-hierarchy` とは明確に異なるネットワーク座標系）。
    - `fromActorId` と `toActorId` が双方 `actors` 内に存在する全 `relations` を `edgeId: relation.relationId` の昇順でエッジ化する（`isSubstantiated: basisEntityIds.length > 0`, `isDashed: !isSubstantiated`）。
    - `periodLabel` はトリム後 `validFromYmd` / `validToYmd` の有無に応じ、両方あり＝`"${from}〜${to}"`、開始のみ＝`"${from}〜"`、終了のみ＝`"〜${to}"`、両方なし＝省略（`undefined`）の 3 パターン＋省略で厳密整形する。
- `generateChartSvgMarkup` は `computeChartLayout` の結果を単一ソースとして XML エスケープ済の単体 SVG（最小 `760×320` 以上、`xmlns="http://www.w3.org/2000/svg"`）を構築する。
- `validFromYmd > validToYmd` の逆転期間を検知する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 図記法（Mermaid から Graphviz DOT / D2 等）や純粋レイアウトアルゴリズムを変更・追加する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 根拠なし関係線の登録自体をエラーで完全禁止する案。② SVG 文字列構築や座標レイアウトを `TimelinePersonOrgView.tsx` のコンポーネント内ローカル関数に留める案（`orgMode` を切り替えても同一 3 列グリッドのままで変化しない不具合の原因）。
- **棄却理由**: ① 仮説・記憶ベースの関係記録と「要裏付け」警告の可視化を両立するため。② Wave 3 で SVG 構築を `D-18` へ収容したのに続き、Wave 5 Phase 1（REQ-053）でモード別座標計算 `computeChartLayout` を `D-18` の公開契約として独立させた。さらに Phase 2 監査指摘（F-03）を受け、Phase 3 にてノード順序・期間 3 パターン・最小境界内包・孤立/自己親フォールバック・`edgeId` 書式を一意に厳密化した。

## 6. ステータス（Wave 5 改定）
- **現在フェーズ**: Wave 5 Phase 8（検証）完了（Phase 2 再監査 10/10 Pass・Phase 4〜8 全検証ゲート通過・実 UI 接続済）。
