/**
 * Phase 5 (Red) テスト: B-15 ECertifiedMailDocxAdapter
 * SSOT: docs/interfaces/B15-e-certified-mail-docx-adapter.md
 * テスト設計: docs/TEST_DESIGN.md §28.1 (B15-C01..C02, B15-F01..F02)
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { certifiedMailFormatter } from '../../../domain/output/certifiedMailFormatter';
import type { ECertifiedMailDocumentPlan } from '../../../domain/output/certifiedMailFormatter.contract';
import { eCertifiedMailDocxAdapter } from '../eCertifiedMailDocxAdapter';
import { DOCX_MIME_TYPE } from '../eCertifiedMailDocxAdapter.contract';

function makeValidPlan(
  orientation: 'a4-portrait-horizontal' | 'a4-landscape-vertical' = 'a4-portrait-horizontal',
  overrides?: Partial<{
    title: string;
    bodyText: string;
    senderName: string;
  }>,
): ECertifiedMailDocumentPlan {
  const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings(orientation);
  const res = certifiedMailFormatter.evaluateECertifiedMail({
    ...defaults,
    title: overrides?.title ?? '貸金返還請求書',
    documentDateText: '令和8年5月1日',
    sender: { name: overrides?.senderName ?? '山田太郎', address: '東京都千代田区霞が関1-1-1' },
    recipient: { name: '佐藤花子', address: '大阪府大阪市北区中之島1-1-1' },
    bodyText: overrides?.bodyText ?? '貸付金50万円の返還を求めます。',
  });
  if (!res.ok) {
    throw new Error(`Fixture setup failed: ${res.error.message}`);
  }
  return res.value;
}

describe('B-15: ECertifiedMailDocxAdapter (v1.4 Phase 5 Red)', () => {
  describe('[Confirmation] 仕様準拠の OOXML .docx 生成', () => {
    it('[Confirmation] B15-C01: 縦横書き・横縦書きの双方で有効ZIP構造（必須5ファイル）・用紙寸法・余白twips・文字方向・フォントhalf-pointsを出力する', async () => {
      const portraitPlan = makeValidPlan('a4-portrait-horizontal');
      const landscapePlan = makeValidPlan('a4-landscape-vertical');

      const portraitRes = await eCertifiedMailDocxAdapter.generateDocx({
        plan: portraitPlan,
        fileNameBase: 'notice-portrait',
      });
      const landscapeRes = await eCertifiedMailDocxAdapter.generateDocx({
        plan: landscapePlan,
        fileNameBase: 'notice-landscape',
      });

      expect(portraitRes.ok && landscapeRes.ok).toBe(true);
      if (!portraitRes.ok || !landscapeRes.ok) return;

      expect(portraitRes.value.mimeType).toBe(DOCX_MIME_TYPE);
      expect(portraitRes.value.fileName).toBe('notice-portrait.docx');
      expect(portraitRes.value.estimatedPages).toBe(portraitPlan.estimatedPages);
      // ZIP magic bytes PK\x03\x04
      expect(Array.from(portraitRes.value.docxBytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

      const requiredEntries = [
        '[Content_Types].xml',
        '_rels/.rels',
        'word/_rels/document.xml.rels',
        'word/styles.xml',
        'word/document.xml',
      ];
      const portraitZip = await JSZip.loadAsync(portraitRes.value.docxBytes);
      for (const entry of requiredEntries) {
        expect(portraitZip.file(entry)).not.toBeNull();
      }
      const portraitDocXml = (await portraitZip.file('word/document.xml')?.async('string')) ?? '';
      const portraitStylesXml = (await portraitZip.file('word/styles.xml')?.async('string')) ?? '';
      expect(portraitDocXml).toContain('w:w="11906"');
      expect(portraitDocXml).toContain('w:h="16838"');
      expect(portraitDocXml).toContain('<w:sz w:val="21"/>');
      expect(portraitDocXml).toContain('w:eastAsia="ＭＳ 明朝"');
      expect(portraitStylesXml).toContain('w:eastAsia="ＭＳ 明朝"');
      expect(portraitDocXml).not.toContain('w:val="tbRl"');

      const landscapeZip = await JSZip.loadAsync(landscapeRes.value.docxBytes);
      const landscapeDocXml = (await landscapeZip.file('word/document.xml')?.async('string')) ?? '';
      expect(landscapeDocXml).toContain('w:w="16838"');
      expect(landscapeDocXml).toContain('w:h="11906"');
      expect(landscapeDocXml).toContain('w:orient="landscape"');
      expect(landscapeDocXml).toContain('<w:textDirection w:val="tbRl"/>');
    });

    it('[Confirmation] B15-C02: 図表要素ゼロ・XML 5特殊文字エスケープ・パストラバーサル除去サニタイズを満たす', async () => {
      const plan = makeValidPlan('a4-portrait-horizontal', {
        title: '通知 <重要> & "確認"',
        bodyText: "金額は A < B & C > 'D' です。",
        senderName: '山田 & 佐藤',
      });

      const res = await eCertifiedMailDocxAdapter.generateDocx({
        plan,
        fileNameBase: '../../evil\\name:*\u0000\u001F\u007F.docx',
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.value.fileName.endsWith('.docx')).toBe(true);
      expect(res.value.fileName.endsWith('.docx.docx')).toBe(false);
      expect(res.value.fileName).not.toMatch(/[\\/:*?"<>|]|\.\./);
      expect(
        Array.from(res.value.fileName).some((ch) => {
          const code = ch.charCodeAt(0);
          return code <= 0x1f || code === 0x7f;
        }),
      ).toBe(false);

      const zip = await JSZip.loadAsync(res.value.docxBytes);
      const docXml = (await zip.file('word/document.xml')?.async('string')) ?? '';
      expect(docXml).not.toContain('<w:drawing');
      expect(docXml).not.toContain('<w:pict');
      expect(docXml).not.toContain('<w:tbl');
      expect(docXml).toContain('&amp;');
      expect(docXml).toContain('&lt;重要&gt;');
      expect(docXml).toContain('&quot;確認&quot;');
      expect(docXml).toContain('&apos;D&apos;');
    });
  });

  describe('[Falsification] 異常系・非準拠計画の防御的拒否', () => {
    it('[Falsification] B15-F01: compliant: false または estimatedPages > 5 の計画は INVARIANT_VIOLATION で拒否する', async () => {
      const base = makeValidPlan('a4-portrait-horizontal');
      const nonCompliant: ECertifiedMailDocumentPlan = { ...base, compliant: false };
      const overLimit: ECertifiedMailDocumentPlan = { ...base, compliant: true, estimatedPages: 6 };

      const r1 = await eCertifiedMailDocxAdapter.generateDocx({ plan: nonCompliant });
      const r2 = await eCertifiedMailDocxAdapter.generateDocx({ plan: overLimit });

      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.error.code).toBe('INVARIANT_VIOLATION');
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.error.code).toBe('INVARIANT_VIOLATION');
    });

    it('[Falsification] B15-F02: null計画・空paragraphs・非正fontSizePt・負の余白は INVALID_INPUT で拒否する', async () => {
      const base = makeValidPlan('a4-portrait-horizontal');
      const badInputs: readonly unknown[] = [
        null,
        { plan: null },
        { plan: { ...base, paragraphs: [] } },
        { plan: { ...base, fontSizePt: 0 } },
        { plan: { ...base, fontSizePt: Number.NaN } },
        { plan: { ...base, marginsMm: { ...base.marginsMm, topMm: -5 } } },
        { plan: { ...base, pageWidthMm: 0 } },
        { plan: { ...base, pageHeightMm: -10 } },
        { plan: { ...base, pageWidthMm: Number.NaN } },
      ];

      for (const bad of badInputs) {
        const res = await eCertifiedMailDocxAdapter.generateDocx(
          bad as Parameters<typeof eCertifiedMailDocxAdapter.generateDocx>[0],
        );
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
