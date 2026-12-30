# IF定義書: B-12 MintsZipExportAdapter

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-12`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/mintsZipExportAdapter.contract.ts`
- **選択理由**: mints / TreeeS 提出用の 200MB 分割 ZIP アーカイブ生成ライブラリ（`jszip` 等）境界を、分割計画ロジック（`D-25`）および PDF/Excel 出力から分離するため。
- **責務の要約**: mints/TreeeS 分割計画に基づき、メタデータ除去・100文字以内リネーム・多数当事者 CSV 同梱済の 200MB 分割 ZIP バイナリを生成する。
- **非責務 (Non-Responsibilities)**:
  - 100文字リネーム規則・200MB 分割判定・CSV インジェクション防御計算（`D-25` の責務）
  - 号証採番（`D-23` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface MintsZipEntryInput {
  readonly batchIndex: number;
  readonly safeFileName: string; // D-25検証済 <= 100文字
  readonly bytes: Uint8Array;
}

export interface MintsZipBatchOutput {
  readonly batchIndex: number;
  readonly archiveFileName: string;
  readonly zipBytes: Uint8Array;
  readonly entryCount: number;
}

export interface MintsZipExportAdapter {
  generateBatchZips(input: {
    readonly entries: readonly MintsZipEntryInput[];
    readonly manifestText: string;
    readonly multiPartyCsvText?: string;
    readonly maxBatchBytes?: number; // default: 200 * 1024 * 1024
  }): Promise<Result<readonly MintsZipBatchOutput[]>>;
}
```
- **入力 (Inputs)**: `D-25` で計画済のエントリ一覧、証拠説明書マニフェストテキスト、任意多数当事者 CSV。
- **出力 (Outputs)**: バッチごとの有効 ZIP バイナリ配列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: エントリ空、`safeFileName` に `/`・`..`・100文字超過を含む。
  - `SIZE_LIMIT_EXCEEDED`: 生成後の単一バッチ ZIP が `maxBatchBytes` を超過。
  - `EXTERNAL_IO_ERROR`: ZIP 圧縮障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象ファイルがパスワード保護 PDF でないことが `D-25` / `B-09` で確認済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 各エントリファイル名は防御的再検証としてパス区切り文字禁止・100文字以内を確認し、Zip Slip を構造的に防止する。
- バッチ番号順に決定論的ソートして ZIP を構築し、不要な OS 固有ファイル（`__MACOSX` 等）を混入させない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-25`（型契約）。
- **交換境界**: ZIP 圧縮ライブラリ（`jszip` から `fflate` ストリーミング圧縮等）へ置換する際に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 全ファイルを 1 つの巨大 ZIP にまとめて 200MB 制限超過を利用者任せにする案。
- **棄却理由**: mints 提出時の 200MB 上限エラーを防ぐため、`batchIndex` ごとの分割 ZIP 生成を契約必須とした。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
