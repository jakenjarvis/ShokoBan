# IF定義書: D-25 MintsSubmissionPlanner

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-25`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-output`
- **目標契約ファイル**: `src/domain/output/mintsSubmissionPlanner.contract.ts`
- **選択理由**: 裁判所電子提出（mints / TreeeS）固有の技術制約（拡張子含め厳密100文字以内ファイル名、200MB分割、400/10,000字貼付制限、多数当事者 CSV）を ZIP バイナリ生成から切り離して完全検証するため。
- **責務の要約**: mints / TreeeS 提出規約に基づき、拡張子含め厳密100文字以内リネーム、A4/A3 規格適合判定、200MB 単位バッチ分割計画、400/10,000字貼付テキスト検証、および多数当事者 CSV データを生成する。
- **非責務 (Non-Responsibilities)**:
  - ZIP バイナリ生成・ダウンロード I/O（`B-12` の責務）
  - 号証の立場別採番（`D-23` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface MintsCandidateFile {
  readonly evidenceId: string;
  readonly exhibitLabel: string;
  readonly originalTitle: string;
  readonly extension: string; // e.g. ".pdf"
  readonly sizeBytes: number;
  readonly isPasswordProtectedPdf: boolean;
  readonly pageSizeSpec?: 'A4' | 'A3' | 'other';
}

export interface MintsPlannedFile {
  readonly evidenceId: string;
  readonly safeFileName: string; // 拡張子含め厳密 <= 100文字・一意
  readonly batchIndex: number;   // 1-indexed
  readonly sizeBytes: number;
  readonly warnings: readonly string[];
}

export interface MultiPartyCsvRow {
  readonly role: 'plaintiff' | 'defendant' | 'third-party';
  readonly name: string;
  readonly postalCode: string;
  readonly address: string;
}

export interface MintsSubmissionPlanner {
  sanitizeFileName(baseName: string, extension: string, usedNames: ReadonlySet<string>): Result<string>;
  planBatchSubmission(
    files: readonly MintsCandidateFile[],
    maxBatchBytes?: number, // default: 200 * 1024 * 1024
  ): Result<{ readonly plannedFiles: readonly MintsPlannedFile[]; readonly totalBatches: number; readonly blockingErrors: readonly string[] }>;
  validatePasteText(text: string, limitKind: 'short-400' | 'long-10000'): Result<{ readonly charCount: number; readonly withinLimit: boolean; readonly remainingChars: number }>;
  buildMultiPartyCsv(rows: readonly MultiPartyCsvRow[]): Result<string>;
}
```
- **入力 (Inputs)**: 提出候補ファイル一覧、バッチ容量上限（既定 200MB）、貼付用テキスト、多数当事者レコード一覧。
- **出力 (Outputs)**: 100文字以内一意ファイル名・200MB分割計画、貼付文字数検証、CSV インジェクション対策済 CSV 文字列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 負の `sizeBytes`、空拡張子。
  - `SIZE_LIMIT_EXCEEDED`: 単一ファイルが `maxBatchBytes`（200MB）を超過。
  - `PASSWORD_PROTECTED_PDF`: パスワード保護 PDF が提出候補に含まれている場合（解除を促すエラー／ブロッキング報告）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象証跡のパスワード保護検査結果が `B-09` から供給済みであること。
- 仮名出力時は `originalTitle` / `rows` が `D-19` 適用済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 制御文字（`0x00〜0x1f`）・OS 禁止記号（`/\:*?"<>|`）を除去し、拡張子を含めて **厳密 100 文字以内** かつバッチ内で重複しない一意ファイル名を生成する。
- 各バッチの合計 `sizeBytes` は必ず `<= maxBatchBytes`（200MB）を満たす。
- `buildMultiPartyCsv` は先頭 `=`, `+`, `-`, `@` への CSV インジェクション対策エスケープと RFC 4180 引用符エスケープを徹底する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 裁判所 mints / TreeeS のファイルサイズ・文字数・CSV フォーマット仕様改定時に本部品のみ更新する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ZIP 生成アダプタ `B-12` 内でファイル名切詰めと分割ループを直接記述する案。
- **棄却理由**: 100文字境界・重複連番サフィックス・200MB境界・パスワード保護拒否・CSVインジェクション防御は純粋単体テストで境界値網羅すべきであるため独立部品化した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
