/**
 * 実装 D-21: EgovLawParser
 * 参照IF定義書: docs/interfaces/D21-egov-law-parser.md
 * 所属抽象層: pure-logic-boundary (domain-legal)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import type {
  EgovKeywordSearchHit,
  EgovKeywordSnippet,
  EgovLawParser,
  EgovLawSearchHit,
  LawArticleExtractionQuery,
  LawRevisionSummary,
  LawTreeNodeKind,
  NormalizedLawArticle,
  NormalizedLawDocument,
  NormalizedLawParagraph,
  NormalizedLawTreeNode,
} from './egovLawParser.contract';

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const XML_XXE_FORBIDDEN_RE = /<!\s*(?:DOCTYPE|ENTITY)\b/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: XML 1.0禁止制御文字の明示的検証
const XML_FORBIDDEN_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const LAW_ENTITY_ID_RE = /^LAW-\d{3,}$/;
const ARTICLE_NUM_RE = /^[1-9]\d*(?:_[1-9]\d*)*$/;

const CONTAINER_TAG_TO_KIND: Readonly<Record<string, Exclude<LawTreeNodeKind, 'article'>>> = {
  Part: 'part',
  Chapter: 'chapter',
  Section: 'section',
  Subsection: 'subsection',
  Division: 'division',
};

const CONTAINER_TITLE_TAG: Readonly<Record<string, string>> = {
  Part: 'PartTitle',
  Chapter: 'ChapterTitle',
  Section: 'SectionTitle',
  Subsection: 'SubsectionTitle',
  Division: 'DivisionTitle',
};

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoTimestamp(iso: string): boolean {
  if (typeof iso !== 'string' || !ISO_TIMESTAMP_RE.test(iso)) {
    return false;
  }
  return !Number.isNaN(Date.parse(iso));
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

function stripXmlTagsAndNormalize(fragment: string): string {
  const withoutDangerousBlocks = fragment
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '');
  const withoutTags = withoutDangerousBlocks.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function normalizeArticleNumberQuery(raw: string): string {
  const halfWidth = raw.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return halfWidth
    .trim()
    .replace(/^第/, '')
    .replace(/条/g, '_')
    .replace(/[のー-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function extractXmlTagText(xml: string, tagName: string): string | null {
  const pattern = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`);
  const match = pattern.exec(xml);
  if (!match || match[1] === undefined) {
    return null;
  }
  const normalized = stripXmlTagsAndNormalize(match[1]);
  return normalized.length > 0 ? normalized : null;
}

function extractXmlAttribute(openTagAttrs: string, attrName: string): string | null {
  const pattern = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = pattern.exec(openTagAttrs);
  if (!match) {
    return null;
  }
  const raw = match[1] ?? match[2] ?? '';
  const trimmed = decodeXmlEntities(raw).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function collectJsonNodeText(node: unknown): string {
  if (typeof node === 'string') {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((child) => collectJsonNodeText(child)).join('');
  }
  if (!isRecord(node)) {
    return '';
  }
  return collectJsonNodeText(node.children);
}

function parseJsonArticle(articleNode: Record<string, unknown>): NormalizedLawArticle | null {
  const attr = isRecord(articleNode.attr) ? articleNode.attr : {};
  const articleNum = readNonEmptyString(attr.Num);
  if (!articleNum) {
    return null;
  }

  const children = Array.isArray(articleNode.children) ? articleNode.children : [];
  let caption: string | undefined;
  let title = '';
  const paragraphs: NormalizedLawParagraph[] = [];

  for (const child of children) {
    if (!isRecord(child) || typeof child.tag !== 'string') {
      continue;
    }
    if (child.tag === 'ArticleCaption') {
      const captionText = collectJsonNodeText(child).trim();
      if (captionText.length > 0) {
        caption = captionText;
      }
      continue;
    }
    if (child.tag === 'ArticleTitle') {
      title = collectJsonNodeText(child).trim();
      continue;
    }
    if (child.tag === 'Paragraph') {
      const pAttr = isRecord(child.attr) ? child.attr : {};
      const parsedNum = Number.parseInt(String(pAttr.Num ?? paragraphs.length + 1), 10);
      const paragraphNum =
        Number.isInteger(parsedNum) && parsedNum > 0 ? parsedNum : paragraphs.length + 1;
      const text = collectJsonNodeText(child).replace(/\s+/g, ' ').trim();
      paragraphs.push({
        paragraphNum,
        anchor: `#art${articleNum}-p${paragraphNum}`,
        text,
      });
    }
  }

  return caption !== undefined
    ? { articleNum, caption, title, paragraphs }
    : { articleNum, title, paragraphs };
}

function collectJsonArticles(node: unknown, out: NormalizedLawArticle[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonArticles(item, out);
    }
    return;
  }
  if (!isRecord(node)) {
    return;
  }
  if (node.tag === 'Article') {
    const parsed = parseJsonArticle(node);
    if (parsed) {
      out.push(parsed);
    }
    return;
  }
  if (node.children !== undefined) {
    collectJsonArticles(node.children, out);
  }
}

function buildJsonStructureTree(node: unknown): readonly NormalizedLawTreeNode[] {
  if (Array.isArray(node)) {
    const out: NormalizedLawTreeNode[] = [];
    for (const item of node) {
      out.push(...buildJsonStructureTree(item));
    }
    return out;
  }
  if (!isRecord(node)) {
    return [];
  }

  const tag = typeof node.tag === 'string' ? node.tag : '';
  if (tag === 'Article') {
    const parsed = parseJsonArticle(node);
    if (!parsed) return [];
    const displayTitle = parsed.caption ? `${parsed.title} ${parsed.caption}`.trim() : parsed.title;
    return [
      {
        kind: 'article',
        num: parsed.articleNum,
        title: displayTitle,
        articleNum: parsed.articleNum,
        children: [],
      },
    ];
  }

  if (Object.hasOwn(CONTAINER_TAG_TO_KIND, tag)) {
    const kind = CONTAINER_TAG_TO_KIND[tag];
    const titleTag = CONTAINER_TITLE_TAG[tag];
    const attr = isRecord(node.attr) ? node.attr : {};
    const num = readNonEmptyString(attr.Num) ?? '';
    const childrenArr = Array.isArray(node.children) ? node.children : [];

    let title = '';
    const childNodes: NormalizedLawTreeNode[] = [];
    for (const child of childrenArr) {
      if (isRecord(child) && child.tag === titleTag) {
        const extracted = collectJsonNodeText(child).replace(/\s+/g, ' ').trim();
        if (extracted.length > 0 && title.length === 0) {
          title = extracted;
        }
        continue;
      }
      childNodes.push(...buildJsonStructureTree(child));
    }

    return [
      {
        kind,
        num,
        title,
        children: childNodes,
      },
    ];
  }

  if (node.children !== undefined) {
    return buildJsonStructureTree(node.children);
  }
  return [];
}

function parseXmlStructureTree(rawXml: string): readonly NormalizedLawTreeNode[] {
  interface StackFrame {
    readonly tag: string;
    readonly kind: LawTreeNodeKind;
    readonly num: string;
    readonly innerStart: number;
    readonly children: NormalizedLawTreeNode[];
  }

  const rootNodes: NormalizedLawTreeNode[] = [];
  const stack: StackFrame[] = [];
  const tagPattern = /<(\/?)(Part|Chapter|Section|Subsection|Division|Article)\b([^>]*)>/g;

  for (const match of rawXml.matchAll(tagPattern)) {
    const isClosing = match[1] === '/';
    const tag = match[2] ?? '';
    const attrs = match[3] ?? '';
    const matchIndex = match.index ?? 0;
    const matchEnd = matchIndex + match[0].length;
    const isSelfClosing = !isClosing && /\/\s*$/.test(attrs);

    if (isSelfClosing) {
      continue;
    }

    if (!isClosing) {
      const kind: LawTreeNodeKind =
        tag === 'Article' ? 'article' : (CONTAINER_TAG_TO_KIND[tag] ?? 'part');
      const num = extractXmlAttribute(attrs, 'Num') ?? '';
      stack.push({
        tag,
        kind,
        num,
        innerStart: matchEnd,
        children: [],
      });
      continue;
    }

    const frame = stack.pop();
    if (!frame || frame.tag !== tag) {
      continue;
    }

    const innerXml = rawXml.slice(frame.innerStart, matchIndex);
    let builtNode: NormalizedLawTreeNode | null = null;

    if (frame.tag === 'Article') {
      if (frame.num.length > 0) {
        const caption = extractXmlTagText(innerXml, 'ArticleCaption');
        const title = extractXmlTagText(innerXml, 'ArticleTitle') ?? '';
        const displayTitle = caption ? `${title} ${caption}`.trim() : title;
        builtNode = {
          kind: 'article',
          num: frame.num,
          title: displayTitle,
          articleNum: frame.num,
          children: [],
        };
      }
    } else {
      const titleTag = CONTAINER_TITLE_TAG[frame.tag] ?? '';
      const title = titleTag ? (extractXmlTagText(innerXml, titleTag) ?? '') : '';
      builtNode = {
        kind: frame.kind,
        num: frame.num,
        title,
        children: frame.children,
      };
    }

    if (builtNode) {
      const parent = stack[stack.length - 1];
      if (parent) {
        parent.children.push(builtNode);
      } else {
        rootNodes.push(builtNode);
      }
    }
  }

  return rootNodes;
}

function parseXmlArticles(rawXml: string): readonly NormalizedLawArticle[] {
  const articles: NormalizedLawArticle[] = [];
  const articlePattern = /<Article\b([^>]*)>([\s\S]*?)<\/Article>/g;

  for (const match of rawXml.matchAll(articlePattern)) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const articleNum = extractXmlAttribute(attrs, 'Num');
    if (!articleNum) {
      continue;
    }

    const caption = extractXmlTagText(body, 'ArticleCaption') ?? undefined;
    const title = extractXmlTagText(body, 'ArticleTitle') ?? '';
    const paragraphs: NormalizedLawParagraph[] = [];
    const paragraphPattern = /<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/g;

    for (const pMatch of body.matchAll(paragraphPattern)) {
      const pAttrs = pMatch[1] ?? '';
      const pBody = pMatch[2] ?? '';
      const rawNum = extractXmlAttribute(pAttrs, 'Num');
      const parsedNum = rawNum !== null ? Number.parseInt(rawNum, 10) : paragraphs.length + 1;
      const paragraphNum =
        Number.isInteger(parsedNum) && parsedNum > 0 ? parsedNum : paragraphs.length + 1;
      const text = stripXmlTagsAndNormalize(pBody);
      paragraphs.push({
        paragraphNum,
        anchor: `#art${articleNum}-p${paragraphNum}`,
        text,
      });
    }

    articles.push(
      caption !== undefined
        ? { articleNum, caption, title, paragraphs }
        : { articleNum, title, paragraphs },
    );
  }

  return articles;
}

function extractRevisionSummaryFromRecord(
  entry: Record<string, unknown>,
): LawRevisionSummary | null {
  const revisionId = readNonEmptyString(entry.law_revision_id);
  if (!revisionId) {
    return null;
  }
  const amendmentLawTitle = readNonEmptyString(entry.amendment_law_title) ?? undefined;
  const amendmentLawNum = readNonEmptyString(entry.amendment_law_num) ?? undefined;
  const amendmentPromulgateDateYmd =
    readNonEmptyString(entry.amendment_promulgate_date) ?? undefined;
  const enforcementDateYmd =
    readNonEmptyString(entry.amendment_enforcement_date) ??
    readNonEmptyString(entry.enforcement_date) ??
    undefined;
  const currentRevisionStatus = readNonEmptyString(entry.current_revision_status) ?? undefined;

  return {
    revisionId,
    ...(amendmentLawTitle !== undefined ? { amendmentLawTitle } : {}),
    ...(amendmentLawNum !== undefined ? { amendmentLawNum } : {}),
    ...(amendmentPromulgateDateYmd !== undefined ? { amendmentPromulgateDateYmd } : {}),
    ...(enforcementDateYmd !== undefined ? { enforcementDateYmd } : {}),
    ...(currentRevisionStatus !== undefined ? { currentRevisionStatus } : {}),
  };
}

export const egovLawParser: EgovLawParser = {
  formatOfficialAttribution(lawTitle: string, lawNum: string, fetchedAtIso: string): string {
    const cleanTitle = lawTitle.trim();
    const cleanNum = lawNum.trim();
    const numSegment = cleanNum.length > 0 ? `（${cleanNum}）` : '';
    return `出典：e-Gov法令検索（デジタル庁） ${cleanTitle}${numSegment} 取得日時：${fetchedAtIso}`;
  },

  parseSearchJson(rawJson: unknown): Result<readonly EgovLawSearchHit[]> {
    if (!isRecord(rawJson) || !Array.isArray(rawJson.laws)) {
      return err(
        'UNSUPPORTED_FORMAT',
        'e-Gov 法令検索 JSON の形式（laws 配列）として解釈できません。',
      );
    }

    const hits: EgovLawSearchHit[] = [];
    for (const entry of rawJson.laws) {
      if (!isRecord(entry)) {
        return err('UNSUPPORTED_FORMAT', '検索ヒット要素の形式が不正です。');
      }
      const lawInfo = isRecord(entry.law_info) ? entry.law_info : entry;
      const revisionInfo = isRecord(entry.revision_info) ? entry.revision_info : entry;

      const lawId = readNonEmptyString(lawInfo.law_id);
      const lawTitle = readNonEmptyString(revisionInfo.law_title);
      if (!lawId || !lawTitle) {
        return err(
          'UNSUPPORTED_FORMAT',
          '検索ヒットに必須の law_id または law_title が欠落しています。',
        );
      }

      const lawNum = readNonEmptyString(lawInfo.law_num) ?? '';
      const promulgationDateYmd = readNonEmptyString(lawInfo.promulgation_date) ?? '';
      const revisionId = readNonEmptyString(revisionInfo.law_revision_id) ?? undefined;
      const repealStatus = readNonEmptyString(revisionInfo.repeal_status) ?? undefined;
      const currentRevisionStatus =
        readNonEmptyString(revisionInfo.current_revision_status) ?? undefined;
      hits.push({
        lawId,
        lawNum,
        lawTitle,
        promulgationDateYmd,
        ...(revisionId !== undefined ? { revisionId } : {}),
        ...(repealStatus !== undefined ? { repealStatus } : {}),
        ...(currentRevisionStatus !== undefined ? { currentRevisionStatus } : {}),
      });
    }

    return ok(hits);
  },

  parseKeywordSearchJson(rawJson: unknown): Result<readonly EgovKeywordSearchHit[]> {
    if (!isRecord(rawJson) || !Array.isArray(rawJson.items)) {
      return err(
        'UNSUPPORTED_FORMAT',
        'e-Gov 条文キーワード検索 JSON の形式（items 配列）として解釈できません。',
      );
    }

    const hits: EgovKeywordSearchHit[] = [];
    for (const entry of rawJson.items) {
      if (!isRecord(entry)) continue;
      const lawInfo = isRecord(entry.law_info) ? entry.law_info : entry;
      const revisionInfo = isRecord(entry.revision_info) ? entry.revision_info : entry;

      const lawId = readNonEmptyString(lawInfo.law_id);
      const lawTitle = readNonEmptyString(revisionInfo.law_title);
      if (!lawId || !lawTitle) {
        continue;
      }

      const lawNum = readNonEmptyString(lawInfo.law_num) ?? '';
      const promulgationDateYmd = readNonEmptyString(lawInfo.promulgation_date) ?? '';
      const revisionId = readNonEmptyString(revisionInfo.law_revision_id) ?? undefined;
      const repealStatus = readNonEmptyString(revisionInfo.repeal_status) ?? undefined;
      const currentRevisionStatus =
        readNonEmptyString(revisionInfo.current_revision_status) ?? undefined;

      const rawSentences = Array.isArray(entry.sentences) ? entry.sentences : [];
      const snippets: EgovKeywordSnippet[] = [];
      for (const sentence of rawSentences) {
        if (!isRecord(sentence)) continue;
        const rawText = typeof sentence.text === 'string' ? sentence.text : '';
        const cleaned = stripXmlTagsAndNormalize(rawText);
        if (cleaned.length === 0) continue;
        const pos =
          typeof sentence.position === 'number' && Number.isFinite(sentence.position)
            ? sentence.position
            : snippets.length + 1;
        snippets.push({ position: pos, text: cleaned });
      }

      hits.push({
        lawId,
        lawNum,
        lawTitle,
        promulgationDateYmd,
        ...(revisionId !== undefined ? { revisionId } : {}),
        ...(repealStatus !== undefined ? { repealStatus } : {}),
        ...(currentRevisionStatus !== undefined ? { currentRevisionStatus } : {}),
        snippets,
      });
    }

    return ok(hits);
  },

  parseLawDataJson(rawJson: unknown, fetchedAtIso: string): Result<NormalizedLawDocument> {
    if (!isValidIsoTimestamp(fetchedAtIso)) {
      return err(
        'INVALID_INPUT',
        'fetchedAtIso は有効な ISO 8601 日時文字列である必要があります。',
      );
    }
    if (!isRecord(rawJson)) {
      return err('UNSUPPORTED_FORMAT', 'e-Gov 法令本文 JSON はオブジェクトである必要があります。');
    }

    const lawInfo = isRecord(rawJson.law_info) ? rawJson.law_info : {};
    const revisionInfo = isRecord(rawJson.revision_info) ? rawJson.revision_info : {};

    const lawId = readNonEmptyString(lawInfo.law_id);
    const lawTitle = readNonEmptyString(revisionInfo.law_title);
    if (!lawId || !lawTitle) {
      return err(
        'INVALID_INPUT',
        '法令データの必須メタ情報（law_id / law_title）が欠落しています。',
      );
    }

    if (!isRecord(rawJson.law_full_text)) {
      return err('UNSUPPORTED_FORMAT', 'e-Gov 法令本文 JSON に law_full_text 構造が存在しません。');
    }

    const lawNum = readNonEmptyString(lawInfo.law_num) ?? '';
    const revisionId = readNonEmptyString(revisionInfo.law_revision_id) ?? undefined;
    const promulgationDateYmd = readNonEmptyString(lawInfo.promulgation_date) ?? undefined;
    const enforcementDateYmd =
      readNonEmptyString(revisionInfo.amendment_enforcement_date) ??
      readNonEmptyString(revisionInfo.enforcement_date) ??
      undefined;
    const initialRevision = extractRevisionSummaryFromRecord(revisionInfo);
    const revisionHistory = initialRevision ? [initialRevision] : undefined;

    const articles: NormalizedLawArticle[] = [];
    collectJsonArticles(rawJson.law_full_text, articles);
    const structureTree = buildJsonStructureTree(rawJson.law_full_text);

    const officialAttribution = this.formatOfficialAttribution(lawTitle, lawNum, fetchedAtIso);
    return ok({
      lawId,
      lawNum,
      lawTitle,
      ...(revisionId !== undefined ? { revisionId } : {}),
      ...(promulgationDateYmd !== undefined ? { promulgationDateYmd } : {}),
      ...(enforcementDateYmd !== undefined ? { enforcementDateYmd } : {}),
      structureTree,
      ...(revisionHistory !== undefined ? { revisionHistory } : {}),
      articles,
      officialAttribution,
    });
  },

  parseLawDataXml(rawXml: string, fetchedAtIso: string): Result<NormalizedLawDocument> {
    if (typeof rawXml !== 'string' || rawXml.trim().length === 0) {
      return err('INVALID_INPUT', 'XML 文字列が空です。');
    }
    if (!isValidIsoTimestamp(fetchedAtIso)) {
      return err(
        'INVALID_INPUT',
        'fetchedAtIso は有効な ISO 8601 日時文字列である必要があります。',
      );
    }
    if (XML_XXE_FORBIDDEN_RE.test(rawXml) || XML_FORBIDDEN_CONTROL_RE.test(rawXml)) {
      return err(
        'UNSUPPORTED_FORMAT',
        'DOCTYPE / ENTITY 宣言または禁止制御文字を含む XML は処理できません。',
      );
    }
    if (!/<(?:DataRoot|Law)\b/.test(rawXml)) {
      return err('UNSUPPORTED_FORMAT', 'e-Gov 法令 XML のルート構造が見つかりません。');
    }

    const lawId = extractXmlTagText(rawXml, 'LawId');
    const lawTitle = extractXmlTagText(rawXml, 'LawTitle');
    if (!lawId || !lawTitle) {
      return err('INVALID_INPUT', 'XML から必須メタ情報（LawId / LawTitle）を抽出できません。');
    }

    const lawNum = extractXmlTagText(rawXml, 'LawNum') ?? '';
    const revisionId =
      extractXmlTagText(rawXml, 'LawRevisionId') ??
      extractXmlTagText(rawXml, 'RevisionId') ??
      undefined;
    const promulgationDateYmd = extractXmlTagText(rawXml, 'PromulgationDate') ?? undefined;
    const enforcementDateYmd =
      extractXmlTagText(rawXml, 'AmendmentEnforcementDate') ??
      extractXmlTagText(rawXml, 'EnforcementDate') ??
      undefined;
    const revisionHistory: readonly LawRevisionSummary[] | undefined = revisionId
      ? [
          {
            revisionId,
            ...(enforcementDateYmd !== undefined ? { enforcementDateYmd } : {}),
          },
        ]
      : undefined;

    const articles = parseXmlArticles(rawXml);
    const structureTree = parseXmlStructureTree(rawXml);
    const officialAttribution = this.formatOfficialAttribution(lawTitle, lawNum, fetchedAtIso);

    return ok({
      lawId,
      lawNum,
      lawTitle,
      ...(revisionId !== undefined ? { revisionId } : {}),
      ...(promulgationDateYmd !== undefined ? { promulgationDateYmd } : {}),
      ...(enforcementDateYmd !== undefined ? { enforcementDateYmd } : {}),
      structureTree,
      ...(revisionHistory !== undefined ? { revisionHistory } : {}),
      articles,
      officialAttribution,
    });
  },

  parseRevisionsJson(rawJson: unknown): Result<readonly LawRevisionSummary[]> {
    if (!isRecord(rawJson) || !Array.isArray(rawJson.revisions)) {
      return err(
        'UNSUPPORTED_FORMAT',
        'e-Gov 法令改正履歴 JSON の形式（revisions 配列）として解釈できません。',
      );
    }

    if (rawJson.revisions.length === 0) {
      return ok([]);
    }

    const revisions: LawRevisionSummary[] = [];
    for (const entry of rawJson.revisions) {
      if (!isRecord(entry)) {
        return err('UNSUPPORTED_FORMAT', '改正履歴要素の形式が不正です。');
      }
      const parsed = extractRevisionSummaryFromRecord(entry);
      if (!parsed) {
        return err('UNSUPPORTED_FORMAT', '改正履歴要素に必須の law_revision_id が欠落しています。');
      }
      revisions.push(parsed);
    }

    revisions.sort((left, right) => {
      const leftDate = left.enforcementDateYmd ?? '';
      const rightDate = right.enforcementDateYmd ?? '';
      if (leftDate.length > 0 && rightDate.length === 0) return -1;
      if (leftDate.length === 0 && rightDate.length > 0) return 1;
      if (leftDate !== rightDate) {
        return rightDate.localeCompare(leftDate);
      }
      return right.revisionId.localeCompare(left.revisionId);
    });

    return ok(revisions);
  },

  extractArticles(
    lawDoc: NormalizedLawDocument,
    query: LawArticleExtractionQuery,
  ): Result<readonly NormalizedLawArticle[]> {
    const rawArticleNums = Array.isArray(query.articleNums)
      ? query.articleNums
          .map((item) => (typeof item === 'string' ? normalizeArticleNumberQuery(item) : ''))
          .filter((item) => item.length > 0)
      : [];
    const keyword = readNonEmptyString(query.keyword)?.toLowerCase() ?? '';

    if (rawArticleNums.length === 0 && keyword.length === 0) {
      return err('INVALID_INPUT', 'articleNums または keyword のいずれかを指定してください。');
    }

    const maxArticles = query.maxArticles ?? 5;
    if (!Number.isInteger(maxArticles) || maxArticles < 1 || maxArticles > 20) {
      return err('INVALID_INPUT', 'maxArticles は 1〜20 の整数で指定してください。');
    }

    const numSet = new Set(rawArticleNums);
    let matched: NormalizedLawArticle[] = [];

    if (numSet.size > 0) {
      matched = lawDoc.articles.filter((article) =>
        numSet.has(normalizeArticleNumberQuery(article.articleNum)),
      );
    }

    if (matched.length === 0 && keyword.length > 0) {
      matched = lawDoc.articles.filter((article) => {
        const heading = `${article.caption ?? ''} ${article.title}`.toLowerCase();
        if (heading.includes(keyword)) return true;
        return article.paragraphs.some((p) => p.text.toLowerCase().includes(keyword));
      });
    }

    return ok(matched.slice(0, maxArticles));
  },

  buildParagraphCitation(
    lawEntityId: string,
    articleNum: string,
    paragraphNum: number,
  ): Result<{ readonly anchor: string; readonly fullCitation: string }> {
    const trimmedLawId = typeof lawEntityId === 'string' ? lawEntityId.trim() : '';
    if (!LAW_ENTITY_ID_RE.test(trimmedLawId)) {
      return err('INVALID_INPUT', 'lawEntityId は LAW-NNN 形式で指定してください。');
    }

    const trimmedArticleNum = typeof articleNum === 'string' ? articleNum.trim() : '';
    if (!ARTICLE_NUM_RE.test(trimmedArticleNum)) {
      return err('INVALID_INPUT', 'articleNum の形式が不正です（例: 404, 404_2）。');
    }

    if (typeof paragraphNum !== 'number' || !Number.isInteger(paragraphNum) || paragraphNum <= 0) {
      return err('INVALID_INPUT', 'paragraphNum は 1 以上の整数で指定してください。');
    }

    const anchor = `#art${trimmedArticleNum}-p${paragraphNum}`;
    return ok({
      anchor,
      fullCitation: `[${trimmedLawId}${anchor}]`,
    });
  },
};
