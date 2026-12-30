/**
 * Phase 4 (Red) テスト: D-09 DocumentRevisionEngine
 * SSOT: docs/interfaces/D09-document-revision-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D09-C01..C03, D09-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { DualHashDigest } from '../../common/contracts';
import { dualHashDigestEngine } from '../../crypto/dualHashDigestEngine';
import { documentRevisionEngine } from '../documentRevisionEngine';
import type { DocumentRecord, ReusableTemplateSpec } from '../documentRevisionEngine.contract';

const DIGEST_V1: DualHashDigest = {
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  sha512:
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
};

const DIGEST_V2: DualHashDigest = {
  sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  sha512:
    'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
};

function makeEmptyDoc(format: DocumentRecord['format'] = 'markdown-canvas'): DocumentRecord {
  return {
    documentId: 'DOC-001',
    title: '訴状ドラフト',
    format,
    currentVersion: 0,
    checkedOutAtIso: null,
    revisions: [],
  };
}

describe('D-09: DocumentRevisionEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D09-C01: appendRevision は各フォーマット整合ペイロードで版番号を 1->2 と単調増加させ過去版を不変保持する', () => {
      // Arrange
      const mdDoc = makeEmptyDoc('markdown-canvas');
      const linkDoc = makeEmptyDoc('google-docs-link');

      // Act
      const v1 = documentRevisionEngine.appendRevision(mdDoc, {
        contentDigest: DIGEST_V1,
        summary: '初版作成',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: '# 初版' },
      });
      expect(v1.ok).toBe(true);
      if (!v1.ok) return;

      const v2 = documentRevisionEngine.appendRevision(v1.value, {
        contentDigest: DIGEST_V2,
        summary: '第2版改訂',
        savedAtIso: '2026-04-02T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: '# 第2版' },
      });
      const linkV1 = documentRevisionEngine.appendRevision(linkDoc, {
        contentDigest: DIGEST_V1,
        summary: 'Google Docsリンク登録',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: {
          kind: 'external-link',
          externalUrl: 'https://docs.google.com/document/d/abc123/edit',
        },
      });

      // Assert
      expect(v2.ok).toBe(true);
      expect(linkV1.ok).toBe(true);
      if (v2.ok) {
        expect(v2.value.currentVersion).toBe(2);
        expect(v2.value.revisions).toHaveLength(2);
        expect(v2.value.revisions[0]?.version).toBe(1);
        expect(v2.value.revisions[1]?.version).toBe(2);
      }
    });

    it('[Confirmation] D09-C02: rollbackToVersion は v1〜v3 を消去せず v4 として v1 内容を追記する', () => {
      // Arrange
      let doc = makeEmptyDoc('markdown-canvas');
      for (const [idx, body] of ['# v1', '# v2', '# v3'].entries()) {
        const res = documentRevisionEngine.appendRevision(doc, {
          contentDigest: idx === 0 ? DIGEST_V1 : DIGEST_V2,
          summary: `版${idx + 1}`,
          savedAtIso: `2026-04-0${idx + 1}T00:00:00.000Z`,
          payload: { kind: 'markdown', markdownBody: body },
        });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        doc = res.value;
      }

      // Act
      const rolled = documentRevisionEngine.rollbackToVersion(doc, 1, '2026-04-05T00:00:00.000Z');

      // Assert
      expect(rolled.ok).toBe(true);
      if (rolled.ok) {
        expect(rolled.value.currentVersion).toBe(4);
        expect(rolled.value.revisions).toHaveLength(4);
        const latest = rolled.value.revisions[3];
        expect(latest?.version).toBe(4);
        expect(latest?.contentDigest).toEqual(DIGEST_V1);
        expect(latest?.payload).toEqual({ kind: 'markdown', markdownBody: '# v1' });
      }
    });

    it('[Confirmation] D09-C03: Office チェックアウト→チェックインおよび DOC->E-001 確定昇格パッケージが成立する', () => {
      // Arrange
      const officeBase = makeEmptyDoc('office-docx');
      const v1 = documentRevisionEngine.appendRevision(officeBase, {
        contentDigest: DIGEST_V1,
        summary: '初版Word登録',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'office-blob', blobRef: 'blob_v1' },
      });
      expect(v1.ok).toBe(true);
      if (!v1.ok) return;

      // Act
      const checkedOut = documentRevisionEngine.markOfficeCheckedOut(
        v1.value,
        '2026-04-02T09:00:00.000Z',
      );
      expect(checkedOut.ok).toBe(true);
      if (!checkedOut.ok) return;

      const checkedIn = documentRevisionEngine.validateAndApplyOfficeCheckin(checkedOut.value, {
        newDigest: DIGEST_V2,
        newBlobRef: 'blob_v2',
        summary: 'ローカルWord編集反映',
        checkedInAtIso: '2026-04-02T10:00:00.000Z',
      });
      expect(checkedIn.ok).toBe(true);
      if (!checkedIn.ok) return;

      const promo = documentRevisionEngine.buildPromotionToEvidencePlan(
        checkedIn.value.nextDoc,
        'E-001',
        '2026-04-03T00:00:00.000Z',
      );

      // Assert
      expect(checkedIn.value.changedFromPrevious).toBe(true);
      expect(checkedIn.value.nextDoc.checkedOutAtIso).toBeNull();
      expect(checkedIn.value.nextDoc.currentVersion).toBe(2);
      expect(promo.ok).toBe(true);
      if (promo.ok) {
        expect(promo.value.sourceDocumentId).toBe('DOC-001');
        expect(promo.value.sourceVersion).toBe(2);
        expect(promo.value.allocatedEvidenceId).toBe('E-001');
        expect(promo.value.immutableDigest).toEqual(DIGEST_V2);
        expect(promo.value.traceabilityNote.length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D09-C04: buildDocumentFromTemplate は単一パスでプレースホルダ展開し未定義キー残置・D-02ハッシュ一致・初版サマリ規約を満たす', () => {
      // Arrange
      const template: ReusableTemplateSpec = {
        templateId: 'TPL-001',
        kind: 'document-template',
        title: '催告書雛形',
        category: '内容証明',
        body: '{{party}}殿\n請求額: {{amount}}円\n備考: {{keepMe}}',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      };
      const expectedBody = '相手方{{amount}}殿\n請求額: 500,000円\n備考: {{keepMe}}';
      const expectedDigestRes = dualHashDigestEngine.computeDualHash(
        new TextEncoder().encode(expectedBody),
      );
      expect(expectedDigestRes.ok).toBe(true);
      if (!expectedDigestRes.ok) return;

      // Act
      const withOverride = documentRevisionEngine.buildDocumentFromTemplate({
        template,
        allocatedDocumentId: 'DOC-010',
        createdAtIso: '2026-04-02T09:00:00.000Z',
        titleOverride: '  未払代金催告書  ',
        placeholderValues: {
          party: '相手方{{amount}}',
          amount: '500,000',
        },
      });
      const withoutOverride = documentRevisionEngine.buildDocumentFromTemplate({
        template,
        allocatedDocumentId: 'DOC-011',
        createdAtIso: '2026-04-02T09:00:00.000Z',
      });

      // Assert
      expect(withOverride.ok).toBe(true);
      if (withOverride.ok) {
        expect(withOverride.value.documentId).toBe('DOC-010');
        expect(withOverride.value.title).toBe('未払代金催告書');
        expect(withOverride.value.format).toBe('markdown-canvas');
        expect(withOverride.value.currentVersion).toBe(1);
        expect(withOverride.value.checkedOutAtIso).toBeNull();
        expect(withOverride.value.revisions).toHaveLength(1);
        expect(withOverride.value.revisions[0]?.summary).toBe('テンプレート TPL-001 から作成');
        expect(withOverride.value.revisions[0]?.payload).toEqual({
          kind: 'markdown',
          markdownBody: expectedBody,
        });
        expect(withOverride.value.revisions[0]?.contentDigest).toEqual(expectedDigestRes.value);
      }

      expect(withoutOverride.ok).toBe(true);
      if (withoutOverride.ok) {
        expect(withoutOverride.value.title).toBe('催告書雛形');
        expect(withoutOverride.value.revisions[0]?.payload).toEqual({
          kind: 'markdown',
          markdownBody: template.body,
        });
      }
    });

    it('[Confirmation] D09-C05: buildTemplateFromDocument は複数版Markdown文書から最新版雛形を生成し元文書を不変保持する', () => {
      // Arrange
      const v1 = documentRevisionEngine.appendRevision(makeEmptyDoc('markdown-canvas'), {
        contentDigest: DIGEST_V1,
        summary: '初版',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: '# 初版 山田太郎' },
      });
      expect(v1.ok).toBe(true);
      if (!v1.ok) return;
      const v2 = documentRevisionEngine.appendRevision(v1.value, {
        contentDigest: DIGEST_V2,
        summary: '第2版',
        savedAtIso: '2026-04-02T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: '# 第2版 山田太郎様' },
      });
      expect(v2.ok).toBe(true);
      if (!v2.ok) return;
      const snapshotBefore = structuredClone(v2.value);

      // Act
      const sanitized = documentRevisionEngine.buildTemplateFromDocument({
        doc: v2.value,
        allocatedTemplateId: 'TPL-002',
        category: '催告・請求',
        createdAtIso: '2026-04-03T10:00:00.000Z',
        titleOverride: '共通催告書テンプレート',
        sanitizedMarkdownBody: '# 第2版 甲氏様',
      });
      const raw = documentRevisionEngine.buildTemplateFromDocument({
        doc: v2.value,
        allocatedTemplateId: 'TPL-003',
        category: '催告・請求',
        createdAtIso: '2026-04-03T10:00:00.000Z',
      });

      // Assert
      expect(v2.value).toEqual(snapshotBefore);
      expect(sanitized.ok).toBe(true);
      if (sanitized.ok) {
        expect(sanitized.value).toEqual({
          templateId: 'TPL-002',
          kind: 'document-template',
          title: '共通催告書テンプレート',
          category: '催告・請求',
          body: '# 第2版 甲氏様',
          sourceDocumentId: 'DOC-001',
          sourceVersion: 2,
          updatedAtIso: '2026-04-03T10:00:00.000Z',
        });
      }
      expect(raw.ok).toBe(true);
      if (raw.ok) {
        expect(raw.value.title).toBe('訴状ドラフト');
        expect(raw.value.body).toBe('# 第2版 山田太郎様');
        expect(raw.value.sourceDocumentId).toBe('DOC-001');
        expect(raw.value.sourceVersion).toBe(2);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・フォーマット不整合・危険URL・存在しない版', () => {
    it('[Falsification #3] D09-F01: format と payload.kind の不一致および非 Office 文書チェックアウトは INVALID_INPUT を返す', () => {
      // Arrange
      const officeDoc = makeEmptyDoc('office-docx');
      const mdDoc = makeEmptyDoc('markdown-canvas');

      // Act
      const mismatchedPayload = documentRevisionEngine.appendRevision(officeDoc, {
        contentDigest: DIGEST_V1,
        summary: '不一致テスト',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: 'wrong kind' },
      });
      const invalidCheckout = documentRevisionEngine.markOfficeCheckedOut(
        mdDoc,
        '2026-04-01T00:00:00.000Z',
      );

      // Assert
      for (const failure of [mismatchedPayload, invalidCheckout]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it.each(['javascript:alert(1)', 'http://docs.google.com/document/d/1', 'file:///etc/passwd'])(
      '[Falsification #11] D09-F02: 非 HTTPS・危険 URL (%s) の external-link は INVALID_INPUT で拒否する',
      (dangerousUrl) => {
        // Arrange
        const linkDoc = makeEmptyDoc('google-docs-link');

        // Act
        const result = documentRevisionEngine.appendRevision(linkDoc, {
          contentDigest: DIGEST_V1,
          summary: '危険リンク',
          savedAtIso: '2026-04-01T00:00:00.000Z',
          payload: { kind: 'external-link', externalUrl: dangerousUrl },
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #2/#7] D09-F03: 存在しない版への巻き戻しは NOT_FOUND、空サマリは INVALID_INPUT、版ゼロ昇格・未チェックアウトチェックインは INVARIANT_VIOLATION を返す', () => {
      // Arrange
      const emptyMdDoc = makeEmptyDoc('markdown-canvas');
      const officeDoc = makeEmptyDoc('office-docx');

      // Act
      const missingVer = documentRevisionEngine.rollbackToVersion(
        emptyMdDoc,
        99,
        '2026-04-01T00:00:00.000Z',
      );
      const emptySummary = documentRevisionEngine.appendRevision(emptyMdDoc, {
        contentDigest: DIGEST_V1,
        summary: '   ',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: 'body' },
      });
      const promoteEmpty = documentRevisionEngine.buildPromotionToEvidencePlan(
        emptyMdDoc,
        'E-001',
        '2026-04-01T00:00:00.000Z',
      );
      const checkinWithoutCheckout = documentRevisionEngine.validateAndApplyOfficeCheckin(
        officeDoc,
        {
          newDigest: DIGEST_V1,
          newBlobRef: 'blob_1',
          summary: '未チェックアウト',
          checkedInAtIso: '2026-04-01T00:00:00.000Z',
        },
      );

      // Assert
      expect(missingVer.ok).toBe(false);
      if (!missingVer.ok) expect(missingVer.error.code).toBe('NOT_FOUND');

      expect(emptySummary.ok).toBe(false);
      if (!emptySummary.ok) expect(emptySummary.error.code).toBe('INVALID_INPUT');

      expect(promoteEmpty.ok).toBe(false);
      if (!promoteEmpty.ok) expect(promoteEmpty.error.code).toBe('INVARIANT_VIOLATION');

      expect(checkinWithoutCheckout.ok).toBe(false);
      if (!checkinWithoutCheckout.ok) {
        expect(checkinWithoutCheckout.error.code).toBe('INVARIANT_VIOLATION');
      }
    });

    it.each([
      {
        label: '不正 templateId',
        patch: { template: { templateId: 'DOC-001' } },
      },
      {
        label: '不正 allocatedDocumentId',
        patch: { allocatedDocumentId: 'TPL-001' },
      },
      {
        label: '空白 template.title',
        patch: { template: { title: '   ' } },
      },
      {
        label: '空白 titleOverride',
        patch: { titleOverride: '   ' },
      },
      {
        label: '空白 template.category',
        patch: { template: { category: '  ' } },
      },
      {
        label: '空白 template.body',
        patch: { template: { body: ' \n\t ' } },
      },
      {
        label: '不正 createdAtIso',
        patch: { createdAtIso: 'not-an-iso-date' },
      },
    ])(
      '[Falsification #1/#3] D09-F04a: buildDocumentFromTemplate は %s を INVALID_INPUT で拒否する',
      ({ patch }) => {
        // Arrange
        const baseTemplate: ReusableTemplateSpec = {
          templateId: 'TPL-001',
          kind: 'document-template',
          title: '雛形',
          category: '一般',
          body: '本文 {{x}}',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
        };

        // Act
        const result = documentRevisionEngine.buildDocumentFromTemplate({
          template: { ...baseTemplate, ...patch.template },
          allocatedDocumentId: patch.allocatedDocumentId ?? 'DOC-001',
          createdAtIso: patch.createdAtIso ?? '2026-04-02T00:00:00.000Z',
          titleOverride: patch.titleOverride,
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #11] D09-F04b: buildDocumentFromTemplate は __proto__/toString を残置し $& 等の正規表現特殊置換文字列をリテラル展開する', () => {
      // Arrange
      const template: ReusableTemplateSpec = {
        templateId: 'TPL-001',
        kind: 'document-template',
        title: 'プロトタイプ防御確認',
        category: '一般',
        body: '{{__proto__}} | {{toString}} | {{val}}',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      };

      // Act
      const result = documentRevisionEngine.buildDocumentFromTemplate({
        template,
        allocatedDocumentId: 'DOC-099',
        createdAtIso: '2026-04-02T00:00:00.000Z',
        placeholderValues: { val: '$& $1 $$' },
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.revisions[0]?.payload).toEqual({
          kind: 'markdown',
          markdownBody: '{{__proto__}} | {{toString}} | $& $1 $$',
        });
      }
    });

    it('[Falsification #1/#3/#7] D09-F05: buildTemplateFromDocument は非Markdown文書を UNSUPPORTED_FORMAT、版0件を INVARIANT_VIOLATION、空白項目・不正TPL IDを INVALID_INPUT で拒否する', () => {
      // Arrange
      const officeV1 = documentRevisionEngine.appendRevision(makeEmptyDoc('office-docx'), {
        contentDigest: DIGEST_V1,
        summary: '初版',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'office-blob', blobRef: 'blob_1' },
      });
      const linkV1 = documentRevisionEngine.appendRevision(makeEmptyDoc('google-docs-link'), {
        contentDigest: DIGEST_V1,
        summary: '初版',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'external-link', externalUrl: 'https://docs.google.com/document/d/1' },
      });
      const mdV1 = documentRevisionEngine.appendRevision(makeEmptyDoc('markdown-canvas'), {
        contentDigest: DIGEST_V1,
        summary: '初版',
        savedAtIso: '2026-04-01T00:00:00.000Z',
        payload: { kind: 'markdown', markdownBody: '# 本文' },
      });
      expect(officeV1.ok && linkV1.ok && mdV1.ok).toBe(true);
      if (!officeV1.ok || !linkV1.ok || !mdV1.ok) return;

      // Act
      const unsupportedOffice = documentRevisionEngine.buildTemplateFromDocument({
        doc: officeV1.value,
        allocatedTemplateId: 'TPL-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
      });
      const unsupportedLink = documentRevisionEngine.buildTemplateFromDocument({
        doc: linkV1.value,
        allocatedTemplateId: 'TPL-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
      });
      const zeroRevisions = documentRevisionEngine.buildTemplateFromDocument({
        doc: makeEmptyDoc('markdown-canvas'),
        allocatedTemplateId: 'TPL-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
      });
      const blankSanitized = documentRevisionEngine.buildTemplateFromDocument({
        doc: mdV1.value,
        allocatedTemplateId: 'TPL-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
        sanitizedMarkdownBody: '   ',
      });
      const blankTitleOverride = documentRevisionEngine.buildTemplateFromDocument({
        doc: mdV1.value,
        allocatedTemplateId: 'TPL-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
        titleOverride: '  ',
      });
      const blankCategory = documentRevisionEngine.buildTemplateFromDocument({
        doc: mdV1.value,
        allocatedTemplateId: 'TPL-001',
        category: '  ',
        createdAtIso: '2026-04-02T00:00:00.000Z',
      });
      const badTplId = documentRevisionEngine.buildTemplateFromDocument({
        doc: mdV1.value,
        allocatedTemplateId: 'BAD-001',
        category: '一般',
        createdAtIso: '2026-04-02T00:00:00.000Z',
      });

      // Assert
      for (const res of [unsupportedOffice, unsupportedLink]) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('UNSUPPORTED_FORMAT');
      }
      expect(zeroRevisions.ok).toBe(false);
      if (!zeroRevisions.ok) expect(zeroRevisions.error.code).toBe('INVARIANT_VIOLATION');
      for (const res of [blankSanitized, blankTitleOverride, blankCategory, badTplId]) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.6] AI指示プロンプト集の雛形化⇄個別展開（ReusableTemplateKind）', () => {
    it('[Confirmation] D09-C06: buildTemplateFromAiPrompt が kind=ai-prompt を生成し applyAiPromptTemplate が単一パス展開を行う', () => {
      // Act
      const created = documentRevisionEngine.buildTemplateFromAiPrompt({
        allocatedTemplateId: 'TPL-101',
        title: ' 争点抽出プロンプト ',
        category: ' 事実整理 ',
        promptBody: '事案「{{caseTitle}}」の争点を整理。備考: {{unsetKey}}',
        createdAtIso: '2026-04-05T00:00:00.000Z',
      });

      // Assert
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.value).toEqual({
        templateId: 'TPL-101',
        kind: 'ai-prompt',
        title: '争点抽出プロンプト',
        category: '事実整理',
        body: '事案「{{caseTitle}}」の争点を整理。備考: {{unsetKey}}',
        updatedAtIso: '2026-04-05T00:00:00.000Z',
      });

      const applied = documentRevisionEngine.applyAiPromptTemplate({
        template: created.value,
        placeholderValues: { caseTitle: '貸金返還請求' },
      });
      expect(applied.ok).toBe(true);
      if (applied.ok) {
        expect(applied.value).toEqual({
          title: '争点抽出プロンプト',
          category: '事実整理',
          body: '事案「貸金返還請求」の争点を整理。備考: {{unsetKey}}',
        });
      }
    });

    it('[Falsification #1/#3] D09-F06: 種別混同（document-template を applyAiPromptTemplate へ・ai-prompt を buildDocumentFromTemplate へ）と空本文を INVALID_INPUT で拒否する', () => {
      // Arrange
      const docTpl: ReusableTemplateSpec = {
        templateId: 'TPL-201',
        kind: 'document-template',
        title: '文書雛形',
        category: '一般',
        body: '本文',
        updatedAtIso: '2026-04-05T00:00:00.000Z',
      };
      const aiTpl: ReusableTemplateSpec = {
        templateId: 'TPL-202',
        kind: 'ai-prompt',
        title: 'AI雛形',
        category: '事実整理',
        body: '指示本文',
        updatedAtIso: '2026-04-05T00:00:00.000Z',
      };

      // Act
      const wrongApplyAi = documentRevisionEngine.applyAiPromptTemplate({ template: docTpl });
      const wrongBuildDoc = documentRevisionEngine.buildDocumentFromTemplate({
        template: aiTpl,
        allocatedDocumentId: 'DOC-201',
        createdAtIso: '2026-04-05T00:00:00.000Z',
      });
      const blankPrompt = documentRevisionEngine.buildTemplateFromAiPrompt({
        allocatedTemplateId: 'TPL-203',
        title: 'タイトル',
        category: '一般',
        promptBody: '   ',
        createdAtIso: '2026-04-05T00:00:00.000Z',
      });
      const blankTitle = documentRevisionEngine.buildTemplateFromAiPrompt({
        allocatedTemplateId: 'TPL-204',
        title: ' ',
        category: '一般',
        promptBody: '指示',
        createdAtIso: '2026-04-05T00:00:00.000Z',
      });

      // Assert
      for (const failure of [wrongApplyAi, wrongBuildDoc, blankPrompt, blankTitle]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });
  });
});
