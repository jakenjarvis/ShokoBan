# IF定義書: D-05 UnifiedIdAndBacklinkEngine (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-05`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-identity`
- **目標契約ファイル**: `src/domain/identity/unifiedIdAndBacklinkEngine.contract.ts`
- **選択理由**: 全11種の統一 ID 文法・サブアンカー・枝番・逆引き参照整合は、アプリケーション全体が共有する純粋なデータ整合不変条件であるため。
- **責務の要約**: 全11種統一 ID（`CTX-NNN` および発生日未定出来事 `EVT-UNDATED-NNNN` を含む）・サブアンカー（`@mm:ss`/`#pN`/`#rowN`/`#clauseN`/`#heading`/`#artN-pM`）・枝番（`-1,-2`）の形式検証・採番・逆引きグラフ構築・論理削除時の参照影響判定を行う。
- **非責務 (Non-Responsibilities)**:
  - 全文検索インデックス構築・キーワードランキング（`D-06` の責務）
  - UI パネル描画・クリック遷移（UI 層の責務）
  - 永続化・論理削除の実行（`O-02` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const UNDATED_EVENT_ID_SEGMENT = 'UNDATED' as const;

export interface ParsedSubAnchor {
  readonly raw: string;
  readonly kind: 'audio-range' | 'pdf-page' | 'passbook-row' | 'clause' | 'heading' | 'law-article' | 'doc-version';
  readonly normalizedValue: string;
}

export type SubAnchorSpec =
  | { readonly kind: 'pdf-page'; readonly pageNumber: number }
  | { readonly kind: 'audio-range'; readonly startSeconds: number; readonly endSeconds: number }
  | { readonly kind: 'passbook-row'; readonly rowNumber: number }
  | { readonly kind: 'clause'; readonly clauseNumber: string }
  | { readonly kind: 'doc-version'; readonly version: number }
  | { readonly kind: 'law-article'; readonly articleNum: string; readonly paragraphNum?: number }
  | { readonly kind: 'heading'; readonly headingSlug?: string };

export interface FormatEntityReferenceInput {
  readonly baseId: string;
  readonly branchNumber?: number;
  readonly subAnchor?: SubAnchorSpec;
}

export interface FormattedEntityReference {
  readonly rawRef: string;
  readonly bracketedRef: string;
  readonly anchorOnly: string;
}

export interface ParsedEntityReference {
  readonly baseId: string;
  readonly entityKind: EntityKind;
  readonly branchNumber?: number;
  readonly subAnchor?: ParsedSubAnchor;
}

export interface BacklinkEntry {
  readonly sourceId: string;
  readonly sourceKind: EntityKind;
  readonly relationLabel: string;
  readonly targetRef: string;
}

export interface UnifiedIdAndBacklinkEngine {
  validateEntityId(id: string): Result<{ readonly entityKind: EntityKind; readonly baseId: string; readonly branchNumber?: number }>;
  parseReference(rawRef: string): Result<ParsedEntityReference>;
  formatReference(input: FormatEntityReferenceInput): Result<FormattedEntityReference>;
  allocateNextId(kind: EntityKind, existingIds: readonly string[], dateYmd?: string): Result<string>;
  buildBacklinkGraph(
    links: readonly { readonly sourceId: string; readonly sourceKind: EntityKind; readonly relationLabel: string; readonly targetRefs: readonly string[] }[],
  ): Result<Readonly<Record<string, readonly BacklinkEntry[]>>>;
  queryBacklinksForEntity(
    targetId: string,
    backlinks: Readonly<Record<string, readonly BacklinkEntry[]>>,
  ): Result<readonly BacklinkEntry[]>;
  evaluateSoftDeleteImpact(
    targetId: string,
    backlinks: Readonly<Record<string, readonly BacklinkEntry[]>>,
  ): Result<{ readonly impactedCount: number; readonly references: readonly BacklinkEntry[]; readonly requiresWarning: boolean }>;
}
```
- **入力 (Inputs)**: ID 文字列、サブアンカー付参照文字列、構造化サブアンカー生成入力（`FormatEntityReferenceInput`）、既存 ID 一覧、日付（`MSG`/`TX`/`EVT`/`DDL` 採番用）、リンク一覧。
- **出力 (Outputs)**: 解析済参照、正規化サブアンカー付参照文字列（`rawRef` / `bracketedRef` / `anchorOnly`。`subAnchor` 省略時は `anchorOnly: ''`）、次の単調連番 ID、逆引きマップ、論理削除影響レポート。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 11種フォーマット不一致、日付必須種別での `dateYmd` 欠落または不正日付、既に枝番を含む `baseId`（例 `E-001-1`）への `branchNumber` 重複指定、`branchNumber` の非 `evidence` 指定または ≦ 0 / 非整数、音声区間の負数・非整数・`endSeconds < startSeconds`・`endSeconds >= 360000`（100時間以上）・`MM >= 60` / `SS >= 60`、ページ/行/版/条/項番号 ≦ 0 または非整数または先頭ゼロ表記（`v01`, `#p01`, `#row01`, `#clause01`, `#art0` 等）、`doc-version` の非 `document` 指定、`law-article` の非 `law` 指定、`clause` の非 `agreement` 指定、不正 `clauseNumber` / `articleNum` / `headingSlug`（空白のみ・許可文字種外）。
  - `INVARIANT_VIOLATION`: 自己参照リンク、連番上限（9999/999）超過。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 採番対象事案の既存 ID 一覧（論理削除済を含む）が供給されること。
- 論理削除を実行するかどうか（ユーザー確認承認）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 全11種正規表現：`E-\d{3,}`（任意枝番 `-[1-9]\d*`）、`DOC-\d{3,}`、`MSG-\d{8}-\d{4}`、`AGR-\d{3,}`、`TX-\d{8}-\d{4}`、`EVT-(?:\d{8}|UNDATED)-\d{4}`（既存事案の後方互換読取として `EVT-\d{8}-[a-zA-Z0-9_]+` を破壊しないこと）、`CTX-\d{3,}`、`CLM-\d{3,}`、`ACT-\d{3,}`、`LAW-\d{3,}`、`DDL-\d{8}-\d{3}`。
- 発生日未定の出来事（`kind === 'event'` かつ `dateYmd` 省略または空文字）を `allocateNextId` で採番する場合、作成日や本日日付を混入せず決定論的に `EVT-UNDATED-0001` 連番を発行する（`REQ-151`）。`kind === 'context'` は `CTX-001` 連番を発行する。
- `parseReference` は仕様準拠の直接版参照（`DOC-001v2`：`#` なし）および後方互換の `DOC-001#v2` の双方を `kind: 'doc-version', normalizedValue: 'v2'` として解析し、枝番条項 `#clauseN-M` および法令枝条 `#artN_M-pK` を受理する。以下はすべて `INVALID_INPUT` で拒否する：
  - 先頭ゼロまたは 0 以下の数値（`DOC-001v0`, `DOC-001v01`, `E-001#p0`, `E-001#p01`, `E-001#row0`, `AGR-001#clause01`, `LAW-001#art0`, `LAW-001#art1-p0`）
  - 音声時刻で分・秒が `60` 以上（`@00:60-01:00`）、または `endSeconds < startSeconds`
  - `heading` のスラッグが `/^[a-zA-Z0-9_-]{1,64}$/` に違反する場合（`#heading` 単独は許可）
- `formatReference` の入力正規化および種別整合規則：
  - `baseId` は `validateEntityId` を通過すること。既に枝番を持つ `baseId`（`E-001-1`）に対してさらに `branchNumber` が指定された場合は `INVALID_INPUT` で拒否する（`branchNumber` 省略時は `baseId` 側の枝番をそのまま保持）。
  - 種別制約：`doc-version` は `document`（`DOC-`）専用、`law-article` は `law`（`LAW-`）専用、`clause` は `agreement`（`AGR-`）専用。`pdf-page` / `audio-range` / `passbook-row` は `evidence`（`E-`）または `document`（`DOC-`）で許可、`heading` は `document`（`DOC-`）または `evidence`（`E-`）で許可する。
  - `subAnchor` 省略時は `anchorOnly: ''`、`rawRef: '<canonicalId>'`、`bracketedRef: '[<canonicalId>]'` を返す。
  - 各 `SubAnchorSpec` の正規表記：
    - `pdf-page` → `#p${pageNumber}`（`pageNumber` は正の安全整数）
    - `audio-range` → `0 <= startSeconds <= endSeconds < 360000` の安全整数（同秒点指定 `start === end` 可）。両端が `3600` 未満なら `@MM:SS-MM:SS`、いずれかが `3600` 以上なら `@HH:MM:SS-HH:MM:SS`
    - `passbook-row` → `#row${rowNumber}`（`rowNumber` は正の安全整数）
    - `clause` → `#clause${clauseNumber}`（`/^[1-9]\d*(?:-[1-9]\d*)*$/`）
    - `doc-version` → `v${version}`（**`#` なし**、`version` は正の安全整数）
    - `law-article` → `paragraphNum` 指定時 `#art${articleNum}-p${paragraphNum}`、省略時 `#art${articleNum}`（`articleNum` は `/^[1-9]\d*(?:_[1-9]\d*)*$/`、`paragraphNum` は正の安全整数）
    - `heading` → `headingSlug` 省略時は `#heading`、指定時は `/^[a-zA-Z0-9_-]{1,64}$/` に一致することを検証し `#heading-${headingSlug}`（空文字・空白のみ・禁止文字は `INVALID_INPUT`）
- 往復不変条件：`formatReference` が成功返却した `rawRef` は、必ず `parseReference(rawRef)` で同一の `baseId`・`branchNumber`・`subAnchor.kind` へ再解析できる。
- 欠番再利用を禁止し、既存最大番号 + 1 を常に採番する。
- 逆引きグラフは決定論的順序でソートされ、重複エントリを排除する。
- **全 11 種 ID 逆引き検索 (`queryBacklinksForEntity`・Rev.3・`REQ-125`, `REQ-151`)**:
  - `targetId` は `validateEntityId`（またはサブアンカー付参照時は `parseReference`）で全 11 種 `EntityKind`（`'context'` 含む）のいずれかとして検証する（空・不正形式は `INVALID_INPUT`、`field: 'targetId'`）。
  - `backlinks[exactNormalizedId]` および `backlinks[parsed.baseId]`（枝番/サブアンカー展開元）の参照エントリを統合し、`(sourceId, relationLabel, targetRef)` 複合キーで重複除去したうえで `sourceId` → `relationLabel` → `targetRef` 昇順に決定論ソートして返却する。該当 0 件時は空配列 `[]` を返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 新規エンティティ種別（第12種 ID）または新サブアンカー記法を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 全文検索（`Cmd/Ctrl+K`）を `D-05` へ同梱する案。② 各 UI コンポーネント（`EvidenceWorkspaceView.tsx` 等）でテンプレートリテラルにより `#v1` / `#p1` / `@00:00-00:10` を個別組み立てする旧構成（`DOC-001#v1` 誤生成の原因）。③ `E-` のみ UI 側で文字列部分一致して逆引きし、他の 9 種 ID（`DOC`/`MSG`/`AGR`/`TX`/`EVT`/`CLM`/`ACT`/`LAW`/`DDL`）の逆引きを各画面へ分散実装する案。
- **棄却理由**: ① ID 文法・参照整合は不変契約であり、検索アルゴリズム・スコアリングとは変更理由が異なるため `D-06` へ分離した。② Wave 6 Phase 1 にて `formatReference` を契約化。③ v1.6 Rev.2（`REQ-125`）にて全 10 種 ID の逆引きクエリとサブアンカー/枝番正規化を `D-05.queryBacklinksForEntity` へ統一し、逆引きパネル（Backlinks Hub）の単一ロジック正本とした。
- **Wave 6 Phase 3 リファクタリング記録（F-01 解消）**: 枝番二重指定拒否、音声区間上限（`< 360000` 秒）・`MM/SS < 60` 検証、`headingSlug` 正規表現、各種先頭ゼロ拒否、`subAnchor` 省略時 `anchorOnly: ''`、および全 7 種サブアンカーと `EntityKind` の許容マトリクスを契約不変条件へ厳密化した。

- **v1.9 Rev.3 Phase 1 改定（REQ-151）**: 「前提・背景・継続状態」（`context` / `CTX-NNN`）を第 11 種統一 ID として正式統合し、発生日未定の出来事に本日の日付が誤混入する問題を防ぐため `EVT-UNDATED-NNNN` を契約化した。

## 6. ステータス（v1.9 Rev.3）
- **現在フェーズ**: v1.9 Rev.3 Phase 1（IF設計完了・Phase 2 監査待ち）。
