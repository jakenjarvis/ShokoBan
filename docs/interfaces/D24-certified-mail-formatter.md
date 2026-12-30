# IF定義書: D-24 CertifiedMailFormatter (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-24`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-output`
- **目標契約ファイル**: `src/domain/output/certifiedMailFormatter.contract.ts`
- **選択理由**: 日本郵便の「書面内容証明郵便（20字×26行・文字数/行数固定規格）」と「e内容証明（電子内容証明サービス：Word `.docx` 形式・最大 5 枚・余白 15mm/70mm・フォント 10.5〜145pt・A4縦横・図表禁止）」という 2 つの異なる法務書式規格を、ファイル出力 I/O（`B-10` / `B-15`）および仮名置換（`D-19`）から分離して独立厳密検証するため。
- **責務の要約**:
  1. 書面内容証明郵便規格に基づき、書記素単位で 20字×26行 へ自動整形し、不許可文字検証・文字数/枚数算出を行う（`formatCertifiedMail`）。
  2. e内容証明（日本郵便 電子内容証明サービス）規格に基づき、用紙方向・フォントサイズ・上下左右余白＆認証印余白・5枚上限・必須当事者項目・JIS 第1/第2水準相当文字・禁止埋込構造（画像/表/HTML）を検証し、`.docx` 生成アダプタ（`B-15`）へ引き渡す正規化済文書計画（`ECertifiedMailDocumentPlan`）を算出する（`evaluateECertifiedMail` / `getDefaultECertifiedMailSettings`）。
- **非責務 (Non-Responsibilities)**:
  - 仮名化置換（`D-19` の責務）
  - PDF 書き出し・印刷 I/O（`B-10` の責務）
  - OOXML（`.docx`）ZIP バイナリ生成（`B-15` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface CertifiedMailFormatOptions {
  readonly maxCharsPerLine?: number; // default: 20 (縦書/横書標準)
  readonly maxLinesPerPage?: number; // default: 26
}

export interface CertifiedMailFormattedResult {
  readonly pages: readonly (readonly string[])[];
  readonly totalPages: number;
  readonly totalCharacters: number;
  readonly disallowedCharacters: readonly string[];
  readonly warnings: readonly string[];
}

export type ECertifiedMailOrientation = 'a4-portrait-horizontal' | 'a4-landscape-vertical';

export type ECertifiedMailStampMarginEdge = 'top' | 'bottom' | 'left' | 'right';

export interface ECertifiedMailMarginsMm {
  readonly topMm: number;
  readonly bottomMm: number;
  readonly leftMm: number;
  readonly rightMm: number;
}

export interface ECertifiedMailPartyInfo {
  readonly name: string;
  readonly address: string;
}

export interface ECertifiedMailDraftInput {
  readonly orientation: ECertifiedMailOrientation;
  readonly fontSizePt: number;
  readonly marginsMm: ECertifiedMailMarginsMm;
  readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  readonly title: string;
  readonly documentDateText?: string;
  readonly sender: ECertifiedMailPartyInfo;
  readonly recipient: ECertifiedMailPartyInfo;
  readonly bodyText: string;
}

export type ECertifiedMailComplianceIssueCode =
  | 'PAGE_LIMIT_EXCEEDED'
  | 'FONT_SIZE_OUT_OF_RANGE'
  | 'MARGIN_TOO_NARROW'
  | 'STAMP_MARGIN_TOO_NARROW'
  | 'MISSING_REQUIRED_PARTY_FIELD'
  | 'DISALLOWED_CHARACTER'
  | 'FORBIDDEN_EMBEDDED_STRUCTURE';

export interface ECertifiedMailComplianceIssue {
  readonly code: ECertifiedMailComplianceIssueCode;
  readonly severity: 'error' | 'warning';
  readonly field: string;
  readonly message: string;
}

export interface ECertifiedMailDocumentPlan {
  readonly orientation: ECertifiedMailOrientation;
  readonly pageWidthMm: number;
  readonly pageHeightMm: number;
  readonly fontSizePt: number;
  readonly marginsMm: ECertifiedMailMarginsMm;
  readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  readonly title: string;
  readonly documentDateText: string;
  readonly sender: ECertifiedMailPartyInfo;
  readonly recipient: ECertifiedMailPartyInfo;
  readonly paragraphs: readonly string[];
  readonly totalCharacters: number;
  readonly estimatedCharsPerLine: number;
  readonly estimatedLinesPerPage: number;
  readonly estimatedPages: number;
  readonly maxAllowedPages: typeof E_CERTIFIED_MAIL_MAX_PAGES;
  readonly compliant: boolean;
  readonly disallowedCharacters: readonly string[];
  readonly issues: readonly ECertifiedMailComplianceIssue[];
  readonly submissionChecklist: readonly string[];
  readonly officialPortalUrl: typeof E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL;
}

export const E_CERTIFIED_MAIL_MAX_PAGES = 5 as const;
export const E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT = 10.5 as const;
export const E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT = 145 as const;
export const E_CERTIFIED_MAIL_DEFAULT_FONT_SIZE_PT = 10.5 as const;
export const E_CERTIFIED_MAIL_MIN_MARGIN_MM = 15 as const;
export const E_CERTIFIED_MAIL_MIN_STAMP_MARGIN_MM = 70 as const;
export const E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL =
  'https://www.post.japanpost.jp/service/enaiyo/index.html' as const;

export interface CertifiedMailFormatter {
  formatCertifiedMail(
    draftText: string,
    options?: CertifiedMailFormatOptions,
  ): Result<CertifiedMailFormattedResult>;
  getDefaultECertifiedMailSettings(orientation?: ECertifiedMailOrientation): {
    readonly orientation: ECertifiedMailOrientation;
    readonly fontSizePt: number;
    readonly marginsMm: ECertifiedMailMarginsMm;
    readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  };
  evaluateECertifiedMail(input: ECertifiedMailDraftInput): Result<ECertifiedMailDocumentPlan>;
}
```
- **入力 (Inputs)**:
  - 書面内容証明: 本文文字列および任意 `maxCharsPerLine` / `maxLinesPerPage`（既定 20字×26行）。
  - e内容証明: 用紙方向・フォントサイズ・4辺余白・認証印余白辺・表題・日付・差出人/受取人・本文（`ECertifiedMailDraftInput`）。
- **出力 (Outputs)**:
  - 書面内容証明: ページ×行配列、総枚数、総文字数、不許可文字一覧、警告一覧。
  - e内容証明: 規格適合判定（`compliant`）・推定枚数/行文字数/頁行数・正規化段落列・違反/警告一覧（`issues`）・提出前確認チェックリスト・公式ポータル URL を含む `ECertifiedMailDocumentPlan`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - `formatCertifiedMail`: 空文字または空白のみの本文、`maxCharsPerLine <= 0`、`maxLinesPerPage <= 0`。
    - `evaluateECertifiedMail`: 非オブジェクト `input`、規定外 `orientation` / `stampMarginEdge`、非有限または `<= 0` の `fontSizePt`、非オブジェクト `marginsMm`・非有限または負の余白（`0` は許容し `MARGIN_TOO_NARROW` で検知）・左右余白合計 `>= pageWidthMm` または上下余白合計 `>= pageHeightMm`（印字可能領域ゼロ以下）、非オブジェクトまたは非文字列フィールドを含む `sender`/`recipient`、非文字列 `title`/`bodyText`、`documentDateText` が指定時に文字列でない場合、または空白のみの `bodyText`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名化が必要な場合は呼び出し元（`O-06` / UI）で事前に `D-19` 適用済みであること。
- 書面内容証明と e内容証明のどちらのモードで操作・永続化・書き出しを行うかは UI / `O-06` が選択すること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- **書面内容証明 (`formatCertifiedMail`)**:
  - サロゲートペア・結合文字を含む文字列を `Intl.Segmenter` による書記素クラスタ単位で厳密カウントし、文字分断を発生させない。
  - すべての行が `<= maxCharsPerLine`、すべてのページが `<= maxLinesPerPage` を満たす。
  - 絵文字・特殊記号など内容証明郵便で不許可となる文字を検出し `disallowedCharacters` と `warnings` へ必ず報告する。
- **e内容証明既定設定 (`getDefaultECertifiedMailSettings`)**:
  - `a4-portrait-horizontal`（既定）: `fontSizePt: 10.5`, `stampMarginEdge: 'top'`, `marginsMm: { topMm: 70, bottomMm: 20, leftMm: 20, rightMm: 20 }`。
  - `a4-landscape-vertical`: `fontSizePt: 10.5`, `stampMarginEdge: 'left'`, `marginsMm: { topMm: 20, bottomMm: 20, leftMm: 70, rightMm: 20 }`。
- **e内容証明規格検証 (`evaluateECertifiedMail`)**:
  - 用紙寸法: `a4-portrait-horizontal` は `210 × 297 mm`、`a4-landscape-vertical` は `297 × 210 mm`。
  - 決定論的レイアウト推定式:
    - `charAdvanceMm = fontSizePt * (25.4 / 72)`、`linePitchMm = charAdvanceMm * 1.4`
    - `printableWidthMm = pageWidthMm - leftMm - rightMm`、`printableHeightMm = pageHeightMm - topMm - bottomMm`
    - 横書き（`a4-portrait-horizontal`）: `estimatedCharsPerLine = Math.max(1, Math.floor(printableWidthMm / charAdvanceMm))`、`estimatedLinesPerPage = Math.max(1, Math.floor(printableHeightMm / linePitchMm))`
    - 縦書き（`a4-landscape-vertical`）: `estimatedCharsPerLine = Math.max(1, Math.floor(printableHeightMm / charAdvanceMm))`、`estimatedLinesPerPage = Math.max(1, Math.floor(printableWidthMm / linePitchMm))`
  - 正規化段落列（`paragraphs`）: `[title]`（非空時）＋`[documentDateText]`（非空時）＋本文改行分割行＋空行＋受取人ブロック（`【受取人】`・住所・氏名）＋差出人ブロック（`【差出人】`・住所・氏名）を決定論的に生成し、各段落を書記素単位で `estimatedCharsPerLine` 折返し換算して `estimatedPages = Math.max(1, Math.ceil(totalLines / estimatedLinesPerPage))` を算出する。
  - 7 項目の規格適合検証（違反時は `severity: 'error'` の `ECertifiedMailComplianceIssue` を記録し、`compliant === issues.every(i => i.severity !== 'error')` とする）：
    1. `FONT_SIZE_OUT_OF_RANGE`: `fontSizePt < 10.5 || fontSizePt > 145`
    2. `MARGIN_TOO_NARROW`: `topMm < 15 || bottomMm < 15 || leftMm < 15 || rightMm < 15`
    3. `STAMP_MARGIN_TOO_NARROW`: `stampMarginEdge` に対応する辺の余白が `70mm` 未満
    4. `PAGE_LIMIT_EXCEEDED`: `estimatedPages > 5`（日本郵便 e内容証明のハード上限 5 枚）
    5. `MISSING_REQUIRED_PARTY_FIELD`: `title`・`sender.name`・`sender.address`・`recipient.name`・`recipient.address` のいずれかがトリム後空
    6. `DISALLOWED_CHARACTER`: 絵文字・制御文字・サロゲート記号・JIS 第1/第2水準外相当の特殊記号を検出し `disallowedCharacters` へ重複排除列挙
    7. `FORBIDDEN_EMBEDDED_STRUCTURE`: Markdown 画像記法 `![...](...)`・HTML タグ（`<img`, `<table`, `<svg`, `<object`, `<iframe` 等）・Markdown 表区切り行（`|---|`）・`data:image/` URI を検出
  - `submissionChecklist` には日本郵便「Web ゆうびん（e内容証明）」登録・Word での目視最終確認（5 枚以内・認証印 7cm 余白）・差し出し控え保管に関する具体的な確認項目を 4 件以上含める。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（完全純粋・ゼロ I/O）。
- **交換境界**: 日本郵便の書面内容証明または e内容証明の技術仕様改定（枚数上限・余白基準・フォント下限変更等）時に本部品のみ更新する。`.docx` XML エンコード詳細は `B-15` へ分離する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① UTF-16 `.length` による簡易折返し。② 書面内容証明（20字×26行）のオプションフラグ（`isElectronic?: boolean`）だけで e内容証明を同居させる案。③ e内容証明の規格違反（6枚超過や余白不足）で `err()` を返してプレビュー・枚数表示を不能にする案。
- **棄却理由**: ① 書記素分断防止のため `Intl.Segmenter` 必須。② 書面内容証明（文字数/行数固定）と e内容証明（A4 余白・フォント pt・5 枚上限・当事者構造・Word `.docx`）は規則体系・データ構造が根本的に異なるため、メソッドとデータ契約を完全独立分離した。③ 利用者が編集しながら「現在 6 枚なので 5 枚以内へ削る」「認証印余白が 50mm なので 70mm 以上へ広げる」とリアルタイム確認できるよう、構造的に不正な入力のみ `err(INVALID_INPUT)` とし、規格違反は `ok(plan)` の `compliant: false`＋`issues[]` として返却しつつ、`B-15` / `O-06` 側で `!plan.compliant` の `.docx` 書出を `INVARIANT_VIOLATION` で厳格阻止する二層構造を採用した。

## 6. ステータス（v1.4 Rev.2）
- **現在フェーズ**: v1.4 Rev.2 Phase 3（IFリファクタリング・F-03 反映済・Phase 2 再監査対象）。
