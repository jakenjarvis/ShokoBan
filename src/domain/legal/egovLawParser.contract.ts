/**
 * IF契約 D-21: EgovLawParser
 * 参照IF定義書: docs/interfaces/D21-egov-law-parser.md
 * 所属抽象層: pure-logic-boundary (domain-legal)
 */
import type { Result } from '../common/contracts';

export interface EgovLawSearchHit {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly promulgationDateYmd: string;
  readonly revisionId?: string;
  readonly repealStatus?: string;
  readonly currentRevisionStatus?: string;
}

export interface EgovKeywordSnippet {
  readonly position: number;
  readonly text: string;
}

export interface EgovKeywordSearchHit {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly promulgationDateYmd: string;
  readonly revisionId?: string;
  readonly repealStatus?: string;
  readonly currentRevisionStatus?: string;
  readonly snippets: readonly EgovKeywordSnippet[];
}

export interface LawArticleExtractionQuery {
  readonly articleNums?: readonly string[];
  readonly keyword?: string;
  readonly maxArticles?: number;
}

export interface NormalizedLawParagraph {
  readonly paragraphNum: number;
  readonly anchor: string;
  readonly text: string;
}

export interface NormalizedLawArticle {
  readonly articleNum: string;
  readonly caption?: string;
  readonly title: string;
  readonly paragraphs: readonly NormalizedLawParagraph[];
}

export type LawTreeNodeKind =
  | 'part'
  | 'chapter'
  | 'section'
  | 'subsection'
  | 'division'
  | 'article';

export interface NormalizedLawTreeNode {
  readonly kind: LawTreeNodeKind;
  readonly num: string;
  readonly title: string;
  readonly articleNum?: string;
  readonly children: readonly NormalizedLawTreeNode[];
}

export interface LawRevisionSummary {
  readonly revisionId: string;
  readonly amendmentLawTitle?: string;
  readonly amendmentLawNum?: string;
  readonly amendmentPromulgateDateYmd?: string;
  readonly enforcementDateYmd?: string;
  readonly currentRevisionStatus?: string;
}

export interface NormalizedLawDocument {
  readonly lawId: string;
  readonly lawNum: string;
  readonly lawTitle: string;
  readonly revisionId?: string;
  readonly promulgationDateYmd?: string;
  readonly enforcementDateYmd?: string;
  readonly structureTree?: readonly NormalizedLawTreeNode[];
  readonly revisionHistory?: readonly LawRevisionSummary[];
  readonly articles: readonly NormalizedLawArticle[];
  readonly officialAttribution: string;
}

export interface EgovLawParser {
  parseSearchJson(rawJson: unknown): Result<readonly EgovLawSearchHit[]>;
  parseKeywordSearchJson(rawJson: unknown): Result<readonly EgovKeywordSearchHit[]>;
  parseLawDataJson(rawJson: unknown, fetchedAtIso: string): Result<NormalizedLawDocument>;
  parseLawDataXml(rawXml: string, fetchedAtIso: string): Result<NormalizedLawDocument>;
  parseRevisionsJson(rawJson: unknown): Result<readonly LawRevisionSummary[]>;
  extractArticles(
    document: NormalizedLawDocument,
    query: LawArticleExtractionQuery,
  ): Result<readonly NormalizedLawArticle[]>;
  buildParagraphCitation(
    lawEntityId: string,
    articleNum: string,
    paragraphNum: number,
  ): Result<{ readonly anchor: string; readonly fullCitation: string }>;
  formatOfficialAttribution(lawTitle: string, lawNum: string, fetchedAtIso: string): string;
}
