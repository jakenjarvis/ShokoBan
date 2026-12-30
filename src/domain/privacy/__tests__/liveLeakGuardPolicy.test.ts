/**
 * Phase 4 (Red) テスト: D-20 LiveLeakGuardPolicy
 * SSOT: docs/interfaces/D20-live-leak-guard-policy.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D20-C01..C04, D20-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { liveLeakGuardPolicy } from '../liveLeakGuardPolicy';
import type { PseudonymRule } from '../pseudonymMappingEngine.contract';

const SAMPLE_RULES: readonly PseudonymRule[] = [
  {
    id: 'r1',
    sourceText: '山田太郎',
    replacementText: '相手方A',
    category: 'person',
    scope: 'case',
  },
  {
    id: 'r2',
    sourceText: '渋谷マンション敷金紛争',
    replacementText: '事案A',
    category: 'other',
    scope: 'case',
  },
];

describe('D-20: LiveLeakGuardPolicy', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D20-C01: resolveNeutralDocumentTitle は実名・事案名を一切含まない固定中立タイトルを返す', () => {
      // Act
      const title = liveLeakGuardPolicy.resolveNeutralDocumentTitle();

      // Assert
      expect(title).toBe('証拠番（ShokoBan）— 仮名表示保護中');
    });

    it('[Confirmation] D20-C02: sanitizeOperationalText は実名・事案名・未登録電話番号を含む運用文言を必ず伏字化する', () => {
      // Act
      const result = liveLeakGuardPolicy.sanitizeOperationalText(
        'エラー: 渋谷マンション敷金紛争 / 山田太郎_契約書.pdf (TEL 090-1234-5678) の読込に失敗',
        SAMPLE_RULES,
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).not.toContain('山田太郎');
        expect(result.value).not.toContain('渋谷マンション敷金紛争');
        expect(result.value).not.toContain('090-1234-5678');
        expect(result.value).toContain('相手方A');
        expect(result.value).toContain('事案A');
      }
    });

    it('[Confirmation] D20-C03: evaluateThumbnailShield は未黒塗り画像/PDFに mustBlur=true、焼き込み済・非視覚MIMEに mustBlur=false を返す', () => {
      // Act
      const rawImage = liveLeakGuardPolicy.evaluateThumbnailShield({
        mimeType: 'image/jpeg',
        hasBurnedInRedactionPreview: false,
      });
      const rawPdf = liveLeakGuardPolicy.evaluateThumbnailShield({
        mimeType: 'application/pdf',
        hasBurnedInRedactionPreview: false,
      });
      const burnedImage = liveLeakGuardPolicy.evaluateThumbnailShield({
        mimeType: 'image/png',
        hasBurnedInRedactionPreview: true,
      });
      const textFile = liveLeakGuardPolicy.evaluateThumbnailShield({
        mimeType: 'text/plain',
        hasBurnedInRedactionPreview: false,
      });

      // Assert
      expect(rawImage.mustBlur).toBe(true);
      expect(rawImage.reason).not.toBeNull();
      expect(rawPdf.mustBlur).toBe(true);
      expect(burnedImage.mustBlur).toBe(false);
      expect(textFile.mustBlur).toBe(false);
    });

    it('[Confirmation] D20-C04: auditUrlForLeak は中立ハッシュ URL に対して safe=true, leakedTerms=[] を返す', () => {
      // Act
      const audit = liveLeakGuardPolicy.auditUrlForLeak('/cases/case_123#e-001', [
        '山田太郎',
        '渋谷マンション敷金紛争',
      ]);

      // Assert
      expect(audit.safe).toBe(true);
      expect(audit.leakedTerms).toEqual([]);
    });
  });

  describe('[Falsification] 破壊的テスト・URLエンコード漏洩・不正ルール・破損パーセント記号', () => {
    it('[Falsification #11] D20-F01: URL に生文字・1重/2重パーセントエンコードで混入した実名を検出する', () => {
      // Arrange
      const encodedOnce = encodeURIComponent('山田太郎');
      const encodedTwice = encodeURIComponent(encodedOnce);

      // Act
      const rawAudit = liveLeakGuardPolicy.auditUrlForLeak('/cases/山田太郎', ['山田太郎']);
      const onceAudit = liveLeakGuardPolicy.auditUrlForLeak(`/cases?q=${encodedOnce}`, [
        '山田太郎',
      ]);
      const twiceAudit = liveLeakGuardPolicy.auditUrlForLeak(`/cases?q=${encodedTwice}`, [
        '山田太郎',
      ]);

      // Assert
      for (const audit of [rawAudit, onceAudit, twiceAudit]) {
        expect(audit.safe).toBe(false);
        expect(audit.leakedTerms).toContain('山田太郎');
      }
    });

    it('[Falsification #1/#3] D20-F02: 空 sourceText ルールは INVALID_INPUT を返し、不正パーセント記号 %ZZ を含む URL でも例外送出せず安全判定する', () => {
      // Act
      const badRulesRes = liveLeakGuardPolicy.sanitizeOperationalText('テスト', [
        { id: 'bad', sourceText: '', replacementText: 'X', category: 'person', scope: 'case' },
      ]);
      const malformedUrlAudit = liveLeakGuardPolicy.auditUrlForLeak('/cases/%ZZ/山田太郎', [
        '山田太郎',
      ]);

      // Assert
      expect(badRulesRes.ok).toBe(false);
      if (!badRulesRes.ok) {
        expect(badRulesRes.error.code).toBe('INVALID_INPUT');
      }
      expect(malformedUrlAudit.safe).toBe(false);
      expect(malformedUrlAudit.leakedTerms).toContain('山田太郎');
    });
  });
});
