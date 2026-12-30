/**
 * 実装 D-29: ScopedSharePolicyEngine
 * 参照IF定義書: docs/interfaces/D29-scoped-share-policy-engine.md
 * 所属抽象層: pure-logic-boundary (domain-share)
 */
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';
import type { DomainErrorCode, Result } from '../common/contracts';
import { cascadeAeadCipher } from '../crypto/cascadeAeadCipher';
import {
  type AllowedShareAttachmentMimeType,
  type ScopedSharePolicyEngine,
  type ScopedShareSpec,
  SHARE_OFFLINE_MAX_ATTACHMENT_BYTES,
  type ShareAccessMetadata,
  type SharedEvidenceAttachment,
  type SharePermissionCapabilities,
  type SharePermissionMode,
} from './scopedSharePolicyEngine.contract';

const SHARE_ID_RE = /^[a-zA-Z0-9_-]{16,128}$/;
const ENCODED_SHARE_KEY_RE = /^[A-Za-z0-9_-]{8,512}$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const RAW_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const ALLOWED_ATTACHMENT_MIMES = new Set<AllowedShareAttachmentMimeType>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);
const MAX_ATTACHMENT_FILENAME_CHARS = 180;
const MIN_MAX_VIEWS = 1;
const MAX_MAX_VIEWS = 100;
const MAX_WATERMARK_CHARS = 120;
const BASE_SHARE_KEY_BYTES = 32;
const MIN_SALT_BYTES = 16;
const PASSCODE_SALT_DOMAIN_PREFIX = 'SHOKOBAN-V1-SHARE-PASSCODE-SALT:';
const PASSCODE_HKDF_INFO = new TextEncoder().encode('SHOKOBAN-V1-SCOPED-SHARE-PASSCODE-KEY');

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(
  code: DomainErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): Result<T> {
  return {
    ok: false,
    error: details !== undefined ? { code, message, details } : { code, message },
  };
}

function isValidIsoTimestamp(iso: string): boolean {
  if (typeof iso !== 'string' || !ISO_TIMESTAMP_RE.test(iso)) {
    return false;
  }
  return !Number.isNaN(Date.parse(iso));
}

function hasControlChar(text: string): boolean {
  for (let idx = 0; idx < text.length; idx += 1) {
    const code = text.charCodeAt(idx);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function computeBase64DecodedByteLength(raw: string): number {
  let padding = 0;
  if (raw.endsWith('==')) {
    padding = 2;
  } else if (raw.endsWith('=')) {
    padding = 1;
  }
  return (raw.length / 4) * 3 - padding;
}

export const scopedSharePolicyEngine: ScopedSharePolicyEngine = {
  validateShareSpec(spec: ScopedShareSpec, nowIso: string): Result<ScopedShareSpec> {
    if (!isValidIsoTimestamp(nowIso)) {
      return err('INVALID_INPUT', 'nowIso は有効な ISO 8601 日時である必要があります。');
    }
    if (!SHARE_ID_RE.test(spec.shareId)) {
      return err(
        'INVALID_INPUT',
        'shareId は 16〜128 文字の高エントロピー英数記号である必要があります。',
      );
    }
    if (typeof spec.caseId !== 'string' || spec.caseId.trim().length === 0) {
      return err('INVALID_INPUT', 'caseId は空文字にできません。');
    }
    if (typeof spec.title !== 'string' || spec.title.trim().length === 0) {
      return err('INVALID_INPUT', '共有パッケージタイトルは空文字にできません。');
    }
    if (spec.mode !== 'offline-html' && spec.mode !== 'firestore-link') {
      return err('INVALID_INPUT', '未対応の共有配信モードです。');
    }
    if (spec.permission !== 'view-only' && spec.permission !== 'download-allowed') {
      return err('INVALID_INPUT', '未対応の共有閲覧権限モードです。');
    }
    if (
      !Number.isInteger(spec.maxViews) ||
      spec.maxViews < MIN_MAX_VIEWS ||
      spec.maxViews > MAX_MAX_VIEWS
    ) {
      return err('INVALID_INPUT', 'maxViews は 1〜100 の整数である必要があります。');
    }
    if (!isValidIsoTimestamp(spec.expiresAtIso)) {
      return err('INVALID_INPUT', 'expiresAtIso は有効な ISO 8601 日時である必要があります。');
    }
    if (Date.parse(spec.expiresAtIso) <= Date.parse(nowIso)) {
      return err(
        'INVALID_INPUT',
        '有効期限（expiresAtIso）は現在時刻より未来である必要があります。',
      );
    }

    let normalizedWatermark: string | undefined;
    if (spec.watermarkText !== undefined) {
      if (typeof spec.watermarkText !== 'string') {
        return err('INVALID_INPUT', 'watermarkText は文字列である必要があります。');
      }
      const trimmedWatermark = spec.watermarkText.trim();
      if (trimmedWatermark.length > MAX_WATERMARK_CHARS) {
        return err(
          'INVALID_INPUT',
          `透かし文字列（watermarkText）は ${MAX_WATERMARK_CHARS} 文字以内である必要があります。`,
        );
      }
      normalizedWatermark = trimmedWatermark.length > 0 ? trimmedWatermark : undefined;
    }

    return ok({
      ...spec,
      caseId: spec.caseId.trim(),
      title: spec.title.trim(),
      watermarkText: normalizedWatermark,
    });
  },

  buildShareUrlWithFragment(
    baseOriginUrl: string,
    shareId: string,
    encodedShareKey: string,
  ): Result<string> {
    if (!SHARE_ID_RE.test(shareId)) {
      return err(
        'INVALID_INPUT',
        'shareId が高エントロピー形式（16〜128文字）を満たしていません。',
      );
    }
    if (!ENCODED_SHARE_KEY_RE.test(encodedShareKey)) {
      return err('INVALID_INPUT', 'encodedShareKey の形式が不正です。');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(baseOriginUrl);
    } catch {
      return err('INVALID_INPUT', 'baseOriginUrl が有効な URL ではありません。');
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return err(
        'INVALID_INPUT',
        'baseOriginUrl は http または https プロトコルである必要があります。',
      );
    }
    if (parsedUrl.searchParams.has('key')) {
      return err(
        'INVALID_INPUT',
        'クエリパラメータに共有鍵（key）を含めることは禁止されています。',
      );
    }

    parsedUrl.searchParams.set('share', shareId);
    parsedUrl.hash = `key=${encodedShareKey}`;
    return ok(parsedUrl.toString());
  },

  parseShareFragmentKey(hashFragment: string): Result<string> {
    if (typeof hashFragment !== 'string' || hashFragment.trim().length === 0) {
      return err('INVALID_INPUT', 'URL フラグメントが空です。');
    }
    const trimmed = hashFragment.trim();
    const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
    const params = new URLSearchParams(withoutHash);
    const key = params.get('key');
    if (!key || !ENCODED_SHARE_KEY_RE.test(key)) {
      return err('INVALID_INPUT', 'URL フラグメントから有効な #key= を抽出できませんでした。');
    }
    return ok(key);
  },

  buildPasscodeBindingSalt(shareId: string): Result<Uint8Array> {
    if (typeof shareId !== 'string' || !SHARE_ID_RE.test(shareId)) {
      return err(
        'INVALID_INPUT',
        'shareId は 16〜128 文字の高エントロピー英数記号である必要があります。',
      );
    }
    return ok(new TextEncoder().encode(`${PASSCODE_SALT_DOMAIN_PREFIX}${shareId}`));
  },

  derivePasscodeBoundKey(
    baseShareKey: Uint8Array,
    passcode: string,
    salt: Uint8Array,
  ): Result<Uint8Array> {
    if (!(baseShareKey instanceof Uint8Array) || baseShareKey.byteLength !== BASE_SHARE_KEY_BYTES) {
      return err('INVALID_INPUT', 'baseShareKey は 32 バイトの Uint8Array である必要があります。');
    }
    if (typeof passcode !== 'string' || passcode.trim().length === 0) {
      return err('INVALID_INPUT', 'パスコードは空文字にできません。');
    }
    if (!(salt instanceof Uint8Array) || salt.byteLength < MIN_SALT_BYTES) {
      return err('INVALID_INPUT', 'salt は 16 バイト以上の Uint8Array である必要があります。');
    }

    const passcodeBytes = new TextEncoder().encode(passcode);
    const ikm = new Uint8Array(baseShareKey.byteLength + passcodeBytes.byteLength);
    try {
      ikm.set(baseShareKey, 0);
      ikm.set(passcodeBytes, baseShareKey.byteLength);
      const derived = hkdf(sha512, ikm, salt, PASSCODE_HKDF_INFO, BASE_SHARE_KEY_BYTES);
      return ok(derived);
    } finally {
      cascadeAeadCipher.zeroize(passcodeBytes);
      cascadeAeadCipher.zeroize(ikm);
    }
  },

  evaluateAccessState(meta: ShareAccessMetadata, nowIso: string) {
    if (!isValidIsoTimestamp(nowIso) || !isValidIsoTimestamp(meta.expiresAtIso)) {
      return err('INVALID_INPUT', 'nowIso または expiresAtIso の日時形式が不正です。');
    }
    if (!Number.isInteger(meta.viewCount) || meta.viewCount < 0) {
      return err('INVALID_INPUT', 'viewCount は0以上の整数である必要があります。');
    }
    if (!Number.isInteger(meta.maxViews) || meta.maxViews < MIN_MAX_VIEWS) {
      return err('INVALID_INPUT', 'maxViews は1以上の整数である必要があります。');
    }

    if (meta.revoked) {
      return err('TERMINAL_STATE_LOCKED', 'この共有パッケージはオーナーにより失効されています。', {
        terminalReason: 'revoked',
      });
    }
    if (meta.viewCount >= meta.maxViews) {
      return err('TERMINAL_STATE_LOCKED', 'この共有パッケージは閲覧回数上限に到達しました。', {
        terminalReason: 'max-views-reached',
      });
    }
    if (Date.parse(nowIso) >= Date.parse(meta.expiresAtIso)) {
      return err('TERMINAL_STATE_LOCKED', 'この共有パッケージは有効期限切れです。', {
        terminalReason: 'expired',
      });
    }

    return ok({
      accessible: true,
      terminalReason: null,
    });
  },

  validateShareAttachments(
    attachments: readonly SharedEvidenceAttachment[],
    maxTotalBytes: number = SHARE_OFFLINE_MAX_ATTACHMENT_BYTES,
  ): Result<readonly SharedEvidenceAttachment[]> {
    if (!Array.isArray(attachments)) {
      return err('INVALID_INPUT', 'attachments は配列である必要があります。');
    }
    if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < 1) {
      return err('INVALID_INPUT', 'maxTotalBytes は 1 以上の安全な整数である必要があります。');
    }

    const seenIds = new Set<string>();
    const normalized: SharedEvidenceAttachment[] = [];
    let totalDecodedBytes = 0;

    for (const item of attachments) {
      const evidenceId = typeof item.evidenceId === 'string' ? item.evidenceId.trim() : '';
      if (evidenceId.length === 0) {
        return err('INVALID_INPUT', '添付証跡の evidenceId は空文字にできません。');
      }
      if (seenIds.has(evidenceId)) {
        return err('DUPLICATE_ENTITY', `添付証跡の evidenceId が重複しています: ${evidenceId}`);
      }
      seenIds.add(evidenceId);

      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (title.length === 0) {
        return err('INVALID_INPUT', '添付証跡の title は空文字にできません。');
      }

      const fileName = typeof item.fileName === 'string' ? item.fileName.trim() : '';
      if (
        fileName.length === 0 ||
        fileName.length > MAX_ATTACHMENT_FILENAME_CHARS ||
        fileName.includes('/') ||
        fileName.includes('\\') ||
        fileName.includes('..') ||
        hasControlChar(fileName)
      ) {
        return err(
          'INVALID_INPUT',
          '添付証跡の fileName に不正なパス区切り・制御文字・長さ超過が含まれています。',
        );
      }

      if (!ALLOWED_ATTACHMENT_MIMES.has(item.mimeType)) {
        return err(
          'INVALID_INPUT',
          `共有添付で許可されていない MIME タイプです: ${String(item.mimeType)}`,
        );
      }

      if (typeof item.sha256 !== 'string' || !SHA256_HEX_RE.test(item.sha256)) {
        return err(
          'INVALID_INPUT',
          '添付証跡の sha256 は 64 桁小文字 16 進文字列である必要があります。',
        );
      }

      if (
        typeof item.contentBase64 !== 'string' ||
        item.contentBase64.length === 0 ||
        item.contentBase64.length % 4 !== 0 ||
        !RAW_BASE64_RE.test(item.contentBase64)
      ) {
        return err(
          'INVALID_INPUT',
          '添付証跡の contentBase64 は正規の非空 Base64 文字列である必要があります。',
        );
      }

      const decodedBytes = computeBase64DecodedByteLength(item.contentBase64);
      if (
        !Number.isSafeInteger(item.byteSize) ||
        decodedBytes < 1 ||
        decodedBytes !== item.byteSize
      ) {
        return err(
          'INVALID_INPUT',
          '添付証跡の申告 byteSize と contentBase64 実デコード長が一致しません。',
        );
      }

      totalDecodedBytes += decodedBytes;
      if (totalDecodedBytes > maxTotalBytes) {
        return err(
          'SIZE_LIMIT_EXCEEDED',
          `共有添付の合計サイズ (${totalDecodedBytes} バイト) が上限 (${maxTotalBytes} バイト) を超過しました。`,
        );
      }

      normalized.push({
        evidenceId,
        title,
        fileName,
        mimeType: item.mimeType,
        sha256: item.sha256,
        byteSize: decodedBytes,
        redactedForShare: Boolean(item.redactedForShare),
        contentBase64: item.contentBase64,
      });
    }

    return ok(normalized);
  },

  resolvePermissionCapabilities(
    permission: SharePermissionMode,
  ): Result<SharePermissionCapabilities> {
    if (permission === 'view-only') {
      return ok({
        permission: 'view-only',
        canPreviewAttachments: true,
        canDownloadAttachments: false,
        canPrintOrSaveRaw: false,
        requireWatermarkOverlay: true,
      });
    }
    if (permission === 'download-allowed') {
      return ok({
        permission: 'download-allowed',
        canPreviewAttachments: true,
        canDownloadAttachments: true,
        canPrintOrSaveRaw: true,
        requireWatermarkOverlay: false,
      });
    }
    return err('INVALID_INPUT', `未対応の共有閲覧権限モードです: ${String(permission)}`);
  },
};
