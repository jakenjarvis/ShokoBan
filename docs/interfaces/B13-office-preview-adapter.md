# IF定義書: B-13 OfficePreviewAdapter

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-13`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/officePreviewAdapter.contract.ts`
- **選択理由**: Word（`.docx`）/ Excel（`.xlsx`）のローカルチェックアウト運用を補完するブラウザ内読取専用プレビュー抽出境界を隔離するため。
- **責務の要約**: Word（`.docx`）/ Excel（`.xlsx`）バイナリからブラウザ内読取専用プレビュー用のテキスト・シート構造を安全に抽出する。
- **非責務 (Non-Responsibilities)**:
  - Office ファイルの書換・保存・チェックイン版管理（`D-09` の責務）
  - HTML 文字列の生描画（`dangerouslySetInnerHTML` 禁止、純粋テキスト/構造化テーブルのみ返却）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface OfficeSheetPreview {
  readonly sheetName: string;
  readonly rows: readonly (readonly string[])[];
}

export type OfficePreviewResult =
  | { readonly kind: 'docx'; readonly paragraphs: readonly string[]; readonly truncated: boolean }
  | { readonly kind: 'xlsx'; readonly sheets: readonly OfficeSheetPreview[]; readonly truncated: boolean };

export interface OfficePreviewAdapter {
  extractReadOnlyPreview(
    fileBytes: Uint8Array,
    kind: 'docx' | 'xlsx',
    options?: { readonly maxCells?: number; readonly maxChars?: number },
  ): Promise<Result<OfficePreviewResult>>;
}
```
- **入力 (Inputs)**: `.docx` / `.xlsx` バイト列、種別、プレビュー表示上限（DoS 防止用）。
- **出力 (Outputs)**: 判別共用体 `OfficePreviewResult`（`.docx` 段落テキスト配列または `.xlsx` シート別2次元文字列配列）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空バイト列、サイズ上限超過（例：50MB超）。
  - `UNSUPPORTED_FORMAT`: 不正な OOXML/ZIP 構造、暗号化 Office ファイル。
  - `EXTERNAL_IO_ERROR`: パース障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象文書（`DOC-`）が復号済バイト列として渡され、ライブ仮名モード時は表示前に `D-19` で置換されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 生 HTML ではなくプレーンテキスト／セル文字列配列のみを返し、XSS 経路を完全に遮断する。
- 巨大シート（Zip Bomb / 100万行シート）でブラウザメモリが枯渇しないよう `maxCells` / `maxChars` 上限で安全に打ち切り `truncated: true` を返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型のみ）。
- **交換境界**: Office パーサーライブラリ（`mammoth` / `xlsx` / `jszip` XML 直接抽出等）を差し替える際に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `mammoth.convertToHtml` の出力を `dangerouslySetInnerHTML` で描画する案。② Phase 1 初版のオプショナル `paragraphs? / sheets?` 並列案。
- **棄却理由**: 憲法により `dangerouslySetInnerHTML` は全面禁止である。さらに Phase 2 監査で `kind: 'docx'` と `sheets` の矛盾組合せを排除するため、判別共用体 `OfficePreviewResult` へリファクタリングした。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
