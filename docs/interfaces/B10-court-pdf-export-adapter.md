# IF定義書: B-10 CourtPdfExportAdapter (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-10`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/courtPdfExportAdapter.contract.ts`
- **選択理由**: 提出用印刷 PDF 生成ライブラリ（`pdf-lib` 等）固有のバイナリ構築および同梱日本語フォント（`BIZ UDPGothic`）資産参照を、Excel や ZIP 生成および号証採番ロジックから分離して独立検証・交換可能にするため。
- **責務の要約**: 提出用印刷 PDF（黒塗りページ＝ラスタライズ焼き込み、非黒塗りページ＝透明 OCR テキスト層埋め込み、証拠説明書・右上スタンプ・通しページ）、mints 提出用単一号証 PDF、組織図/相関図 PDF、および支払計算書 PDF のバイナリを、画面・本番 PDF・テスト 3 者統一の同梱日本語フォント（`BIZ UDPGothic`）で生成する。
- **非責務 (Non-Responsibilities)**:
  - 号証の立場別採番・枝番計算（`D-23` の責務）
  - 黒塗りページの処理モード判定（`D-08` の責務）
  - Excel（`.xlsx`）および mints ZIP 生成（`B-11`, `B-12` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export const BIZ_UDP_GOTHIC_FONT_FAMILY = 'BIZ UDPGothic' as const;
export const BIZ_UDP_GOTHIC_PUBLIC_FONT_URL = '/fonts/BIZUDPGothic-Regular.ttf' as const;
export const BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH = 'public/fonts/BIZUDPGothic-Regular.ttf' as const;

export type PdfExhibitPageInput =
  | {
      readonly pageNumber: number;
      readonly processingMode: 'rasterize-burn-in-no-text-layer';
      readonly rasterizedPngBytes: Uint8Array;
      readonly paperSize?: PaperSizeSpec; // default: 'A4'
    }
  | {
      readonly pageNumber: number;
      readonly processingMode: 'preserve-with-transparent-ocr-layer';
      readonly originalPageImageOrPdfBytes: Uint8Array;
      readonly sourceMimeType?: 'image/png' | 'image/jpeg' | 'application/pdf';
      readonly sourcePdfPageIndex?: number; // 0-indexed page when sourceMimeType === 'application/pdf'
      readonly paperSize?: PaperSizeSpec; // default: 'A4'
      readonly transparentOcrText?: string;
    };

export interface PdfUnicodeFontPort {
  loadJapaneseFontBytes(): Promise<Uint8Array | null>;
}

export type BrowserJapaneseFontProviderFactory = (fontUrl?: string) => PdfUnicodeFontPort;

export interface CourtPdfExportAdapterDeps {
  readonly unicodeFontProvider?: PdfUnicodeFontPort;
  readonly textSheetRasterizer?: TextSheetRasterizerPort;
}

export interface CourtSubmissionPdfInput {
  readonly caseTitle: string;
  readonly position: OutputPosition;
  readonly courtName: string;
  readonly stampFeeYen: number;
  readonly postageHintYen: number;
  readonly postageBreakdownNote?: string;
  readonly originalChecklistItems?: readonly string[];
  readonly evidenceDescriptionRows: readonly EvidenceDescriptionRow[]; // 00-common-contracts.md 共通型
  readonly exhibitPages: readonly { readonly exhibitLabel: string; readonly pages: readonly PdfExhibitPageInput[] }[];
  readonly copyKind: CopyKind;
}

export interface MintsExhibitPdfInput {
  readonly exhibitLabel: string;
  readonly pages: readonly PdfExhibitPageInput[];
  readonly paperSize: 'A4' | 'A3';
}

export interface ChartPdfInput {
  readonly title: string;
  readonly subtitle: string;
  readonly svgOrPngBytes: Uint8Array;
  readonly relationSummaryLines: readonly string[];
}

export interface PaymentStatementPdfInput {
  readonly title: string;
  readonly subtitle: string;
  readonly summaryLines: readonly string[];
  readonly tableLines: readonly string[];
  readonly disclaimerNote?: string;
}

export interface CourtPdfExportAdapter {
  generateSubmissionPdf(input: CourtSubmissionPdfInput): Promise<Result<Uint8Array>>;
  generateMintsExhibitPdf(input: MintsExhibitPdfInput): Promise<Result<Uint8Array>>;
  generateChartPdf(input: ChartPdfInput): Promise<Result<Uint8Array>>;
  generatePaymentStatementPdf(input: PaymentStatementPdfInput): Promise<Result<Uint8Array>>;
}
```
- **入力 (Inputs)**: 共通型 `EvidenceDescriptionRow[]`（個別黒塗り理由・根拠法令詳細含む）、判別共用体によるページ別二層処理指示＋素材バイト列（PNG/JPEG/PDF 原本対応）、裁判所名・算出連動印紙代・予納郵券目安/内訳・持参原本チェックリスト、正本/副本区分（`CopyKind`）、mints 単一甲/乙号証 PDF 入力（`A4` / `A3` 統一）、組織図/相関図 PDF 入力（`ChartPdfInput`）、および支払計算書 PDF 入力（`PaymentStatementPdfInput`）。依存注入として `CourtPdfExportAdapterDeps`（`unicodeFontProvider`, `textSheetRasterizer`）を受け取る。
- **出力 (Outputs)**: 有効な PDF バイナリ（`%PDF-` ヘッダ付 `Uint8Array`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空 `caseTitle` / 空 `exhibitLabel` / 空 `title`、空 `rasterizedPngBytes` / 空 `originalPageImageOrPdfBytes` / 空 `svgOrPngBytes`、`pageNumber < 1`、不正 `sourcePdfPageIndex < 0` または対象 PDF ページ数超過、空 `pages`、`generatePaymentStatementPdf` における `summaryLines` と `tableLines` の双方空配列。
  - `INVARIANT_VIOLATION`: 実行時境界入力で黒塗り焼き込み対象ページに `transparentOcrText` プロパティが混入した場合（下層テキスト残存事故防止のため即拒否）。
  - `PASSWORD_PROTECTED_PDF`: `originalPageImageOrPdfBytes` が暗号化（パスワード保護）PDF の場合。
  - `EXTERNAL_IO_ERROR`: PDF ライブラリ生成エラー、破損 PDF/画像デコード障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名出力時は全テキストが `D-19` で置換済みであり、黒塗りページは `B-09` でラスタライズ済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `rasterize-burn-in-no-text-layer` のページへは PNG 画像のみ描画し、テキスト描画命令を一切発行しない（下層テキスト残存ゼロ）。
- `preserve-with-transparent-ocr-layer` のページでは PNG / JPEG および PDF 原本（`%PDF-` マジックバイトまたは `sourceMimeType === 'application/pdf'`）の指定ページ（`sourcePdfPageIndex` 省略時は決定論的に `pageNumber - 1` を使用）を劣化なく埋め込む。パスワード保護 PDF バイト列は必ず `PASSWORD_PROTECTED_PDF` で拒否する。
- 日本語 Unicode フォント埋込（`@pdf-lib/fontkit`＋`PdfUnicodeFontPort`）：
  - `unicodeFontProvider` が `null` を返却または未注入の場合のみ、ヘッドレス互換フォールバックとして `StandardFonts.Helvetica`＋`toWinAnsiSafe` を用いる。
  - `unicodeFontProvider` が非 `null` の `Uint8Array` を返却した場合、`B-10` は空配列（`length === 0`）または破損・解析不能フォントを黙殺せず `EXTERNAL_IO_ERROR` を返す。有効な TTF/OTF バイト列であれば `@pdf-lib/fontkit` を自動登録して `embedFont(bytes, { subset: true })` で埋め込む。
  - **画面・本番 PDF・テスト 3 者フォント完全統一不変条件（Rev.2・`REQ-191`）**:
    - 公開ファクトリ `createBrowserJapaneseFontProvider: BrowserJapaneseFontProviderFactory` の既定引数 `fontUrl` は **`BIZ_UDP_GOTHIC_PUBLIC_FONT_URL`（`'/fonts/BIZUDPGothic-Regular.ttf'`・Google Fonts 公式 SIL OFL 1.1 静的 TrueType・約 4.45MB・Workbox 8MB 上限内・完全オフライン対応）** とし、旧 `'/fonts/unifont_jp.ttf'` の参照を全廃する。
    - `createBrowserJapaneseFontProvider(fontUrl)` は外部 CDN 通信および SSRF/意図しない通信を防止するため、トリム後文字列が単一先頭 `'/'` の同一オリジン相対パス（`fontUrl.startsWith('/') && !fontUrl.startsWith('//')`）を満たさない場合（`http://` / `https://` / `//` / `data:` / 空文字等）は `fetch` を一切呼ばず決定論的に `null` をキャッシュ返却する。
    - Vitest 自動テストは OS 固有パス（例：`/usr/share/fonts/...`）を一切参照せず、`BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH`（`'public/fonts/BIZUDPGothic-Regular.ttf'`）から本番と完全同一のフォントバイナリを読み込んで `@pdf-lib/fontkit` サブセット埋込・透明 OCR 層・メタデータ全空を検証する。
    - UI 画面表示（`index.html` / `src/index.css`）も `BIZ_UDP_GOTHIC_FONT_FAMILY`（`'BIZ UDPGothic'`）＋ローカル `@font-face`（`BIZ_UDP_GOTHIC_PUBLIC_FONT_URL`）へ統一し、画面と提出書面と自動テストの書体乖離をゼロ化する。
  - 透明 OCR 層および右上号証スタンプは常に埋め込みフォント（`unicodeFontProvider` 有効時は Unicode フォント、未提供/`null` 時のみ Helvetica）を使用し、`textSheetRasterizer` による画像化とは独立に適用する。
  - `preserve-with-transparent-ocr-layer` ページの `transparentOcrText` 描画規則：① トリム後空文字の場合はテキスト描画命令を発行しない。② Unicode フォント有効時は **`toWinAnsiSafe` による `?` 置換を行わず** 原文を `\r?\n` で行分割し、ページ内余白（上端 `pageHeight - 24` 〜下端 `12`、行送り `8pt`、フォントサイズ `6pt`、`opacity: 0`）へ配置する。下端 `y < 12` に達した残余行は下端 `y = 12` へ重ね配置（またはページ幅内へ安全収容）し、`y < 0` のページ外座標へ逸脱させず全行のテキストを検索・コピー可能に保持する。
- 表紙・証拠説明書・組織図/相関図 PDF（`generateChartPdf`）・支払計算書 PDF（`generatePaymentStatementPdf`）は、次の 3 段階決定論的優先順位で描画する：①`unicodeFontProvider`（Unicode フォント埋込＋自動改頁） ＞ ②`textSheetRasterizer`（`rasterizeTextSheetToPages` 優先、`maxLinesPerPage = 44`、未実装時 `rasterizeTextSheetToPng` フォールバック） ＞ ③ヘッドレス Helvetica＋`toWinAnsiSafe`（1 頁上限で切捨てず複数頁へ自動継続描画）。
- `generateChartPdf` の頁構成：①`textSheetRasterizer` 注入時は、1 頁目に A4 マージン 36pt 内へ縦横比保持で図表 PNG（有効 PNG バイト列時）を配置し、2 頁目以降へ `heading: input.title` / `subHeading: input.subtitle` / `lines: input.relationSummaryLines.length > 0 ? input.relationSummaryLines : ['（関連明細なし）']` を複数頁ラスタライズ出力する（WinAnsi `toWinAnsiSafe` による `?` 置換ゼロ・無言行切捨てゼロ）。②`unicodeFontProvider` 注入時は Unicode フォントで 1 頁目にタイトル・サブタイトル・縦横比保持 PNG を配置し、残余および溢れ行を次頁以降へ継続描画する。③ヘッドレス時は Helvetica 複数頁継続描画とする。
- `generatePaymentStatementPdf` はダミー画像なしで、本文行を `[...summaryLines, ...(tableLines.length > 0 ? ['--- 明細一覧 ---', ...tableLines] : []), ...(disclaimerNote?.trim() ? ['--- 注記 ---', disclaimerNote.trim()] : [])]` の順で連結し、上記 3 段階優先順位で全行欠落なく A4 出力する。
- `generateSubmissionPdf`・`generateMintsExhibitPdf`・`generateChartPdf`・`generatePaymentStatementPdf` の全出力 PDF において、PDF メタデータ（作成者・タイトル・サブタイトル・キーワード・生成ツール等）を物理クリアする。
- 表紙には印紙代・予納切手目安/内訳・持参原本チェックリストを出力し、証拠説明書には原本 SHA-256・最終再検証日時・加工サマリ・個別黒塗り理由および根拠法令を出力する。
- `generateMintsExhibitPdf` はすべてのページを指定 `paperSize`（`A4` または `A3`）へ統一し、黒塗りページのテキスト層を完全排除する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-08`, `D-23`, `B-09`（共通契約型 `00-common-contracts.md`・`TextSheetRasterizerPort`・`PdfUnicodeFontPort`）。
- **交換境界**: PDF 生成ライブラリ（`pdf-lib`＋`@pdf-lib/fontkit`）や日本語フォント提供元を差し替える際に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `B-07 (CourtExportGenerator)` のように PDF・Excel・mints ZIP を1部品に統合する案。② Phase 1 初版のオプショナル 3 フィールド並列による `PdfExhibitPageInput` とインライン証拠説明書行型。③ `B-12 (MintsZipExportAdapter)` 内で直接 `pdf-lib` を呼んで PDF 変換・EXIF 除去を行う案。④ 支払計算書 PDF 生成のために UI からダミー 1x1 透過 PNG を `generateChartPdf` へ流し込む暫定実装。⑤ `generateSubmissionPdf` で常に Helvetica＋`toWinAnsiSafe` を使い日本語透明 OCR 層が `?` へ破壊される旧実装。⑥ テストのみ `/usr/share/fonts/...` を参照し、本番のみ旧 GNU Unifont（`/fonts/unifont_jp.ttf`）、画面のみ `Noto Sans JP`（16.5MB OTF でオフライン同梱困難・Variable TTF は fontkit 不安定）と 3 者不統一な構成を維持する案（`REQ-191` 検討）。
- **棄却理由**: 3つの外部バイナリライブラリは依存サイズ・変更理由・失敗モードが異なるため `B-10`/`B-11`/`B-12` へ分離した。Wave 1 で `PdfExhibitPageInput` を判別共用体化し、Wave 3 で `generatePaymentStatementPdf` を確定した。Wave 6 Phase 1（REQ-070, REQ-071）では、`@pdf-lib/fontkit` の自動登録＋サブセット埋込・非黒塗り頁の日本語 Unicode 透明 OCR 層（`toWinAnsiSafe` 非適用）・破損フォント時の明示エラーを `B-10` 内部不変条件として厳密化した。v2.6 Rev.2（`REQ-191`）では、静的 TrueType 約 4.45MB で `@pdf-lib/fontkit` 完全互換・Workbox 8MB 上限内・高い公文書視認性を備える Google Fonts 公式 `BIZ UDPGothic`（SIL OFL 1.1）へ画面・本番 PDF・テストの 3 者を完全統一し、OS 固有パス参照と GNU Unifont を全廃した。
- **Wave 6 Phase 3 リファクタリング記録（F-04 解消）**: 透明 OCR テキストのページ枠内配置（`y >= 12` クランプ・空白スキップ）、空配列 `Uint8Array(0)` の `EXTERNAL_IO_ERROR` 拒否（`null` のみフォールバック）、および表紙/説明書 3 段階優先順位と透明 OCR 層の適用境界を明文化した。
- **v2.6 Phase 3 リファクタリング記録（F-04 解消）**: `BrowserJapaneseFontProviderFactory` 公開契約型と `createBrowserJapaneseFontProvider` の既定値 `BIZ_UDP_GOTHIC_PUBLIC_FONT_URL`、および外部 CDN 通信防止のための同一オリジン相対パス（先頭 `'/'`・`'//'` 除外）限定ガードを明文化した。

## 6. ステータス（v2.6 Rev.2）
- **現在フェーズ**: v2.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
