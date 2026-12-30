/**
 * 実装 B-15: ECertifiedMailDocxAdapter
 * 参照IF定義書: docs/interfaces/B15-e-certified-mail-docx-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import JSZip from 'jszip';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import {
  E_CERTIFIED_MAIL_MAX_PAGES,
  type ECertifiedMailDocumentPlan,
} from '../../domain/output/certifiedMailFormatter.contract';
import {
  DOCX_MIME_TYPE,
  type ECertifiedMailDocxAdapter,
  type ECertifiedMailDocxOutput,
} from './eCertifiedMailDocxAdapter.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function mmToTwips(mm: number): number {
  return Math.round((mm * 1440) / 25.4);
}

function ptToHalfPoints(pt: number): number {
  return Math.round(pt * 2);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFileName(rawBase?: string): string {
  const base = typeof rawBase === 'string' ? rawBase.trim() : '';
  const withoutDocxExt = base.replace(/\.docx$/i, '');
  const cleaned = withoutDocxExt
    // biome-ignore lint/suspicious/noControlCharactersInRegex: ファイル名のASCII制御文字を除去
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\.\./g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^[_.\s-]+|[_.\s-]+$/g, '')
    .slice(0, 80);
  const safeBase = cleaned.length > 0 ? cleaned : 'e-certified-mail';
  return `${safeBase}.docx`;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validatePlanStructure(plan: ECertifiedMailDocumentPlan): string | null {
  if (!plan || typeof plan !== 'object') {
    return 'ECertifiedMailDocumentPlan が不正です。';
  }
  if (!Array.isArray(plan.paragraphs) || plan.paragraphs.length === 0) {
    return '出力対象の段落（paragraphs）が空です。';
  }
  if (!isPositiveFinite(plan.pageWidthMm) || !isPositiveFinite(plan.pageHeightMm)) {
    return 'pageWidthMm と pageHeightMm は正の有限数である必要があります。';
  }
  if (!isPositiveFinite(plan.fontSizePt)) {
    return 'fontSizePt は正の有限数である必要があります。';
  }
  if (
    !plan.marginsMm ||
    !isNonNegativeFinite(plan.marginsMm.topMm) ||
    !isNonNegativeFinite(plan.marginsMm.bottomMm) ||
    !isNonNegativeFinite(plan.marginsMm.leftMm) ||
    !isNonNegativeFinite(plan.marginsMm.rightMm)
  ) {
    return 'marginsMm に負または非有限の値が含まれています。';
  }
  return null;
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

function buildStylesXml(halfPoints: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="ＭＳ 明朝" w:hAnsi="ＭＳ 明朝" w:eastAsia="ＭＳ 明朝" w:cs="ＭＳ 明朝"/>
        <w:sz w:val="${halfPoints}"/>
        <w:szCs w:val="${halfPoints}"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr>
      <w:rFonts w:ascii="ＭＳ 明朝" w:hAnsi="ＭＳ 明朝" w:eastAsia="ＭＳ 明朝" w:cs="ＭＳ 明朝"/>
      <w:sz w:val="${halfPoints}"/>
      <w:szCs w:val="${halfPoints}"/>
    </w:rPr>
  </w:style>
</w:styles>`;
}

function buildDocumentXml(plan: ECertifiedMailDocumentPlan): string {
  const halfPoints = ptToHalfPoints(plan.fontSizePt);
  const lineTwips = Math.round(plan.fontSizePt * 1.4 * 20);
  const isLandscapeVertical = plan.orientation === 'a4-landscape-vertical';
  const pgWidth = isLandscapeVertical ? 16838 : 11906;
  const pgHeight = isLandscapeVertical ? 11906 : 16838;

  const pgSzTag = isLandscapeVertical
    ? `<w:pgSz w:w="${pgWidth}" w:h="${pgHeight}" w:orient="landscape"/>`
    : `<w:pgSz w:w="${pgWidth}" w:h="${pgHeight}"/>`;

  const topTwips = mmToTwips(plan.marginsMm.topMm);
  const bottomTwips = mmToTwips(plan.marginsMm.bottomMm);
  const leftTwips = mmToTwips(plan.marginsMm.leftMm);
  const rightTwips = mmToTwips(plan.marginsMm.rightMm);
  const textDirectionTag = isLandscapeVertical ? '\n      <w:textDirection w:val="tbRl"/>' : '';

  const paragraphXml = plan.paragraphs
    .map((line) => {
      const escaped = escapeXml(line);
      return `    <w:p>
      <w:pPr>
        <w:spacing w:before="0" w:after="0" w:line="${lineTwips}" w:lineRule="exact"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="ＭＳ 明朝" w:hAnsi="ＭＳ 明朝" w:eastAsia="ＭＳ 明朝" w:cs="ＭＳ 明朝"/>
          <w:sz w:val="${halfPoints}"/>
          <w:szCs w:val="${halfPoints}"/>
        </w:rPr>
        <w:t xml:space="preserve">${escaped}</w:t>
      </w:r>
    </w:p>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
${paragraphXml}
    <w:sectPr>
      ${pgSzTag}
      <w:pgMar w:top="${topTwips}" w:right="${rightTwips}" w:bottom="${bottomTwips}" w:left="${leftTwips}" w:header="0" w:footer="0" w:gutter="0"/>${textDirectionTag}
    </w:sectPr>
  </w:body>
</w:document>`;
}

export const eCertifiedMailDocxAdapter: ECertifiedMailDocxAdapter = {
  async generateDocx(input): Promise<Result<ECertifiedMailDocxOutput>> {
    if (!input || typeof input !== 'object') {
      return err('INVALID_INPUT', 'generateDocx の入力が不正です。');
    }

    const structureErr = validatePlanStructure(input.plan);
    if (structureErr) {
      return err('INVALID_INPUT', structureErr);
    }

    if (!input.plan.compliant || input.plan.estimatedPages > E_CERTIFIED_MAIL_MAX_PAGES) {
      return err(
        'INVARIANT_VIOLATION',
        'e内容証明の公式制約を満たさない計画からは .docx を出力できません。',
      );
    }

    const halfPoints = ptToHalfPoints(input.plan.fontSizePt);
    const zip = new JSZip();
    zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
    zip.file('_rels/.rels', ROOT_RELS_XML);
    zip.file('word/_rels/document.xml.rels', DOCUMENT_RELS_XML);
    zip.file('word/styles.xml', buildStylesXml(halfPoints));
    zip.file('word/document.xml', buildDocumentXml(input.plan));

    let docxBytes: Uint8Array;
    try {
      docxBytes = await zip.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE',
        mimeType: DOCX_MIME_TYPE,
      });
    } catch {
      return err('EXTERNAL_IO_ERROR', 'Word（.docx）アーカイブの生成に失敗しました。');
    }

    return ok({
      fileName: sanitizeFileName(input.fileNameBase),
      docxBytes,
      mimeType: DOCX_MIME_TYPE,
      estimatedPages: input.plan.estimatedPages,
    });
  },
};
