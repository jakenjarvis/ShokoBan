# IF定義書: D-10 MarkdownCanvasDiffEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-10`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-document`
- **目標契約ファイル**: `src/domain/document/markdownCanvasDiffEngine.contract.ts`
- **選択理由**: AI 協働 Markdown Canvas における構造 Diff・ハンク単位の部分承認マージ・全11種 ID 引用検証を外部 I/O・DOM に依存せず決定論的に検証するため。
- **責務の要約**: 原文 Markdown と AI 提案の構造 Diff を算出し、ハンク単位の部分承認/却下マージ、全11種 ID 引用検証、および出力時の引用自動置換を行う。
- **非責務 (Non-Responsibilities)**:
  - BYO-AI との通信（`B-08` の責務）
  - 仮名化トークン置換/復元（`D-19` の責務）
  - 文書版スナップショット管理・`E-` 昇格（`D-09` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface CanvasDiffHunk {
  readonly hunkId: string;
  readonly baseStartLine: number; // 0-indexed
  readonly baseEndLine: number;   // exclusive
  readonly removedLines: readonly string[];
  readonly addedLines: readonly string[];
}

export interface HunkDecision {
  readonly hunkId: string;
  readonly action: 'accept' | 'reject';
}

export interface CitationValidationReport {
  readonly citations: readonly ParsedEntityReference[];
  readonly unresolvedRawRefs: readonly string[];
}

export type CanvasVisualDiffLine =
  | {
      readonly kind: 'context';
      readonly lineText: string;
      readonly baseLineNumber: number; // 1-indexed
    }
  | {
      readonly kind: 'removed';
      readonly lineText: string;
      readonly baseLineNumber: number; // 1-indexed
      readonly hunkId: string;
      readonly decision: 'accept' | 'reject' | 'pending';
    }
  | {
      readonly kind: 'added';
      readonly lineText: string;
      readonly hunkId: string;
      readonly decision: 'accept' | 'reject' | 'pending';
    };

export interface MarkdownCanvasDiffEngine {
  computeHunks(baseMarkdown: string, proposedMarkdown: string): Result<readonly CanvasDiffHunk[]>;
  applyHunkDecisions(
    baseMarkdown: string,
    hunks: readonly CanvasDiffHunk[],
    decisions: readonly HunkDecision[],
  ): Result<string>;
  buildVisualDiffLines(
    baseMarkdown: string,
    hunks: readonly CanvasDiffHunk[],
    decisions: readonly HunkDecision[],
  ): Result<readonly CanvasVisualDiffLine[]>;
  validateCitations(
    markdown: string,
    knownEntityIds: ReadonlySet<string>,
  ): Result<CitationValidationReport>;
  replaceCitationsForOutput(
    markdown: string,
    replacementMap: Readonly<Record<string, string>>,
  ): Result<string>;
}
```
- **入力 (Inputs)**: 原文 Markdown、AI 提案 Markdown、ハンク承認/却下リスト、既知 ID 集合、出力時置換マップ（例：`E-001` → `甲第1号証`）。
- **出力 (Outputs)**: 構造 Diff ハンク一覧、部分マージ済 Markdown、判別共用体による行単位赤/緑ビジュアル差分投影（`CanvasVisualDiffLine[]`）、引用検証レポート、置換済 Markdown。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 範囲重複・負数開始・逆転範囲・原文行数超過のハンク指定、`hunks` 内または `decisions` 内の重複 `hunkId`、未知の `hunkId` に対する決定指定。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーがどのハンクを承認/却下したか（未決定ハンクは `decisions` に含めない）。
- 出力立場に応じた `replacementMap` が `D-23` で生成済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 全ハンク `accept` 時は `proposedMarkdown` と完全一致し、全ハンク `reject` 時は `baseMarkdown` と完全一致する（往復恒等性）。
- `applyHunkDecisions` および `buildVisualDiffLines` は同一のハンク検証規則を適用する：
  - `hunks` は内部で `baseStartLine` 昇順（同値時は `baseEndLine` 昇順）へソートしてから検証する（未ソート入力でも決定論的に処理する）。
  - 負の `baseStartLine`、`baseEndLine < baseStartLine`、原文行数超過、隣接ハンク間の範囲重複（`prev.baseEndLine > curr.baseStartLine`）、`hunks` 内または `decisions` 内の重複 `hunkId`、未知 `hunkId` への決定指定はすべて `INVALID_INPUT` で拒否する。
- `buildVisualDiffLines` の投影規則：
  - `baseMarkdown === '' && hunks.length === 0` の場合は `ok([])` を返す。
  - 各ハンク間の変更なし行は `kind: 'context'`（1-indexed `baseLineNumber` 付）として出力する。
  - 各ハンクでは削除行（`kind: 'removed'`, `baseLineNumber = baseStartLine + 1 + offset`）を先、追加行（`kind: 'added'`）を後の順序で全行出力し、`decisions` 未指定ハンクには `decision: 'pending'` を付与する（削除行の欠落を防止し、UI が削除赤 `#DC2626`・追加緑 `#059669` を正確に描画できる構造を保証する）。
- 置換は単一パスで行い、置換後の文字列が再置換される多重変換事故を防ぐ。
- 存在しない ID 参照は黙殺せず `unresolvedRawRefs` へ必ず列挙する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-05`（`UnifiedIdAndBacklinkEngine`）。
- **交換境界**: 行単位 Diff から AST/段落単位 Diff アルゴリズムへ高度化する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① エディタコンポーネント内で文字列置換や差分行展開を直接行う案（削除行の描画漏れの原因）。② Wave 5 Phase 1 初版のオプショナル属性混在型 `CanvasVisualDiffLine`（`hunkId?`, `decision?`, `baseLineNumber: number | null`）案。
- **棄却理由**: ① ハンク部分マージおよび赤/緑ビジュアル差分行展開の境界条件（末尾改行・重複範囲・往復恒等性・削除行保全）は純粋ドメイン契約として単体検証すべきため `D-10` へ集約した。② Wave 5 Phase 2 監査指摘（F-02）を受け、Phase 3 にて `CanvasVisualDiffLine` を `context | removed | added` の判別共用体へ厳密化し、空 Markdown・未ソート入力・重複 `hunkId` 拒否規則を明文化した。

## 6. ステータス（Wave 5 改定）
- **現在フェーズ**: Wave 5 Phase 8（検証）完了（Phase 2 再監査 10/10 Pass・Phase 4〜8 全検証ゲート通過・実 UI 接続済）。
