# IF定義書: D-15 ImmutableAuditTrailEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-15`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-timeline`
- **目標契約ファイル**: `src/domain/timeline/immutableAuditTrailEngine.contract.ts`
- **選択理由**: 出来事（`EVT-`）・メモの事後改ざん反論に対する証明力を支える「イミュータブル追記専用編集差分履歴」の整合性を独立保証するため。
- **責務の要約**: 出来事（`EVT-`）およびメモの作成・追記・修正に対するイミュータブル編集差分監査履歴（`auditHistory[]`）を追記・検証し、経緯書添付用の変更履歴サマリを生成する。
- **非責務 (Non-Responsibilities)**:
  - 時刻の暗黙取得（編集時刻は必ず注入）
  - 永続化・暗号化（`B-01`, `O-03`, `O-07` の責務）
  - 時系列順序計算・LexoRank（`D-14` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface AuditFieldDiff {
  readonly field: string;
  readonly beforeValue: string | null;
  readonly afterValue: string | null;
}

export interface ImmutableAuditEntry {
  readonly revision: number; // 1-indexed monotonic
  readonly action: 'create' | 'append-note' | 'edit-fact';
  readonly editedAtIso: string;
  readonly reason: string;
  readonly diffs: readonly AuditFieldDiff[];
  readonly entryHashSha256: string;
  readonly prevEntryHashSha256: string | null; // ハッシュ連鎖
}

export interface ImmutableAuditTrailEngine {
  createInitialEntry(input: {
    readonly initialFields: Readonly<Record<string, string | null>>;
    readonly createdAtIso: string;
    readonly reason?: string;
  }): Result<ImmutableAuditEntry>;
  appendAuditEntry(input: {
    readonly existingTrail: readonly ImmutableAuditEntry[];
    readonly action: 'append-note' | 'edit-fact';
    readonly beforeFields: Readonly<Record<string, string | null>>;
    readonly afterFields: Readonly<Record<string, string | null>>;
    readonly editedAtIso: string;
    readonly reason: string;
  }): Result<readonly ImmutableAuditEntry[]>;
  verifyTrailIntegrity(trail: readonly ImmutableAuditEntry[]): Result<{ readonly valid: boolean; readonly brokenAtRevision: number | null }>;
  formatSummaryForBrief(trail: readonly ImmutableAuditEntry[]): Result<string>;
}
```
- **入力 (Inputs)**: 既存監査履歴配列、変更前後フィールドマップ、編集種別、編集理由、注入 ISO 時刻。
- **出力 (Outputs)**: 新エントリを末尾追記した新配列（元配列は非破壊）、ハッシュ連鎖整合結果、経緯書用サマリ文字列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空の編集理由（`edit-fact` 時）、不正 ISO 時刻、変更差分ゼロでの追記試行。
  - `INVARIANT_VIOLATION`: 既存履歴の `revision` 欠番/非単調、時系列逆転（`editedAtIso < prev.editedAtIso`）、`prevEntryHashSha256` 連鎖破損。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーが出来事またはメモの編集を確定したこと。
- 現在時刻が `ClockPort` から注入されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 過去の監査エントリの削除・上書きを禁止し、必ず `prevEntryHashSha256` を含むハッシュ連鎖で末尾追記する。
- 初回作成日時（`revision === 1`）と後続の追記・修正差分を完全に分離保持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（エントリ連鎖ハッシュ算出）。
- **交換境界**: RFC 3161 外部タイムスタンプトークンを監査エントリへ結合する場合に拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 単純な配列追記のみでハッシュ連鎖検証を持たない案。
- **棄却理由**: 裁判実務で「後から書き換えたのではないか」という反論に対抗するには、追記専用かつ改ざん検知可能なハッシュ連鎖を契約として固定する必要があるため。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
