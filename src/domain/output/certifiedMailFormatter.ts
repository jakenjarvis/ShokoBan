/**
 * 実装 D-24: CertifiedMailFormatter
 * 参照IF定義書: docs/interfaces/D24-certified-mail-formatter.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import {
  type CertifiedMailFormatOptions,
  type CertifiedMailFormattedResult,
  type CertifiedMailFormatter,
  E_CERTIFIED_MAIL_DEFAULT_FONT_SIZE_PT,
  E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT,
  E_CERTIFIED_MAIL_MAX_PAGES,
  E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT,
  E_CERTIFIED_MAIL_MIN_MARGIN_MM,
  E_CERTIFIED_MAIL_MIN_STAMP_MARGIN_MM,
  E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL,
  type ECertifiedMailComplianceIssue,
  type ECertifiedMailDocumentPlan,
  type ECertifiedMailDraftInput,
  type ECertifiedMailMarginsMm,
  type ECertifiedMailOrientation,
  type ECertifiedMailStampMarginEdge,
} from './certifiedMailFormatter.contract';

const DEFAULT_MAX_CHARS_PER_LINE = 20;
const DEFAULT_MAX_LINES_PER_PAGE = 26;
const A4_SHORT_EDGE_MM = 210;
const A4_LONG_EDGE_MM = 297;
const MM_PER_PT = 25.4 / 72;
const LINE_HEIGHT_RATIO = 1.4;

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ja', { granularity: 'grapheme' });
// biome-ignore lint/suspicious/noControlCharactersInRegex: 内容証明郵便の不許可制御文字を明示的に検出
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F]/;
const EMOJI_OR_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const PERMITTED_CERTIFIED_MAIL_CHAR_RE =
  /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}0-9０-９A-Za-zＡ-Ｚａ-ｚ \u3000、。，．,.;:：；！？!?「」『』（）()［］[\]{}｛｝【】〈〉《》・ー―－‐\-〜～'"’”‘“￥¥％%＋+＝=／/〒№※○◎●△▲□■々〆〇ヵヶヽヾゝゞ]+$/u;
const PERMITTED_E_CERTIFIED_CHAR_RE =
  /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}0-9０-９A-Za-zＡ-Ｚａ-ｚ \u3000、。，．,.;:：；！？!?「」『』（）()［］[\]{}｛｝【】〈〉《》・ー―－‐\-〜～'"’”‘“￥¥％%＋+＝=／/〒№※○◎●△▲□■々〆〇ヵヶヽヾゝゞ&<>]+$/u;

const FORBIDDEN_EMBEDDED_PATTERNS: readonly RegExp[] = [
  /!\[[^\]]*\]\([^)]*\)/,
  /<img\b/i,
  /<svg\b/i,
  /<table\b/i,
  /<object\b/i,
  /<iframe\b/i,
  /data:image\//i,
  /^\s*\|.+\|\s*$/m,
  /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/m,
];

const E_CERTIFIED_SUBMISSION_CHECKLIST: readonly string[] = [
  '日本郵便 e内容証明サービスの公式ポータルでアカウント・電子証明書または本人確認手続きを完了していること',
  '1枚目上余白（縦・横書き時）または左余白（横・縦書き時）の7cm（70mm）以上に認証印領域を確保していること',
  '図表・画像・装飾オブジェクトを含めず、文字のみで5枚以内に収まっていること',
  '差出人・受取人の氏名および住所に誤字脱字がなく、封筒記載内容と一致していること',
  'アップロード前に書き出した .docx を Word 等で開き、改ページ・文字折り返し・総枚数を最終確認すること',
];

const VALID_ORIENTATIONS = new Set<ECertifiedMailOrientation>([
  'a4-portrait-horizontal',
  'a4-landscape-vertical',
]);
const VALID_STAMP_EDGES = new Set<ECertifiedMailStampMarginEdge>([
  'top',
  'bottom',
  'left',
  'right',
]);

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function segmentGraphemes(text: string): readonly string[] {
  const result: string[] = [];
  for (const part of GRAPHEME_SEGMENTER.segment(text)) {
    result.push(part.segment);
  }
  return result;
}

function isDisallowedGrapheme(grapheme: string, allowXmlPunct = false): boolean {
  if (CONTROL_CHAR_RE.test(grapheme) || EMOJI_OR_PICTOGRAPHIC_RE.test(grapheme)) {
    return true;
  }
  const re = allowXmlPunct ? PERMITTED_E_CERTIFIED_CHAR_RE : PERMITTED_CERTIFIED_MAIL_CHAR_RE;
  return !re.test(grapheme);
}

function collectDisallowedCharacters(
  texts: readonly string[],
  allowXmlPunct = false,
): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of texts) {
    for (const grapheme of segmentGraphemes(text)) {
      if (isDisallowedGrapheme(grapheme, allowXmlPunct) && !seen.has(grapheme)) {
        seen.add(grapheme);
        out.push(grapheme);
      }
    }
  }
  return out;
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function getMarginValueForEdge(
  margins: ECertifiedMailMarginsMm,
  edge: ECertifiedMailStampMarginEdge,
): number {
  if (edge === 'top') return margins.topMm;
  if (edge === 'bottom') return margins.bottomMm;
  if (edge === 'left') return margins.leftMm;
  return margins.rightMm;
}

function hasForbiddenEmbeddedStructure(text: string): boolean {
  return FORBIDDEN_EMBEDDED_PATTERNS.some((pattern) => pattern.test(text));
}

function validateECertifiedMailInput(input: ECertifiedMailDraftInput): string | null {
  if (!input || typeof input !== 'object') {
    return 'e内容証明入力オブジェクトが不正です。';
  }
  if (!VALID_ORIENTATIONS.has(input.orientation)) {
    return '用紙方向（orientation）が不正です。';
  }
  if (!VALID_STAMP_EDGES.has(input.stampMarginEdge)) {
    return '認証印余白辺（stampMarginEdge）が不正です。';
  }
  if (
    typeof input.fontSizePt !== 'number' ||
    !Number.isFinite(input.fontSizePt) ||
    input.fontSizePt <= 0
  ) {
    return 'フォントサイズ（fontSizePt）は正の有限数で指定してください。';
  }
  if (
    !input.marginsMm ||
    typeof input.marginsMm !== 'object' ||
    !isFiniteNonNegativeNumber(input.marginsMm.topMm) ||
    !isFiniteNonNegativeNumber(input.marginsMm.bottomMm) ||
    !isFiniteNonNegativeNumber(input.marginsMm.leftMm) ||
    !isFiniteNonNegativeNumber(input.marginsMm.rightMm)
  ) {
    return '余白（marginsMm）は0以上の有限数で指定してください。';
  }
  const pageWidthMm =
    input.orientation === 'a4-portrait-horizontal' ? A4_SHORT_EDGE_MM : A4_LONG_EDGE_MM;
  const pageHeightMm =
    input.orientation === 'a4-portrait-horizontal' ? A4_LONG_EDGE_MM : A4_SHORT_EDGE_MM;
  const printableWidthMm = pageWidthMm - input.marginsMm.leftMm - input.marginsMm.rightMm;
  const printableHeightMm = pageHeightMm - input.marginsMm.topMm - input.marginsMm.bottomMm;
  if (printableWidthMm <= 0 || printableHeightMm <= 0) {
    return '余白が大きすぎて印刷可能領域が0以下になっています。';
  }
  if (typeof input.title !== 'string') {
    return '文書タイトル（title）は文字列で指定してください。';
  }
  if (input.documentDateText !== undefined && typeof input.documentDateText !== 'string') {
    return '文書日付（documentDateText）は文字列で指定してください。';
  }
  if (
    !input.sender ||
    typeof input.sender !== 'object' ||
    typeof input.sender.name !== 'string' ||
    typeof input.sender.address !== 'string'
  ) {
    return '差出人情報（sender）が不正です。';
  }
  if (
    !input.recipient ||
    typeof input.recipient !== 'object' ||
    typeof input.recipient.name !== 'string' ||
    typeof input.recipient.address !== 'string'
  ) {
    return '受取人情報（recipient）が不正です。';
  }
  if (typeof input.bodyText !== 'string' || input.bodyText.trim().length === 0) {
    return 'e内容証明本文（bodyText）は空文字にできません。';
  }
  return null;
}

export const certifiedMailFormatter: CertifiedMailFormatter = {
  formatCertifiedMail(
    draftText: string,
    options?: CertifiedMailFormatOptions,
  ): Result<CertifiedMailFormattedResult> {
    if (typeof draftText !== 'string' || draftText.trim().length === 0) {
      return err('INVALID_INPUT', '内容証明本文は空文字にできません。');
    }

    const maxCharsPerLine = options?.maxCharsPerLine ?? DEFAULT_MAX_CHARS_PER_LINE;
    const maxLinesPerPage = options?.maxLinesPerPage ?? DEFAULT_MAX_LINES_PER_PAGE;

    if (!Number.isInteger(maxCharsPerLine) || maxCharsPerLine <= 0) {
      return err('INVALID_INPUT', 'maxCharsPerLine は1以上の整数である必要があります。');
    }
    if (!Number.isInteger(maxLinesPerPage) || maxLinesPerPage <= 0) {
      return err('INVALID_INPUT', 'maxLinesPerPage は1以上の整数である必要があります。');
    }

    const normalizedText = draftText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawParagraphs = normalizedText.split('\n');

    const lines: string[] = [];
    const disallowedCharacters = collectDisallowedCharacters(rawParagraphs);
    let totalCharacters = 0;

    for (const paragraph of rawParagraphs) {
      const graphemes = segmentGraphemes(paragraph);
      totalCharacters += graphemes.length;

      if (graphemes.length === 0) {
        lines.push('');
        continue;
      }

      for (let offset = 0; offset < graphemes.length; offset += maxCharsPerLine) {
        lines.push(graphemes.slice(offset, offset + maxCharsPerLine).join(''));
      }
    }

    const pages: string[][] = [];
    for (let offset = 0; offset < lines.length; offset += maxLinesPerPage) {
      pages.push(lines.slice(offset, offset + maxLinesPerPage));
    }

    const warnings: string[] = [];
    if (disallowedCharacters.length > 0) {
      warnings.push(
        `内容証明郵便で使用不可の文字（${disallowedCharacters.length}種）が検出されました。提出前に削除または置換してください。`,
      );
    }
    if (pages.length > 1) {
      warnings.push(
        `全${pages.length}枚構成です。複数枚にわたる場合は契印および加算料金（2枚目以降）をご確認ください。`,
      );
    }

    return ok({
      pages,
      totalPages: pages.length,
      totalCharacters,
      disallowedCharacters,
      warnings,
    });
  },

  getDefaultECertifiedMailSettings(
    orientation: ECertifiedMailOrientation = 'a4-portrait-horizontal',
  ) {
    if (orientation === 'a4-landscape-vertical') {
      return {
        orientation: 'a4-landscape-vertical',
        fontSizePt: E_CERTIFIED_MAIL_DEFAULT_FONT_SIZE_PT,
        stampMarginEdge: 'left',
        marginsMm: { topMm: 20, bottomMm: 20, leftMm: 70, rightMm: 20 },
      };
    }
    return {
      orientation: 'a4-portrait-horizontal',
      fontSizePt: E_CERTIFIED_MAIL_DEFAULT_FONT_SIZE_PT,
      stampMarginEdge: 'top',
      marginsMm: { topMm: 70, bottomMm: 20, leftMm: 20, rightMm: 20 },
    };
  },

  evaluateECertifiedMail(input: ECertifiedMailDraftInput): Result<ECertifiedMailDocumentPlan> {
    const validationError = validateECertifiedMailInput(input);
    if (validationError) {
      return err('INVALID_INPUT', validationError);
    }

    const isPortrait = input.orientation === 'a4-portrait-horizontal';
    const pageWidthMm = isPortrait ? A4_SHORT_EDGE_MM : A4_LONG_EDGE_MM;
    const pageHeightMm = isPortrait ? A4_LONG_EDGE_MM : A4_SHORT_EDGE_MM;
    const printableWidthMm = pageWidthMm - input.marginsMm.leftMm - input.marginsMm.rightMm;
    const printableHeightMm = pageHeightMm - input.marginsMm.topMm - input.marginsMm.bottomMm;

    const charMm = input.fontSizePt * MM_PER_PT;
    const lineMm = charMm * LINE_HEIGHT_RATIO;

    const estimatedCharsPerLine = Math.max(
      1,
      Math.floor((isPortrait ? printableWidthMm : printableHeightMm) / charMm),
    );
    const estimatedLinesPerPage = Math.max(
      1,
      Math.floor((isPortrait ? printableHeightMm : printableWidthMm) / lineMm),
    );

    const title = input.title.trim();
    const documentDateText = input.documentDateText?.trim() ?? '';
    const sender = {
      name: input.sender.name.trim(),
      address: input.sender.address.trim(),
    };
    const recipient = {
      name: input.recipient.name.trim(),
      address: input.recipient.address.trim(),
    };
    const bodyParagraphs = input.bodyText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    const headerParagraphs: string[] = [];
    if (title.length > 0) headerParagraphs.push(title);
    if (documentDateText.length > 0) headerParagraphs.push(documentDateText);
    headerParagraphs.push('');
    headerParagraphs.push(`受取人住所: ${recipient.address}`);
    headerParagraphs.push(`受取人氏名: ${recipient.name}`);
    headerParagraphs.push(`差出人住所: ${sender.address}`);
    headerParagraphs.push(`差出人氏名: ${sender.name}`);
    headerParagraphs.push('');

    const paragraphs = [...headerParagraphs, ...bodyParagraphs];

    let totalLines = 0;
    let totalCharacters = 0;
    for (const paragraph of paragraphs) {
      const graphemes = segmentGraphemes(paragraph);
      totalCharacters += graphemes.length;
      if (graphemes.length === 0) {
        totalLines += 1;
      } else {
        totalLines += Math.ceil(graphemes.length / estimatedCharsPerLine);
      }
    }

    const estimatedPages = Math.max(1, Math.ceil(totalLines / estimatedLinesPerPage));

    const issues: ECertifiedMailComplianceIssue[] = [];

    // 1. Font size range: 10.5pt - 145pt
    if (
      input.fontSizePt < E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT ||
      input.fontSizePt > E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT
    ) {
      issues.push({
        code: 'FONT_SIZE_OUT_OF_RANGE',
        severity: 'error',
        field: 'fontSizePt',
        message: `フォントサイズは ${E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT}pt〜${E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT}pt の範囲で指定してください（現在: ${input.fontSizePt}pt）。`,
      });
    }

    // 2. Minimum margin: 15mm on all 4 edges
    const edgeEntries: readonly [keyof ECertifiedMailMarginsMm, number, string][] = [
      ['topMm', input.marginsMm.topMm, '上余白'],
      ['bottomMm', input.marginsMm.bottomMm, '下余白'],
      ['leftMm', input.marginsMm.leftMm, '左余白'],
      ['rightMm', input.marginsMm.rightMm, '右余白'],
    ];
    for (const [edgeKey, value, label] of edgeEntries) {
      if (value < E_CERTIFIED_MAIL_MIN_MARGIN_MM) {
        issues.push({
          code: 'MARGIN_TOO_NARROW',
          severity: 'error',
          field: `marginsMm.${edgeKey}`,
          message: `${label}は ${E_CERTIFIED_MAIL_MIN_MARGIN_MM}mm 以上確保してください（現在: ${value}mm）。`,
        });
      }
    }

    // 3. Stamp margin: >= 70mm on stampMarginEdge
    const stampMarginValue = getMarginValueForEdge(input.marginsMm, input.stampMarginEdge);
    if (stampMarginValue < E_CERTIFIED_MAIL_MIN_STAMP_MARGIN_MM) {
      issues.push({
        code: 'STAMP_MARGIN_TOO_NARROW',
        severity: 'error',
        field: `marginsMm.${input.stampMarginEdge}Mm`,
        message: `認証印領域（${input.stampMarginEdge}）は ${E_CERTIFIED_MAIL_MIN_STAMP_MARGIN_MM}mm 以上確保してください（現在: ${stampMarginValue}mm）。`,
      });
    }

    // 4. Page limit: <= 5 pages
    if (estimatedPages > E_CERTIFIED_MAIL_MAX_PAGES) {
      issues.push({
        code: 'PAGE_LIMIT_EXCEEDED',
        severity: 'error',
        field: 'bodyText',
        message: `e内容証明の枚数上限は ${E_CERTIFIED_MAIL_MAX_PAGES} 枚です（現在の推定枚数: ${estimatedPages} 枚）。本文を簡潔にしてください。`,
      });
    }

    // 5. Required party fields
    if (
      title.length === 0 ||
      sender.name.length === 0 ||
      sender.address.length === 0 ||
      recipient.name.length === 0 ||
      recipient.address.length === 0
    ) {
      issues.push({
        code: 'MISSING_REQUIRED_PARTY_FIELD',
        severity: 'error',
        field: 'sender/recipient',
        message: '文書タイトル・差出人（氏名・住所）・受取人（氏名・住所）はすべて必須です。',
      });
    }

    // 6. Disallowed characters
    const disallowedCharacters = collectDisallowedCharacters(
      [
        title,
        documentDateText,
        sender.name,
        sender.address,
        recipient.name,
        recipient.address,
        ...bodyParagraphs,
      ],
      true,
    );
    if (disallowedCharacters.length > 0) {
      issues.push({
        code: 'DISALLOWED_CHARACTER',
        severity: 'error',
        field: 'bodyText',
        message: `e内容証明で使用不可の文字（${disallowedCharacters.join(' ')}）が含まれています。`,
      });
    }

    // 7. Forbidden embedded structures
    if (hasForbiddenEmbeddedStructure(input.bodyText)) {
      issues.push({
        code: 'FORBIDDEN_EMBEDDED_STRUCTURE',
        severity: 'error',
        field: 'bodyText',
        message: '画像・Markdown表・SVG・HTMLタグ等の図表要素はe内容証明に含められません。',
      });
    }

    const compliant = !issues.some((issue) => issue.severity === 'error');

    return ok({
      orientation: input.orientation,
      pageWidthMm,
      pageHeightMm,
      fontSizePt: input.fontSizePt,
      marginsMm: { ...input.marginsMm },
      stampMarginEdge: input.stampMarginEdge,
      title,
      documentDateText,
      sender,
      recipient,
      paragraphs,
      totalCharacters,
      estimatedCharsPerLine,
      estimatedLinesPerPage,
      estimatedPages,
      maxAllowedPages: E_CERTIFIED_MAIL_MAX_PAGES,
      compliant,
      disallowedCharacters,
      issues,
      submissionChecklist: [...E_CERTIFIED_SUBMISSION_CHECKLIST],
      officialPortalUrl: E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL,
    });
  },
};
