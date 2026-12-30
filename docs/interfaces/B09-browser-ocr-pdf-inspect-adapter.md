# IF定義書: B-09 BrowserOcrAndPdfInspectAdapter (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-09`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-media`
- **目標契約ファイル**: `src/adapters/media/browserOcrAndPdfInspectAdapter.contract.ts`
- **選択理由**: パスワード保護 PDF 暗号化辞書検査・ブラウザ完結 OCR・黒塗り/赤枠/矢印/テキスト注釈ページ用画像/PDF ラスタライズというブラウザバイナリ/Canvas/WASM 境界を一元隔離するため。
- **責務の要約**: ブラウザ完結の OCR テキスト抽出、PDF バイナリのパスワード保護暗号化辞書検査、および黒塗り・赤枠・矢印（`ArrowOverlay`）・テキスト注釈（`TextAnnotationOverlay`）ページ用の画像/PDF ラスタライズ変換を実行する。
- **非責務 (Non-Responsibilities)**:
  - 原本ファイル自体の改変（入力バイト列は読取専用）
  - 黒塗りレシピ妥当性検証・二層 PDF モード判定（`D-08` の責務）
  - 提出用 PDF ファイル組み立て（`B-10` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface PdfInspectionResult {
  readonly isPasswordProtected: boolean;
  readonly pageCount: number;
  readonly hasEmbeddedTextLayer: boolean;
}

export interface OcrExtractedBlock {
  readonly pageNumber: number;
  readonly text: string;
  readonly confidence: number; // 0..1
  readonly lowConfidence: boolean; // < 0.7
}

export interface RasterizedPngResult {
  readonly pngBytes: Uint8Array;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface TextSheetRasterizeInput {
  readonly heading: string;
  readonly subHeading?: string;
  readonly lines: readonly string[];
  readonly dpi?: number; // default: 150 (72..600)
  readonly maxLinesPerPage?: number; // default: 48 (10..80)
}

export interface EvidencePageLayoutRasterizeInput {
  readonly sourceBytes: Uint8Array;
  readonly mimeType: string;
  readonly pageNumber: number;
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowOverlay[];
  readonly annotations?: readonly TextAnnotationOverlay[];
  readonly exhibitStampLabel?: string; // トリム後 80文字以内
  readonly dpi?: number; // default: 200 (72..600)
  readonly paperSize?: PaperSizeSpec; // default: 'original' ('original' | 'A4' | 'A3')
  readonly layoutMode?: NonDestructiveRecipe['layoutMode']; // default: 'original'
}

export interface SvgRasterizeInput {
  readonly svgMarkup: string; // 非空・<svg を含み <script/イベントハンドラ/javascript: を含まないこと
  readonly widthPx: number;   // 64..4096 の整数
  readonly heightPx: number;  // 64..4096 の整数
  readonly backgroundHex?: string; // 既定: '#FFFFFF' (#RRGGBB 形式)
}

export interface PdfPageRenderInput {
  readonly pdfBytes: Uint8Array;
  readonly pageNumber: number; // 1-indexed integer
  readonly dpi?: number;       // default: 150 (72..600)
}

export type StitchableImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface StitchImageItemInput {
  readonly sourceBytes: Uint8Array;
  readonly mimeType: StitchableImageMimeType;
  readonly redactions: readonly RedactionBox[]; // pageNumber === 1 のみ適用
  readonly highlights: readonly HighlightBox[]; // pageNumber === 1 のみ適用
  readonly arrows?: readonly ArrowOverlay[];    // pageNumber === 1 のみ適用
  readonly annotations?: readonly TextAnnotationOverlay[]; // pageNumber === 1 のみ適用
}

export interface StitchImagesLayoutInput {
  readonly items: readonly StitchImageItemInput[]; // 1..32 items
  readonly warningHeaderText: string;              // 非空（参考結合警告ヘッダ）
  readonly exhibitStampLabel?: string;             // トリム後 80文字以内
  readonly paperSize?: 'A4' | 'A3';                // default: 'A4'
  readonly dpi?: number;                           // default: 150 (72..600 の整数)
}

export interface PdfPageRendererPort {
  renderPageToPng(input: {
    readonly pdfBytes: Uint8Array;
    readonly pageNumber: number;
    readonly dpi: number;
  }): Promise<RasterizedPngResult>;
}

export interface PdfTextExtractorPort {
  extractPagesText(pdfBytes: Uint8Array): Promise<readonly { readonly pageNumber: number; readonly text: string }[]>;
}

export interface LocalImageOcrPort {
  recognizeImage(
    imageBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<{ readonly text: string; readonly confidence: number }>;
}

export interface ImageStitcherPort {
  stitchImagesToPages(input: {
    readonly items: readonly StitchImageItemInput[];
    readonly warningHeaderText: string;
    readonly exhibitStampLabel?: string;
    readonly paperSize: 'A4' | 'A3';
    readonly dpi: number;
  }): Promise<readonly RasterizedPngResult[]>;
}

export interface BrowserOcrAndPdfInspectAdapterDeps {
  readonly ocrRunner?: LocalOcrRunnerPort;
  readonly pdfPageRenderer?: PdfPageRendererPort;
  readonly pdfTextExtractor?: PdfTextExtractorPort;
  readonly localImageOcr?: LocalImageOcrPort;
  readonly rasterizer?: PageRasterizerPort;
  readonly imageStitcher?: ImageStitcherPort;
  readonly textSheetRasterizer?: TextSheetRasterizerPort;
  readonly svgRasterizer?: SvgRasterizerPort;
}

export interface BrowserOcrAndPdfInspectAdapter {
  inspectPdf(pdfBytes: Uint8Array): Promise<Result<PdfInspectionResult>>;
  extractOcrText(
    sourceBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<Result<readonly OcrExtractedBlock[]>>;
  renderPdfPagePreview(
    input: PdfPageRenderInput,
  ): Promise<Result<RasterizedPngResult>>;
  rasterizePageWithRedactions(input: {
    readonly sourceBytes: Uint8Array;
    readonly mimeType: string;
    readonly pageNumber: number;
    readonly redactions: readonly RedactionBox[];
    readonly highlights: readonly HighlightBox[];
    readonly arrows?: readonly ArrowOverlay[];
    readonly annotations?: readonly TextAnnotationOverlay[];
    readonly exhibitStampLabel?: string; // トリム後 80文字以内
    readonly dpi?: number; // default: 200 (72..600)
    readonly paperSize?: PaperSizeSpec; // default: 'original'
  }): Promise<Result<RasterizedPngResult>>;
  rasterizePageWithLayout(
    input: EvidencePageLayoutRasterizeInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  stitchImagesWithLayout(
    input: StitchImagesLayoutInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  rasterizeTextSheetToPng(
    input: TextSheetRasterizeInput,
  ): Promise<Result<RasterizedPngResult>>;
  rasterizeTextSheetToPages(
    input: TextSheetRasterizeInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  rasterizeSvgToPng(
    input: SvgRasterizeInput,
  ): Promise<Result<RasterizedPngResult>>;
}
```
- **入力 (Inputs)**: PDF/画像バイト列、MIME タイプ、対象ページ番号、検証済黒塗り/赤枠配列、任意号証スタンプ文字列（トリム後 80 文字以内）、DPI（72〜600 の整数）、用紙サイズ指定（`PaperSizeSpec`）、レイアウトモード（`a4-split` / `a3-merge` / `combined-reference-with-warning` 等）、複数スクショ連結入力（`StitchImagesLayoutInput`）、日本語 A4 サマリシート見出し・行配列・1ページ最大行数（`10..80`）、組織図/相関図 SVG マークアップと出力解像度、および境界注入ポート群（`BrowserOcrAndPdfInspectAdapterDeps`）。
- **出力 (Outputs)**: PDF 検査結果（パスワード保護有無・実ページ数・埋込テキスト層有無）、ページ別 OCR 抽出テキスト（低確信度フラグ付）、PDF プレビュー PNG、黒塗り焼き込み済（画像/PDF 両対応）・A4/A3 正規化済・縦長 A4 分割済・複数スクショ連結済・複数ページ分割済日本語シート・SVG 図のラスタ PNG バイト列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空バイト列、非対応 MIME タイプ、`pageNumber` 非整数または `< 1` または対象 PDF 総ページ数超過、DPI 非整数/`NaN`/範囲外（`72..600` 外）、`maxLinesPerPage` 範囲外（`10..80` 外）、空 `heading` / 空 `warningHeaderText`、`items` 空配列または 32 件超過、各 `StitchImageItemInput` の空バイト列または非対応 `mimeType`（画像 3 種以外）、`exhibitStampLabel` が 80 文字超過、空/不正 SVG マークアップ、禁止トークン（`<script` / `javascript:` / `on*=`）を含む SVG、`widthPx`/`heightPx` 範囲外（`64..4096` 外）、不正 `backgroundHex`。
  - `PASSWORD_PROTECTED_PDF`: パスワード保護 PDF のプレビュー描画・OCR テキスト抽出・ラスタライズ試行。
  - `SIZE_LIMIT_EXCEEDED`: `layoutMode === 'a4-split'` または `stitchImagesWithLayout` の分割結果が上限 32 ページを超過した場合。
  - `UNSUPPORTED_FORMAT` / `EXTERNAL_IO_ERROR`: 破損 PDF/画像、Canvas/OCR/PDF レンダラランタイム障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 黒塗りレシピが事前に `D-08` で検証済みであること。
- SVG 図のラベルは実名/仮名モードに応じて `D-19` で事前変換済みであること。
- OCR/ラスタライズ中の進捗表示が `O-05` で管理されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `inspectPdf` は PDF ヘッダ・`/Encrypt` 辞書・実ページ数（圧縮オブジェクトストリーム含む PDF は `pdf-lib` / `pdfjs-dist` 解析により正確に計数）・埋込テキスト層有無を検査し、パスワード保護 PDF を誤って通常 PDF と判定しない。
- `extractOcrText` は完全にブラウザ端末内で完結し、原本バイナリを外部 AI サーバー等へ一切送信せず、`onProgress` 指定時は `0..100` の範囲で単調非減少の整数進捗を通知する：
  - `application/pdf` の場合：パスワード保護 PDF は `PASSWORD_PROTECTED_PDF` で拒否し、通常 PDF は `pdfTextExtractor`（既定実装 `pdfjs-dist` `getTextContent()` による `FlateDecode`・日本語 CMap 対応抽出）を優先実行してページ単位（`pageNumber: 1..pageCount`）のテキストを得る。埋込テキストが空のスキャン PDF ページについては、①`pdfPageRenderer` と `localImageOcr` の双方が利用可能であれば当該ページを PNG 描画してローカル画像 OCR を実行しその結果（`confidence < 0.7` なら `lowConfidence: true`）を返す、②いずれかが未提供または認識テキストが空の場合は `text: '', confidence: 0, lowConfidence: true` を決定論的に返す。
  - `image/*` の場合：実験的 `TextDetector` API のみに依存して固定警告文を返すスタブ実装を廃止し、`localImageOcr`（既定実装 `tesseract.js` WASM `jpn+eng` 等）または `ocrRunner` によりブラウザ完結の文字認識を実行し、`confidence` を `[0, 1]` へ正規化して `< 0.7` に `lowConfidence: true` を付与する。
- `renderPdfPagePreview` は `%PDF-` ヘッダ・パスワード非保護・`1 <= pageNumber <= totalPages`・整数 DPI（既定 `150`, `72..600`）を検証したうえで、`pdfPageRenderer` により指定ページをクリーン PNG（`RasterizedPngResult`）へ描画する。
- `rasterizePageWithRedactions` および `rasterizePageWithLayout` は `image/*`（PNG/JPEG/WebP）および `application/pdf`（`pdfPageRenderer` で対象ページを PNG 化したうえで黒塗り/赤枠/矢印/テキスト注釈を焼き込む）の双方に対応し、生成する PNG には元のテキスト層・EXIF/XMP/IPTC メタデータを一切残さず、黒塗り領域を不透明黒矩形（`#000000`）で物理上書きする。矢印（`arrows`）・テキスト注釈（`annotations`）が渡された場合は、当該 `pageNumber` 一致要素を Canvas 上へ焼き込み描画し、`PageRasterizerPort` へも欠落なく伝播する（`arrows` / `annotations` 省略時は従来と完全互換）。
- `rasterizePageWithLayout` の用紙サイズ・分割規則は決定論的に以下に従う：
  1. 有効用紙サイズ解決：`paperSize` が明示指定されていればそれを優先し、未指定時は `layoutMode === 'a3-merge'` → `'A3'`、`layoutMode === 'a4-split' | 'a4-sequential-recommended'` → `'A4'`、それ以外 → `'original'` とする。
  2. `a4-split` 縦長分割規則：縦横比（`height / width`）が A4 縦比率（`297 / 210 ≈ 1.4143`）を 5% 超（`> 1.485`）上回る場合、上端から A4 ページ高ごとに順番に重なりなくスライス分割する（最大 32 枚上限、超過時は `SIZE_LIMIT_EXCEEDED` を返却）。
- `stitchImagesWithLayout` は `items`（1..32 件、各要素 `mimeType` は `'image/png' | 'image/jpeg' | 'image/webp'` かつ非空バイト列）の各画像へ `pageNumber === 1` の黒塗り・赤枠・矢印・テキスト注釈を物理焼き込みしたうえで縦連結し、先頭へトリム済 `warningHeaderText` を印字し、指定用紙サイズ（既定 `'A4'`、または `'A3'`）のページ高ごとに最大 32 枚まで分割 PNG 出力する（超過時は `SIZE_LIMIT_EXCEEDED`）。
- `rasterizeTextSheetToPages` は `lines` が `maxLinesPerPage` を超過した場合に無言切り捨てを行わず、全行を複数枚の A4 PNG ページへ自動分割して出力する（ページ番号 `n / total` 付記）。
- `rasterizeSvgToPng` は `<script`・`<foreignObject`・`javascript:`・`on[a-z]+\s*=`・外部 `href="http(s)://"` を含む危険またはネットワーク参照を伴う SVG を描画前に拒否する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（共通契約型 `00-common-contracts.md`・`D-08` 型のみ）。
- **交換境界**: OCR エンジン（`tesseract.js` WASM / ブラウザ標準 API 等）や PDF レンダラ（`pdfjs-dist`）を更新する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① OCR や PDF 検査、あるいは Canvas 2D / `pdfjs-dist` による PDF ページ描画・黒塗り焼込・日本語シート PNG 生成・組織図 SVG→PNG 変換を React UI コンポーネントへ直接記述する案。② 実験的 `TextDetector` API のみに依存し一般ブラウザで固定警告を返す簡易 OCR 実装。
- **棄却理由**: `ENGINEERING_PRINCIPLES.md` §4.1 のとおり UI コンポーネントへバイナリ／PDF レンダリング／Canvas 描画詳細を混入させてはならない。Wave 6 で PDF プレビュー/黒塗り焼込/スクショ結合/ローカル OCR を `B-09` へ統合し、v1.6 Rev.2（`REQ-126`）では非破壊レシピに追加された矢印・テキスト注釈も PDF 提出物・プレビューへ確実に物理焼き込みできるよう拡張した。
- **v1.6 Rev.2 Phase 3 リファクタリング記録（F-07 解消）**: `SPECIFICATION.md` との要件番号トレースを `REQ-126` へ正規化した。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
