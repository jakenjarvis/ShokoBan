# IF定義書: D-08 RedactionRecipeEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-08`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-evidence`
- **目標契約ファイル**: `src/domain/evidence/redactionRecipeEngine.contract.ts`
- **選択理由**: 原本非破壊加工の妥当性検証と、「黒塗りページ＝ラスタライズ焼き込み必須／非黒塗りページ＝透明 OCR 層推奨」の二層 PDF 出力安全ポリシーを純粋論理として保証するため。
- **責務の要約**: 原本非破壊の加工レシピ（黒塗り・理由記録・赤枠・EXIF除去・A3/A4分割・複数スクショ配置）を検証し、黒塗りページのラスタライズ焼き込み必須判定・非黒塗りページの透明 OCR 層判定・証拠説明書加工サマリを生成する。
- **非責務 (Non-Responsibilities)**:
  - PDF 描画・Canvas ラスタライズ・OCR 実行（`B-09`, `B-10` の責務）
  - 原本ハッシュ管理・重複検知（`D-07` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface NormalizedRect {
  readonly pageNumber: number; // 1-indexed integer
  readonly x: number;          // 0..1
  readonly y: number;          // 0..1
  readonly width: number;      // > 0, x + width <= 1
  readonly height: number;     // > 0, y + height <= 1
}

export interface RedactionBox extends NormalizedRect {
  readonly id: string;
  readonly reason: string; // 非空必須（例: "第三者口座番号保護"）
  readonly basisLawIds?: readonly string[]; // 個別の根拠法令（例: ["個人情報保護法23条", "民訴法92条"]）
}

export interface HighlightBox extends NormalizedRect {
  readonly id: string;
  readonly label?: string;
}

export interface ArrowOverlay {
  readonly id: string;
  readonly pageNumber: number; // 1..totalPages
  readonly x1: number; // 0..1
  readonly y1: number; // 0..1
  readonly x2: number; // 0..1
  readonly y2: number; // 0..1 (x1 !== x2 || y1 !== y2)
  readonly colorHex?: string; // 既定 '#dc2626'
  readonly label?: string;
}

export interface TextAnnotationOverlay {
  readonly id: string;
  readonly pageNumber: number; // 1..totalPages
  readonly x: number; // 0..1
  readonly y: number; // 0..1
  readonly text: string; // 非空必須
  readonly colorHex?: string; // 既定 '#1d4ed8'
}

export interface NonDestructiveRecipe {
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowOverlay[];
  readonly annotations?: readonly TextAnnotationOverlay[];
  readonly stripExifOnExport: boolean;
  readonly layoutMode: 'original' | 'a4-sequential-recommended' | 'a4-split' | 'a3-merge' | 'combined-reference-with-warning';
}

export interface PageProcessingPlan {
  readonly pageNumber: number;
  readonly mode: PageProcessingMode; // 00-common-contracts.md 共通型
  readonly redactionCount: number;
  readonly highlightCount: number;
  readonly arrowCount?: number;
  readonly annotationCount?: number;
}

export interface RedactionRecipeEngine {
  validateRecipe(recipe: NonDestructiveRecipe, totalPages: number): Result<NonDestructiveRecipe>;
  planPageProcessingModes(recipe: NonDestructiveRecipe, totalPages: number): Result<readonly PageProcessingPlan[]>;
  summarizeForEvidenceDescription(recipe: NonDestructiveRecipe): Result<{
    readonly summaryText: string;
    readonly warnings: readonly string[];
    readonly redactionDetails: readonly EvidenceRedactionSummaryItem[];
  }>;
}
```
- **入力 (Inputs)**: 非破壊加工レシピ、対象文書の総ページ数。
- **出力 (Outputs)**: 検証済レシピ、ページ単位の二層 PDF 処理計画、証拠説明書用加工サマリ（個別黒塗り理由・根拠法令詳細を含む、0 件時は空配列 `[]`）および警告一覧。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 座標範囲外（`[0,1]` 超過、幅/高さ ≦ 0）、`pageNumber < 1` または `> totalPages` または非整数、黒塗り理由の空白/欠落、`basisLawIds` 内の空白要素、`arrows` の空 `id`・退化矢印（`x1 === x2 && y1 === y2`）・不正 `colorHex`（`/^#[0-9a-fA-F]{6}$/` 違反）、`annotations` の空 `id`・空白のみまたは 200 文字超過 `text`・不正 `colorHex`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象証跡の総ページ数が `B-09` 等から確定済みであること。
- ユーザーが提出用加工を行うか原本そのまま出力するかを選択したこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 黒塗り矩形が 1 箇所以上存在するページは例外なく `rasterize-burn-in-no-text-layer` を強制する（下層テキスト層の物理除去を契約で保証）。
- 黒塗り矩形が存在しないページは `preserve-with-transparent-ocr-layer` を割り当てる。
- `basisLawIds` が指定された場合、すべての要素がトリム後非空であることを検証し、`summarizeForEvidenceDescription` でページ番号・個別理由・根拠法令を欠落なく `redactionDetails`（黒塗り 0 件時は空配列 `[]`）として返す。
- **矢印・テキスト注釈の不変条件（Rev.2・`REQ-126`）**:
  - `arrows` 指定時：各要素の `id` 非空、`pageNumber` は `1..totalPages` の整数、`x1/y1/x2/y2` はすべて `[0, 1]` の有限数値、始点と終点が同一点（`x1 === x2 && y1 === y2`）の退化矢印は `INVALID_INPUT`、`colorHex` 指定時は `/^#[0-9a-fA-F]{6}$/` 必須。
  - `annotations` 指定時：各要素の `id` 非空、`pageNumber` は `1..totalPages` の整数、`x/y` は `[0, 1]` の有限数値、`text` はトリム後非空必須（最大 200 文字）、`colorHex` 指定時は `/^#[0-9a-fA-F]{6}$/` 必須。
  - `planPageProcessingModes` は矢印・注釈のみのページでは黒塗り強制（`rasterize-burn-in-no-text-layer`）を発動せず `arrowCount` / `annotationCount` を計上する（黒塗り 1 件以上あるページのみ `rasterize-burn-in-no-text-layer`）。
  - `summarizeForEvidenceDescription` は矢印件数・テキスト注釈件数も `summaryText` へ明記する。
- `combined-reference-with-warning`（複数スクショ参考結合）選択時は、無加工 A4 連続配置を標準推奨とする警告文および証拠説明書別記文言を必ず生成する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型 `00-common-contracts.md`）。
- **交換境界**: 裁判所提出加工要件拡張時に交換・追加する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 黒塗り焼き込み判定や矢印/注釈の座標検証を `B-09`/`B-10` や React UI 内の `if` 文へ閉じ込める案。
- **棄却理由**: 非破壊加工レシピの妥当性と二層 PDF 出力ポリシーは純粋ドメイン不変条件であり、描画ライブラリから切り離して 100% 検証するため `D-08` へ集約した。
- **v1.6 Rev.2 Phase 1 改定（REQ-126）**: 初期承認計画の非破壊加工（赤枠に加え矢印・テキスト注釈・黒塗り根拠法令の UI＋PDF 反映）を契約化するため、`ArrowOverlay` / `TextAnnotationOverlay` をオプショナル後方互換フィールドとして追加起草。

- **v1.6 Rev.2 Phase 3 リファクタリング記録（F-07 解消）**: §2.1 想定内エラー表へ `arrows` / `annotations` の退化矢印・200 文字上限・`#RRGGBB` 検証を同期した。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
