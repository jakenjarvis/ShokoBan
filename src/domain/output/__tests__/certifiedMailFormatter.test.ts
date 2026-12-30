/**
 * Phase 4 (Red) テスト: D-24 CertifiedMailFormatter
 * SSOT: docs/interfaces/D24-certified-mail-formatter.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D24-C01, D24-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { certifiedMailFormatter } from '../certifiedMailFormatter';

describe('D-24: CertifiedMailFormatter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D24-C01: formatCertifiedMail は書記素単位で 20 字折返し・26 行改ページしサロゲートペア漢字を分断しない', () => {
      // Arrange
      const exactly20 = 'あ'.repeat(20);
      const surrogate21 = `${'𩸽'.repeat(20)}末`;
      const lines27 = Array.from({ length: 27 }, (_, idx) => `第${idx + 1}行の本文`).join('\n');

      // Act
      const res20 = certifiedMailFormatter.formatCertifiedMail(exactly20);
      const res21 = certifiedMailFormatter.formatCertifiedMail(surrogate21);
      const res27 = certifiedMailFormatter.formatCertifiedMail(lines27);

      // Assert
      expect(res20.ok && res21.ok && res27.ok).toBe(true);
      if (res20.ok && res21.ok && res27.ok) {
        expect(res20.value.totalPages).toBe(1);
        expect(res20.value.pages[0]).toHaveLength(1);
        expect(res20.value.totalCharacters).toBe(20);

        expect(res21.value.pages[0]).toHaveLength(2);
        expect(res21.value.pages[0]?.[0]).toBe('𩸽'.repeat(20));
        expect(res21.value.pages[0]?.[1]).toBe('末');
        expect(res21.value.totalCharacters).toBe(21);

        expect(res27.value.totalPages).toBe(2);
        expect(res27.value.pages[0]).toHaveLength(26);
        expect(res27.value.pages[1]).toHaveLength(1);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空本文・不正オプション・不許可文字検知', () => {
    it('[Falsification #1/#2] D24-F01: 空本文・空白のみ・maxCharsPerLine<=0・maxLinesPerPage<=0 は INVALID_INPUT を返す', () => {
      // Act
      const emptyText = certifiedMailFormatter.formatCertifiedMail('   ');
      const zeroChars = certifiedMailFormatter.formatCertifiedMail('通知書', {
        maxCharsPerLine: 0,
      });
      const zeroLines = certifiedMailFormatter.formatCertifiedMail('通知書', {
        maxLinesPerPage: 0,
      });

      // Assert
      for (const failure of [emptyText, zeroChars, zeroLines]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #3] D24-F02: 絵文字・制御文字の混入を disallowedCharacters と warnings へ漏れなく報告する', () => {
      // Act
      const result = certifiedMailFormatter.formatCertifiedMail('返還を求めます😀\u0007');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.disallowedCharacters).toContain('😀');
        expect(result.value.warnings.length).toBeGreaterThan(0);
      }
    });
  });

  describe('v1.4 Rev.2 (REQ-102): e内容証明（電子内容証明サービス）独立規格検証', () => {
    const validDraftBase = {
      title: '貸金返還請求書',
      documentDateText: '令和8年5月1日',
      sender: { name: '山田太郎', address: '東京都千代田区霞が関1-1-1' },
      recipient: { name: '佐藤花子', address: '大阪府大阪市北区中之島1-1-1' },
      bodyText: '本書面により、令和7年10月1日に貸し付けた金50万円の返還を請求します。',
    };

    it('[Confirmation] D24-C04: getDefaultECertifiedMailSettings と evaluateECertifiedMail がA4縦横書き・横縦書きの既定設定と適合計画を返す', () => {
      const portraitDefaults =
        certifiedMailFormatter.getDefaultECertifiedMailSettings('a4-portrait-horizontal');
      const landscapeDefaults =
        certifiedMailFormatter.getDefaultECertifiedMailSettings('a4-landscape-vertical');

      expect(portraitDefaults).toEqual({
        orientation: 'a4-portrait-horizontal',
        fontSizePt: 10.5,
        stampMarginEdge: 'top',
        marginsMm: { topMm: 70, bottomMm: 20, leftMm: 20, rightMm: 20 },
      });
      expect(landscapeDefaults).toEqual({
        orientation: 'a4-landscape-vertical',
        fontSizePt: 10.5,
        stampMarginEdge: 'left',
        marginsMm: { topMm: 20, bottomMm: 20, leftMm: 70, rightMm: 20 },
      });

      const portraitRes = certifiedMailFormatter.evaluateECertifiedMail({
        ...portraitDefaults,
        ...validDraftBase,
      });
      const landscapeRes = certifiedMailFormatter.evaluateECertifiedMail({
        ...landscapeDefaults,
        ...validDraftBase,
      });

      expect(portraitRes.ok && landscapeRes.ok).toBe(true);
      if (portraitRes.ok) {
        expect(portraitRes.value.compliant).toBe(true);
        expect(portraitRes.value.issues).toEqual([]);
        expect(portraitRes.value.pageWidthMm).toBe(210);
        expect(portraitRes.value.pageHeightMm).toBe(297);
        expect(portraitRes.value.estimatedPages).toBe(1);
        expect(portraitRes.value.maxAllowedPages).toBe(5);
        expect(portraitRes.value.submissionChecklist.length).toBeGreaterThanOrEqual(4);
        expect(portraitRes.value.officialPortalUrl).toBe(
          'https://www.post.japanpost.jp/service/enaiyo/index.html',
        );
      }
      if (landscapeRes.ok) {
        expect(landscapeRes.value.compliant).toBe(true);
        expect(landscapeRes.value.pageWidthMm).toBe(297);
        expect(landscapeRes.value.pageHeightMm).toBe(210);
        expect(landscapeRes.value.estimatedPages).toBeLessThanOrEqual(5);
      }
    });

    it('[Confirmation] D24-C05: 書面20字×26行と独立計算され、ちょうど5枚境界は compliant: true で合格する', () => {
      const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();
      const probe = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
      });
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;

      const { estimatedCharsPerLine, estimatedLinesPerPage } = probe.value;
      // Target exact 5 pages by filling body lines (accounting for title/date/party overhead of 8 lines)
      const bodyLinesForFivePages = Math.max(1, estimatedLinesPerPage * 5 - 8);
      const exactFivePageBody = Array.from({ length: bodyLinesForFivePages }, (_, idx) =>
        `行${idx + 1}`.padEnd(Math.min(10, estimatedCharsPerLine), 'あ'),
      ).join('\n');

      const fivePageRes = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        bodyText: exactFivePageBody,
      });
      expect(fivePageRes.ok).toBe(true);
      if (fivePageRes.ok) {
        expect(fivePageRes.value.estimatedPages).toBe(5);
        expect(fivePageRes.value.compliant).toBe(true);
        expect(fivePageRes.value.issues.filter((i) => i.code === 'PAGE_LIMIT_EXCEEDED')).toEqual(
          [],
        );
      }

      // Verify paper 20x26 non-regression
      const paperRes = certifiedMailFormatter.formatCertifiedMail('あ'.repeat(20));
      expect(paperRes.ok && paperRes.value.totalPages === 1).toBe(true);
    });

    it('[Falsification] D24-F04: 日本郵便e内容証明の公式制約7種すべての違反を正確なcodeで検出する', () => {
      const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();

      // 1. FONT_SIZE_OUT_OF_RANGE (10.4 / 10.5 / 145 / 145.1)
      const fontTooSmall = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        fontSizePt: 10.4,
      });
      const fontMinOk = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        fontSizePt: 10.5,
      });
      const fontMaxOk = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        fontSizePt: 145,
      });
      const fontTooLarge = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        fontSizePt: 145.1,
      });
      expect(
        fontTooSmall.ok &&
          !fontTooSmall.value.compliant &&
          fontTooSmall.value.issues.some((i) => i.code === 'FONT_SIZE_OUT_OF_RANGE'),
      ).toBe(true);
      expect(
        fontMinOk.ok && !fontMinOk.value.issues.some((i) => i.code === 'FONT_SIZE_OUT_OF_RANGE'),
      ).toBe(true);
      expect(
        fontMaxOk.ok && !fontMaxOk.value.issues.some((i) => i.code === 'FONT_SIZE_OUT_OF_RANGE'),
      ).toBe(true);
      expect(
        fontTooLarge.ok &&
          fontTooLarge.value.issues.some((i) => i.code === 'FONT_SIZE_OUT_OF_RANGE'),
      ).toBe(true);

      // 2. MARGIN_TOO_NARROW (0 / 14.9 / 15)
      const marginZero = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        marginsMm: { ...defaults.marginsMm, leftMm: 0 },
      });
      const marginNarrow = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        marginsMm: { ...defaults.marginsMm, rightMm: 14.9 },
      });
      const marginOk = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        marginsMm: { topMm: 70, bottomMm: 15, leftMm: 15, rightMm: 15 },
      });
      expect(
        marginZero.ok &&
          !marginZero.value.compliant &&
          marginZero.value.issues.some((i) => i.code === 'MARGIN_TOO_NARROW'),
      ).toBe(true);
      expect(
        marginNarrow.ok && marginNarrow.value.issues.some((i) => i.code === 'MARGIN_TOO_NARROW'),
      ).toBe(true);
      expect(
        marginOk.ok && !marginOk.value.issues.some((i) => i.code === 'MARGIN_TOO_NARROW'),
      ).toBe(true);

      // 3. STAMP_MARGIN_TOO_NARROW (69.9 / 70)
      const stampNarrow = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        marginsMm: { ...defaults.marginsMm, topMm: 69.9 },
      });
      expect(
        stampNarrow.ok &&
          !stampNarrow.value.compliant &&
          stampNarrow.value.issues.some((i) => i.code === 'STAMP_MARGIN_TOO_NARROW'),
      ).toBe(true);

      // 4. PAGE_LIMIT_EXCEEDED (>= 6 pages)
      const overFivePages = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        bodyText: Array.from({ length: 300 }, (_, i) => `第${i + 1}項の請求事項です。`).join('\n'),
      });
      expect(
        overFivePages.ok &&
          !overFivePages.value.compliant &&
          overFivePages.value.estimatedPages >= 6 &&
          overFivePages.value.issues.some((i) => i.code === 'PAGE_LIMIT_EXCEEDED'),
      ).toBe(true);

      // 5. MISSING_REQUIRED_PARTY_FIELD
      const missingParty = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        sender: { name: '   ', address: '東京都' },
      });
      expect(
        missingParty.ok &&
          !missingParty.value.compliant &&
          missingParty.value.issues.some((i) => i.code === 'MISSING_REQUIRED_PARTY_FIELD'),
      ).toBe(true);

      // 6. DISALLOWED_CHARACTER
      const disallowedChar = certifiedMailFormatter.evaluateECertifiedMail({
        ...defaults,
        ...validDraftBase,
        bodyText: '請求します😀\u0007',
      });
      expect(
        disallowedChar.ok &&
          !disallowedChar.value.compliant &&
          disallowedChar.value.disallowedCharacters.includes('😀') &&
          disallowedChar.value.issues.some((i) => i.code === 'DISALLOWED_CHARACTER'),
      ).toBe(true);

      // 7. FORBIDDEN_EMBEDDED_STRUCTURE
      const embeddedStructures = [
        '![添付](https://example.com/a.png)',
        '<img src="x" />',
        '<object data="x"></object>',
        '<iframe src="https://example.com"></iframe>',
        '| 列1 | 列2 |\n|---|---|\n| a | b |',
        'data:image/png;base64,AAAA',
      ];
      for (const body of embeddedStructures) {
        const res = certifiedMailFormatter.evaluateECertifiedMail({
          ...defaults,
          ...validDraftBase,
          bodyText: body,
        });
        expect(res.ok && !res.value.compliant).toBe(true);
        if (res.ok) {
          expect(res.value.issues.some((i) => i.code === 'FORBIDDEN_EMBEDDED_STRUCTURE')).toBe(
            true,
          );
        }
      }
    });

    it('[Falsification] D24-F05: 構造不正入力（負の余白・非文字列documentDateText・印刷可能領域ゼロ以下等）は INVALID_INPUT を返す', () => {
      const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();
      const badInputs: readonly unknown[] = [
        null,
        { ...defaults, ...validDraftBase, orientation: 'invalid' },
        { ...defaults, ...validDraftBase, stampMarginEdge: 'center' },
        { ...defaults, ...validDraftBase, fontSizePt: Number.NaN },
        { ...defaults, ...validDraftBase, fontSizePt: 0 },
        { ...defaults, ...validDraftBase, marginsMm: { ...defaults.marginsMm, leftMm: -1 } },
        {
          ...defaults,
          ...validDraftBase,
          marginsMm: { topMm: 200, bottomMm: 100, leftMm: 20, rightMm: 20 },
        },
        { ...defaults, ...validDraftBase, documentDateText: 20260501 },
        { ...defaults, ...validDraftBase, bodyText: '   ' },
      ];

      for (const bad of badInputs) {
        const res = certifiedMailFormatter.evaluateECertifiedMail(
          bad as Parameters<typeof certifiedMailFormatter.evaluateECertifiedMail>[0],
        );
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
