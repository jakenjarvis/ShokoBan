# IF定義書: D-06 VaultSearchIndexEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-06`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-search`
- **目標契約ファイル**: `src/domain/search/vaultSearchIndexEngine.contract.ts`
- **選択理由**: 暗号化金庫の解錠中のみ RAM 上に展開される横断検索インデックスと、仮名モード時の実名非露出フィルタリングを外部 I/O なしで決定論的に検証するため。
- **責務の要約**: メモリ上の復号データから横断検索インデックスを構築し、全11種 ID（`CTX-` 含む）・サブアンカー・本文キーワードによる即時検索と仮名モード時の検索結果保護を行う。
- **非責務 (Non-Responsibilities)**:
  - 検索インデックスの IndexedDB / クラウド永続化（平文漏洩防止のため禁止）
  - モーダル UI・ショートカットキー（`Cmd/Ctrl+K`）捕捉（UI 層の責務）
  - 仮名置換辞書そのものの合成（`D-19` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface SearchableDocument {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly caseId: string;
  readonly title: string;
  readonly bodyText: string;
  readonly tags: readonly string[];
  readonly softDeleted: boolean;
}

export interface VaultSearchIndex {
  readonly caseId: string;
  readonly indexMode: NameDisplayMode;
  readonly documents: readonly SearchableDocument[];
}

export interface SearchQueryOptions {
  readonly query: string;
  readonly includeSoftDeleted?: boolean;
  readonly filterKinds?: readonly EntityKind[];
  readonly limit?: number; // default: 50, max: 200
}

export interface SearchHit {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly displayTitle: string;
  readonly snippet: string;
  readonly score: number;
  readonly matchedExactId: boolean;
}

export type WorkspaceSectionId =
  | 'evidence'
  | 'timeline'
  | 'graph'
  | 'payments'
  | 'ai-law'
  | 'output'
  | 'library';

export type WorkspaceSubTabId =
  | 'originals'
  | 'documents'
  | 'chats'
  | 'timeline'
  | 'contexts'
  | 'deadlines'
  | 'actors'
  | 'claims'
  | 'agreements'
  | 'transactions'
  | 'laws';

export interface SearchFocusRoute {
  readonly section: WorkspaceSectionId;
  readonly subTab: WorkspaceSubTabId;
  readonly entityKind: EntityKind;
  readonly entityId: string;
}

export interface VaultSearchIndexEngine {
  buildSearchIndex(
    caseId: string,
    indexMode: NameDisplayMode,
    documents: readonly SearchableDocument[],
  ): Result<VaultSearchIndex>;
  querySearchIndex(index: VaultSearchIndex, options: SearchQueryOptions): Result<readonly SearchHit[]>;
  resolveFocusRoute(
    hit: Pick<SearchHit, 'id' | 'entityKind'>,
  ): Result<SearchFocusRoute>;
}
```
- **入力 (Inputs)**: 対象事案 ID、インデックス種別（`real-name` / `pseudonym`）、単一表現の `SearchableDocument[]`、検索オプション（クエリ・件数上限・種別フィルタ）、またはフォーカス遷移先を解決したい `SearchHit` 識別情報。
- **出力 (Outputs)**: スコア降順・同率時 `id` 昇順の決定論的 `SearchHit[]`、または遷移先ワークスペース領域・サブタブ・トリム済対象 ID を表す `SearchFocusRoute`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: `limit <= 0` または `limit > 200`、空 `caseId`、別 `caseId` のドキュメント混入、`resolveFocusRoute` へのトリム後空 `id` または未知の `entityKind`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 金庫が解錠中であり、ロック時にインデックス参照を即時破棄すること。
- ライブ仮名モード ON 時は、呼び出し元オーケストレータ（`O-02`）が事前に `D-19` で全テキストを仮名化したドキュメントのみで `indexMode: 'pseudonym'` のインデックスを構築し、そちらだけを検索対象に選ぶこと（実名テキスト自体を検索インデックスへ渡さない）。
- 全 11 種エンティティ（`evidence` / `document` / `message` / `agreement` / `transaction` / `event` / `context` / `claim` / `actor` / `law` / `deadline`）が検索対象ドキュメントとして供給されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- インデックス内に別 `caseId` のドキュメントが 1 件でも含まれる場合は `INVALID_INPUT` で拒否し、事案横断混入を防止する。
- ID 完全一致を最優先スコアとし、全角/半角・大文字/小文字の NFKC 正規化を適用する。同スコア時は `id` 昇順で決定論的にソートする。
- 空クエリまたは空白のみの場合はエラーにせず空配列 `[]` を返す。
- `resolveFocusRoute` は `entityId = hit.id.trim()` を検証し、空文字列または未知の `entityKind` を `INVALID_INPUT` で拒否する。有効な全 11 種 `EntityKind` は以下の固定写像表に従い決定論的に `SearchFocusRoute` を返す（DOM 遷移や React 状態更新自体は持たない）：

| `entityKind` | `section` (`WorkspaceSectionId`) | `subTab` (`WorkspaceSubTabId`) |
| :--- | :--- | :--- |
| `'evidence'` | `'evidence'` | `'originals'` |
| `'document'` | `'evidence'` | `'documents'` |
| `'message'` | `'evidence'` | `'chats'` |
| `'event'` | `'timeline'` | `'timeline'` |
| `'context'` | `'timeline'` | `'contexts'` |
| `'deadline'` | `'timeline'` | `'deadlines'` |
| `'actor'` | `'timeline'` | `'actors'` |
| `'claim'` | `'graph'` | `'claims'` |
| `'agreement'` | `'payments'` | `'agreements'` |
| `'transaction'` | `'payments'` | `'transactions'` |
| `'law'` | `'ai-law'` | `'laws'` |

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型のみ）。
- **交換境界**: 検索方式を部分一致から転置インデックス・バイグラム等へ高度化する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `AppShell.tsx` 内の `useMemo` に検索ロジック・遷移先分岐を直接埋め込む旧構成（`AGR`/`CLM`/`DDL` 漏れおよび選択遷移未実装の原因）。② Phase 1 初版の `SearchableDocument` へ実名と仮名の二重フィールドを持ち `livePseudonymMode: boolean` で分岐する案。③ Wave 5 Phase 1 初版の `SearchFocusRoute.subTab: string`（自由文字列）案。
- **棄却理由**: Phase 2 監査により `livePseudonymMode` の分岐は外部 UI コンテキストの漏洩であると判明したため `indexMode` 分離構造を採用した。さらに Wave 5 Phase 2 監査指摘（F-01）を受け、Phase 3 にて `WorkspaceSubTabId` 閉ユニオン・全 10 種写像表・`hit.id.trim()` 正規化を明文化し、不正なサブタブ名と解釈揺れを型・契約レベルで排除した。v1.9（REQ-151）では第 11 種エンティティ `'context'` (`CTX-`) を `timeline > contexts`（前提・背景帯）へ写像追加した。

## 6. ステータス（v1.9 改定）
- **現在フェーズ**: v1.9 Phase 1（IF設計完了・Phase 2 監査待ち）。
