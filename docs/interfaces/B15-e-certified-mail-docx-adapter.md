# IF定義書: B-15 ECertifiedMailDocxAdapter

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-15`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/eCertifiedMailDocxAdapter.contract.ts`
- **選択理由**: 日本郵便「e内容証明（電子内容証明サービス）」提出用の Word 形式（`.docx`・OOXML）アーカイブ生成境界（`jszip` による XML パッケージ構築・twips 単位余白/用紙方向・縦書き `tbRl` 指定・XML エスケープ）を、規格適合計算ロジック（`D-24`）および PDF/Excel/mints ZIP 出力アダプタ（`B-10`〜`B-12`）から独立分離するため。
- **責務の要約**: `D-24` で規格適合が確認された `ECertifiedMailDocumentPlan` を入力とし、A4 縦/横・余白（mm→twips）・フォントサイズ（pt→half-point）・縦書き指定・XML エスケープを満たす有効な OOXML `.docx` バイナリを生成する。
- **非責務 (Non-Responsibilities)**:
  - e内容証明の枚数上限・余白・フォント・JIS 文字・禁止構造の規格判定（`D-24` の責務）
  - 仮名化置換・ブラウザダウンロード実行・進捗バー通知（`D-19` / `O-06` / `O-05` / UI の責務）
  - 書面内容証明（20字×26行）や裁判所提出 PDF/mints ZIP の生成（`B-10`, `B-12` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
import type { Result } from '../../domain/common/contracts';
import type { ECertifiedMailDocumentPlan } from '../../domain/output/certifiedMailFormatter.contract';

export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const;

export interface ECertifiedMailDocxOutput {
  readonly fileName: string;
  readonly docxBytes: Uint8Array;
  readonly mimeType: typeof DOCX_MIME_TYPE;
  readonly estimatedPages: number;
}

export interface ECertifiedMailDocxAdapter {
  generateDocx(input: {
    readonly plan: ECertifiedMailDocumentPlan;
    readonly fileNameBase?: string;
  }): Promise<Result<ECertifiedMailDocxOutput>>;
}
```
- **入力 (Inputs)**: `D-24.evaluateECertifiedMail` が返却した規格適合済 `ECertifiedMailDocumentPlan` および任意のファイル名ベース（拡張子なし可）。
- **出力 (Outputs)**: 安全な `.docx` ファイル名・有効な OOXML ZIP バイト列（`docxBytes`）・MIME タイプ・推定枚数。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 非オブジェクト `input` / `plan`、`plan.paragraphs` が空または非配列、ページ寸法（`pageWidthMm`/`pageHeightMm`）またはフォントサイズ（`fontSizePt`）が非正/非有限、あるいは余白（`marginsMm`）が非オブジェクト・負数・非有限。
  - `INVARIANT_VIOLATION`: `plan.compliant !== true` または `plan.estimatedPages > 5` の規格違反計画が渡された場合（日本郵便不受理となる文書を防御的に書出拒否）。
  - `EXTERNAL_IO_ERROR`: ZIP/OOXML 生成ライブラリ障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名出力時は呼び出し元（`O-06`）で事前に `D-19` を適用したうえで `D-24.evaluateECertifiedMail` を通して `plan` を生成していること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- **規格違反の防御的書出拒否**: `plan.compliant !== true` または `plan.estimatedPages > 5` の場合は `.docx` を生成せず必ず `INVARIANT_VIOLATION` を返す。
- **有効な OOXML 最小構造**: 生成する ZIP バイト列（先頭マジック `PK\x03\x04`）は `[Content_Types].xml`・`_rels/.rels`・`word/_rels/document.xml.rels`・`word/styles.xml`・`word/document.xml` の必須 5 ファイルを必ず含む。
- **正確な用紙・余白・文字方向・フォント変換**:
  - 単位変換: `mmToTwips(mm) = Math.round(mm * (1440 / 25.4))`、`ptToHalfPoints(pt) = Math.round(pt * 2)`。
  - `a4-portrait-horizontal`: `<w:pgSz w:w="11906" w:h="16838"/>`（縦置き・横書き）。
  - `a4-landscape-vertical`: `<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>` および `<w:textDirection w:val="tbRl"/>`（横置き・縦書き）。
  - `<w:pgMar>` に `plan.marginsMm` の 4 辺を twips で正確に設定する。
  - 全段落の `<w:rPr>` および `word/styles.xml` に `<w:rFonts w:ascii="MS Mincho" w:eastAsia="ＭＳ 明朝" w:hAnsi="MS Mincho"/>` と `<w:sz w:val="..."/>` / `<w:szCs w:val="..."/>` を設定する。
- **XML インジェクション＆禁止要素の構造的排除**:
  - 全段落文字列の `&` / `<` / `>` / `"` / `'` を厳密 XML エスケープする。
  - 生成する `word/document.xml` に `<w:drawing>`・`<w:pict>`・`<w:tbl>` 等の画像/図形/表要素を一切含めない。
- **安全なファイル名正規化**: `fileNameBase` からパス区切り（`/`・`\`）・`..`・制御文字・ファイルシステム禁止文字を除去し、空になった場合は `'e-certified-mail'` を採用したうえで末尾に `.docx`（重複拡張子回避）を付与する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-24`（型契約）。外部ライブラリ: `jszip`。
- **交換境界**: 将来的に専用 OOXML ライブラリ（`docx` 等）へ差し替える、または日本郵便 e内容証明が新フォーマット（PDF/A 電子署名等）を追加する際に本アダプタのみを交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 既存の `B-10 CourtPdfExportAdapter` や `B-12 MintsZipExportAdapter` へ `.docx` 生成メソッドを同居させる案。② `.docx` を生成せず HTML や `.txt` ダウンロードのみで済ませる案。
- **棄却理由**: ① 1 外部技術/出力規格＝1 境界アダプタ原則に反し変更理由が混ざるため `B-15` として独立分離した。② 日本郵便 e内容証明（Web ゆうびん）は Word（`.docx` 等）形式アップロードを公式要件としており、ブラウザ内で依存追加ゼロ（既存 `jszip` 利用）のまま有効な OOXML `.docx` を直接生成できるため実務完結性を優先した。

## 6. ステータス（v1.4 新規）
- **現在フェーズ**: v1.4 Phase 3（IFリファクタリング・F-02 反映済・Phase 2 再監査対象）。
