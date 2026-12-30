/**
 * 実装 D-09: DocumentRevisionEngine
 * 参照IF定義書: docs/interfaces/D09-document-revision-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 */
import type { DomainErrorCode, DualHashDigest, Result } from '../common/contracts';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import { unifiedIdAndBacklinkEngine } from '../identity/unifiedIdAndBacklinkEngine';
import type {
  ApplyAiPromptTemplateInput,
  DocumentFormatKind,
  DocumentFromTemplateInput,
  DocumentRecord,
  DocumentRevision,
  DocumentRevisionEngine,
  DocumentRevisionPayload,
  EvidencePromotionPackage,
  ReusableTemplateSpec,
  TemplateFromAiPromptInput,
  TemplateFromDocumentInput,
} from './documentRevisionEngine.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function expectedPayloadKind(format: DocumentFormatKind): DocumentRevisionPayload['kind'] {
  switch (format) {
    case 'markdown-canvas':
      return 'markdown';
    case 'office-docx':
    case 'office-xlsx':
      return 'office-blob';
    case 'google-docs-link':
    case 'google-sheets-link':
      return 'external-link';
  }
}

function isOfficeFormat(format: DocumentFormatKind): boolean {
  return format === 'office-docx' || format === 'office-xlsx';
}

function isValidIsoTimestamp(value: string): boolean {
  if (!ISO_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function validatePayloadForFormat(
  format: DocumentFormatKind,
  payload: DocumentRevisionPayload,
): Result<void> {
  const expected = expectedPayloadKind(format);
  if (payload.kind !== expected) {
    return err(
      'INVALID_INPUT',
      `フォーマット ${format} に対して不正なペイロード種別 ${payload.kind} が指定されました。`,
    );
  }
  if (payload.kind === 'office-blob' && payload.blobRef.trim().length === 0) {
    return err('INVALID_INPUT', 'Office バイナリ参照 ID (blobRef) は空にできません。');
  }
  if (payload.kind === 'external-link' && !isSafeHttpsUrl(payload.externalUrl)) {
    return err('INVALID_INPUT', '外部リンク URL は有効な https:// スキームのみ登録できます。');
  }
  return ok(undefined);
}

function validateDocumentIdentity(doc: DocumentRecord): Result<void> {
  const idCheck = unifiedIdAndBacklinkEngine.validateEntityId(doc.documentId);
  if (!idCheck.ok || idCheck.value.entityKind !== 'document') {
    return err('INVALID_INPUT', '文書 ID は DOC- で始まる有効な統一 ID である必要があります。');
  }
  if (!Number.isInteger(doc.currentVersion) || doc.currentVersion < 0) {
    return err('INVARIANT_VIOLATION', 'currentVersion は 0 以上の整数である必要があります。');
  }
  return ok(undefined);
}

function validateDigest(digest: DualHashDigest): Result<DualHashDigest> {
  return dualHashDigestEngine.validateDigestFormat(digest);
}

export const documentRevisionEngine: DocumentRevisionEngine = {
  appendRevision(doc, next): Result<DocumentRecord> {
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    const trimmedSummary = next.summary.trim();
    if (trimmedSummary.length === 0) {
      return err('INVALID_INPUT', '改訂サマリ (summary) は空にできません。');
    }
    if (!isValidIsoTimestamp(next.savedAtIso)) {
      return err('INVALID_INPUT', '保存日時 (savedAtIso) が有効な ISO-8601 形式ではありません。');
    }
    const digestCheck = validateDigest(next.contentDigest);
    if (!digestCheck.ok) {
      return digestCheck;
    }
    const payloadCheck = validatePayloadForFormat(doc.format, next.payload);
    if (!payloadCheck.ok) {
      return payloadCheck;
    }

    const nextVersion = doc.currentVersion + 1;
    const revision: DocumentRevision = {
      version: nextVersion,
      savedAtIso: next.savedAtIso,
      contentDigest: next.contentDigest,
      summary: trimmedSummary,
      payload: next.payload,
    };

    return ok({
      ...doc,
      currentVersion: nextVersion,
      revisions: [...doc.revisions, revision],
    });
  },

  rollbackToVersion(doc, targetVersion, rolledBackAtIso): Result<DocumentRecord> {
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    if (!Number.isInteger(targetVersion) || targetVersion < 1) {
      return err('INVALID_INPUT', '巻き戻し対象版番号は 1 以上の整数である必要があります。');
    }
    if (!isValidIsoTimestamp(rolledBackAtIso)) {
      return err(
        'INVALID_INPUT',
        '巻き戻し日時 (rolledBackAtIso) が有効な ISO-8601 形式ではありません。',
      );
    }

    const targetRevision = doc.revisions.find((revision) => revision.version === targetVersion);
    if (!targetRevision) {
      return err('NOT_FOUND', `指定された版番号 v${targetVersion} が存在しません。`);
    }

    const nextVersion = doc.currentVersion + 1;
    const rollbackRevision: DocumentRevision = {
      version: nextVersion,
      savedAtIso: rolledBackAtIso,
      contentDigest: targetRevision.contentDigest,
      summary: `v${targetVersion} へ巻き戻し`,
      payload: targetRevision.payload,
    };

    return ok({
      ...doc,
      currentVersion: nextVersion,
      revisions: [...doc.revisions, rollbackRevision],
    });
  },

  markOfficeCheckedOut(doc, checkedOutAtIso): Result<DocumentRecord> {
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    if (!isOfficeFormat(doc.format)) {
      return err(
        'INVALID_INPUT',
        'チェックアウト操作は Office 形式 (office-docx / office-xlsx) のみ対象です。',
      );
    }
    if (!isValidIsoTimestamp(checkedOutAtIso)) {
      return err(
        'INVALID_INPUT',
        'チェックアウト日時 (checkedOutAtIso) が有効な ISO-8601 形式ではありません。',
      );
    }
    if (doc.checkedOutAtIso !== null) {
      return err('INVARIANT_VIOLATION', 'この文書はすでにチェックアウト状態です。');
    }

    return ok({
      ...doc,
      checkedOutAtIso,
    });
  },

  validateAndApplyOfficeCheckin(
    doc,
    checkin,
  ): Result<{ readonly nextDoc: DocumentRecord; readonly changedFromPrevious: boolean }> {
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    if (!isOfficeFormat(doc.format)) {
      return err(
        'INVALID_INPUT',
        'チェックイン操作は Office 形式 (office-docx / office-xlsx) のみ対象です。',
      );
    }
    if (doc.checkedOutAtIso === null) {
      return err(
        'INVARIANT_VIOLATION',
        'チェックアウト状態ではない Office 文書に対してチェックインはできません。',
      );
    }
    const trimmedSummary = checkin.summary.trim();
    if (trimmedSummary.length === 0) {
      return err('INVALID_INPUT', 'チェックインサマリ (summary) は空にできません。');
    }
    if (checkin.newBlobRef.trim().length === 0) {
      return err('INVALID_INPUT', 'チェックイン対象 blobRef は空にできません。');
    }
    if (!isValidIsoTimestamp(checkin.checkedInAtIso)) {
      return err(
        'INVALID_INPUT',
        'チェックイン日時 (checkedInAtIso) が有効な ISO-8601 形式ではありません。',
      );
    }
    const digestCheck = validateDigest(checkin.newDigest);
    if (!digestCheck.ok) {
      return digestCheck;
    }

    const latestRevision = doc.revisions[doc.revisions.length - 1];
    const changedFromPrevious = latestRevision
      ? latestRevision.contentDigest.sha256 !== checkin.newDigest.sha256 ||
        latestRevision.contentDigest.sha512 !== checkin.newDigest.sha512
      : true;

    const nextVersion = doc.currentVersion + 1;
    const nextRevision: DocumentRevision = {
      version: nextVersion,
      savedAtIso: checkin.checkedInAtIso,
      contentDigest: checkin.newDigest,
      summary: trimmedSummary,
      payload: { kind: 'office-blob', blobRef: checkin.newBlobRef },
    };

    const nextDoc: DocumentRecord = {
      ...doc,
      currentVersion: nextVersion,
      checkedOutAtIso: null,
      revisions: [...doc.revisions, nextRevision],
    };

    return ok({ nextDoc, changedFromPrevious });
  },

  buildPromotionToEvidencePlan(
    doc,
    allocatedEvidenceId,
    promotedAtIso,
  ): Result<EvidencePromotionPackage> {
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    if (doc.revisions.length === 0 || doc.currentVersion === 0) {
      return err('INVARIANT_VIOLATION', '改訂履歴が存在しない文書は原本証跡へ確定昇格できません。');
    }
    if (!isValidIsoTimestamp(promotedAtIso)) {
      return err(
        'INVALID_INPUT',
        '昇格日時 (promotedAtIso) が有効な ISO-8601 形式ではありません。',
      );
    }
    const evidenceIdCheck = unifiedIdAndBacklinkEngine.validateEntityId(allocatedEvidenceId);
    if (!evidenceIdCheck.ok || evidenceIdCheck.value.entityKind !== 'evidence') {
      return err(
        'INVALID_INPUT',
        '昇格先証跡 ID は E- で始まる有効な統一 ID である必要があります。',
      );
    }

    const latestRevision = doc.revisions[doc.revisions.length - 1];
    if (!latestRevision) {
      return err('INVARIANT_VIOLATION', '最新リビジョンを取得できません。');
    }

    return ok({
      sourceDocumentId: doc.documentId,
      sourceVersion: latestRevision.version,
      allocatedEvidenceId,
      promotedAtIso,
      immutableDigest: latestRevision.contentDigest,
      traceabilityNote: `${doc.documentId} v${latestRevision.version} から ${allocatedEvidenceId} へ確定昇格 (${promotedAtIso})`,
    });
  },

  buildDocumentFromTemplate(input: DocumentFromTemplateInput): Result<DocumentRecord> {
    const { template, allocatedDocumentId, createdAtIso, titleOverride, placeholderValues } = input;
    if (!/^TPL-\d{3,}$/.test(template.templateId)) {
      return err(
        'INVALID_INPUT',
        'テンプレート ID は TPL- で始まる有効な形式である必要があります。',
      );
    }
    if (template.kind !== 'document-template') {
      return err('INVALID_INPUT', 'テンプレート種別が document-template ではありません。');
    }
    if (template.title.trim().length === 0) {
      return err('INVALID_INPUT', 'テンプレート標題は空にできません。');
    }
    if (template.category.trim().length === 0) {
      return err('INVALID_INPUT', 'テンプレートカテゴリは空にできません。');
    }
    if (template.body.trim().length === 0) {
      return err('INVALID_INPUT', 'テンプレート本文は空にできません。');
    }
    if (titleOverride !== undefined && titleOverride.trim().length === 0) {
      return err('INVALID_INPUT', '上書き標題 (titleOverride) に空白のみは指定できません。');
    }

    const docIdCheck = unifiedIdAndBacklinkEngine.validateEntityId(allocatedDocumentId);
    if (!docIdCheck.ok || docIdCheck.value.entityKind !== 'document') {
      return err(
        'INVALID_INPUT',
        '採番文書 ID は DOC- で始まる有効な統一 ID である必要があります。',
      );
    }
    if (!isValidIsoTimestamp(createdAtIso)) {
      return err('INVALID_INPUT', '作成日時 (createdAtIso) が有効な ISO-8601 形式ではありません。');
    }

    const expandedBody = template.body.replace(/\{\{([^{}]+)\}\}/g, (match, rawKey: string) => {
      if (placeholderValues && Object.hasOwn(placeholderValues, rawKey)) {
        const replacement = placeholderValues[rawKey];
        return typeof replacement === 'string' ? replacement : match;
      }
      return match;
    });

    const digestRes = dualHashDigestEngine.computeDualHash(new TextEncoder().encode(expandedBody));
    if (!digestRes.ok) {
      return digestRes;
    }

    const effectiveTitle = (titleOverride ?? template.title).trim();
    const firstRevision: DocumentRevision = {
      version: 1,
      savedAtIso: createdAtIso,
      contentDigest: digestRes.value,
      summary: `テンプレート ${template.templateId} から作成`,
      payload: { kind: 'markdown', markdownBody: expandedBody },
    };

    return ok({
      documentId: allocatedDocumentId,
      title: effectiveTitle,
      format: 'markdown-canvas',
      currentVersion: 1,
      checkedOutAtIso: null,
      revisions: [firstRevision],
    });
  },

  buildTemplateFromDocument(input: TemplateFromDocumentInput): Result<ReusableTemplateSpec> {
    const {
      doc,
      allocatedTemplateId,
      category,
      createdAtIso,
      titleOverride,
      sanitizedMarkdownBody,
    } = input;
    const docCheck = validateDocumentIdentity(doc);
    if (!docCheck.ok) {
      return docCheck;
    }
    if (doc.format !== 'markdown-canvas') {
      return err(
        'UNSUPPORTED_FORMAT',
        '共通テンプレートへ変換できるのは markdown-canvas 形式の作成文書のみです。',
      );
    }
    if (doc.revisions.length === 0 || doc.currentVersion === 0) {
      return err('INVARIANT_VIOLATION', '改訂履歴が 0 件の文書は共通テンプレート化できません。');
    }
    const latestRevision = doc.revisions[doc.revisions.length - 1];
    if (latestRevision?.payload.kind !== 'markdown') {
      return err('INVARIANT_VIOLATION', '最新版ペイロードが Markdown 形式ではありません。');
    }
    if (!/^TPL-\d{3,}$/.test(allocatedTemplateId)) {
      return err(
        'INVALID_INPUT',
        '採番テンプレート ID は TPL- で始まる有効な形式である必要があります。',
      );
    }
    const trimmedCategory = category.trim();
    if (trimmedCategory.length === 0) {
      return err('INVALID_INPUT', 'テンプレートカテゴリは空にできません。');
    }
    if (!isValidIsoTimestamp(createdAtIso)) {
      return err('INVALID_INPUT', '作成日時 (createdAtIso) が有効な ISO-8601 形式ではありません。');
    }
    if (titleOverride !== undefined && titleOverride.trim().length === 0) {
      return err('INVALID_INPUT', '上書き標題 (titleOverride) に空白のみは指定できません。');
    }
    const effectiveTitle = (titleOverride ?? doc.title).trim();
    if (effectiveTitle.length === 0) {
      return err('INVALID_INPUT', 'テンプレート標題は空にできません。');
    }
    if (sanitizedMarkdownBody !== undefined && sanitizedMarkdownBody.trim().length === 0) {
      return err(
        'INVALID_INPUT',
        '仮名化済み本文 (sanitizedMarkdownBody) に空白のみは指定できません。',
      );
    }
    const effectiveBody = sanitizedMarkdownBody ?? latestRevision.payload.markdownBody;
    if (effectiveBody.trim().length === 0) {
      return err('INVALID_INPUT', 'テンプレート本文は空にできません。');
    }

    return ok({
      templateId: allocatedTemplateId,
      kind: 'document-template',
      title: effectiveTitle,
      category: trimmedCategory,
      body: effectiveBody,
      sourceDocumentId: doc.documentId,
      sourceVersion: latestRevision.version,
      updatedAtIso: createdAtIso,
    });
  },

  buildTemplateFromAiPrompt(input: TemplateFromAiPromptInput): Result<ReusableTemplateSpec> {
    const { allocatedTemplateId, title, category, promptBody, createdAtIso } = input;
    if (!/^TPL-\d{3,}$/.test(allocatedTemplateId)) {
      return err(
        'INVALID_INPUT',
        '採番テンプレート ID は TPL- で始まる有効な形式である必要があります。',
      );
    }
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      return err('INVALID_INPUT', 'AI指示テンプレート標題は空にできません。');
    }
    const trimmedCategory = category.trim();
    if (trimmedCategory.length === 0) {
      return err('INVALID_INPUT', 'AI指示テンプレートカテゴリは空にできません。');
    }
    if (promptBody.trim().length === 0) {
      return err('INVALID_INPUT', 'AI指示プロンプト本文は空にできません。');
    }
    if (!isValidIsoTimestamp(createdAtIso)) {
      return err('INVALID_INPUT', '作成日時 (createdAtIso) が有効な ISO-8601 形式ではありません。');
    }

    return ok({
      templateId: allocatedTemplateId,
      kind: 'ai-prompt',
      title: trimmedTitle,
      category: trimmedCategory,
      body: promptBody,
      updatedAtIso: createdAtIso,
    });
  },

  applyAiPromptTemplate(input: ApplyAiPromptTemplateInput): Result<{
    readonly title: string;
    readonly category: string;
    readonly body: string;
  }> {
    const { template, placeholderValues } = input;
    if (!/^TPL-\d{3,}$/.test(template.templateId)) {
      return err(
        'INVALID_INPUT',
        'テンプレート ID は TPL- で始まる有効な形式である必要があります。',
      );
    }
    if (template.kind !== 'ai-prompt') {
      return err('INVALID_INPUT', 'テンプレート種別が ai-prompt ではありません。');
    }
    const trimmedTitle = template.title.trim();
    if (trimmedTitle.length === 0) {
      return err('INVALID_INPUT', 'AI指示テンプレート標題は空にできません。');
    }
    const trimmedCategory = template.category.trim();
    if (trimmedCategory.length === 0) {
      return err('INVALID_INPUT', 'AI指示テンプレートカテゴリは空にできません。');
    }
    if (template.body.trim().length === 0) {
      return err('INVALID_INPUT', 'AI指示テンプレート本文は空にできません。');
    }

    const expandedBody = template.body.replace(/\{\{([^{}]+)\}\}/g, (match, rawKey: string) => {
      if (placeholderValues && Object.hasOwn(placeholderValues, rawKey)) {
        const replacement = placeholderValues[rawKey];
        return typeof replacement === 'string' ? replacement : match;
      }
      return match;
    });

    return ok({
      title: trimmedTitle,
      category: trimmedCategory,
      body: expandedBody,
    });
  },
};
