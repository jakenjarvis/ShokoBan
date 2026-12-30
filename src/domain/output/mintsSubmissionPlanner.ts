/**
 * 実装 D-25: MintsSubmissionPlanner
 * 参照IF定義書: docs/interfaces/D25-mints-submission-planner.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import type {
  MintsCandidateFile,
  MintsPlannedFile,
  MintsSubmissionPlanner,
  MultiPartyCsvRow,
} from './mintsSubmissionPlanner.contract';

const DEFAULT_MAX_BATCH_BYTES = 200 * 1024 * 1024;
const MAX_MINTS_FILENAME_LENGTH = 100;
const SHORT_PASTE_LIMIT = 400;
const LONG_PASTE_LIMIT = 10000;

const GRAPHEME_SEGMENTER = new Intl.Segmenter('ja', { granularity: 'grapheme' });
// biome-ignore lint/suspicious/noControlCharactersInRegex: ファイル名禁止制御文字およびOS禁止記号を除去
const FORBIDDEN_FILENAME_CHARS_RE = /[\u0000-\u001F\u007F/\\:*?"<>|]/g;
const VALID_PARTY_ROLES = new Set<MultiPartyCsvRow['role']>([
  'plaintiff',
  'defendant',
  'third-party',
]);
const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of GRAPHEME_SEGMENTER.segment(text)) {
    count += 1;
  }
  return count;
}

function truncateSafeUtf16Length(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  let output = '';
  for (const part of GRAPHEME_SEGMENTER.segment(text)) {
    if (output.length + part.segment.length > maxLength) {
      break;
    }
    output += part.segment;
  }
  return output;
}

function normalizeExtension(rawExtension: string): string | null {
  if (typeof rawExtension !== 'string') {
    return null;
  }
  const cleaned = rawExtension.replace(FORBIDDEN_FILENAME_CHARS_RE, '').trim();
  if (cleaned.length === 0) {
    return null;
  }
  const withDot = cleaned.startsWith('.') ? cleaned : `.${cleaned}`;
  if (withDot.length < 2 || withDot.length >= MAX_MINTS_FILENAME_LENGTH) {
    return null;
  }
  return withDot;
}

function escapeCsvCell(rawValue: string): string {
  const formulaSafe = CSV_FORMULA_PREFIX_RE.test(rawValue) ? `'${rawValue}` : rawValue;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replaceAll('"', '""')}"`;
  }
  return formulaSafe;
}

export const mintsSubmissionPlanner: MintsSubmissionPlanner = {
  sanitizeFileName(
    baseName: string,
    extension: string,
    usedNames: ReadonlySet<string>,
  ): Result<string> {
    if (typeof baseName !== 'string') {
      return err('INVALID_INPUT', 'baseName は文字列である必要があります。');
    }
    const normalizedExt = normalizeExtension(extension);
    if (!normalizedExt) {
      return err('INVALID_INPUT', '有効な拡張子を指定してください。');
    }
    if (!(usedNames instanceof Set)) {
      return err('INVALID_INPUT', 'usedNames は Set である必要があります。');
    }

    const sanitizedBase =
      baseName.replace(FORBIDDEN_FILENAME_CHARS_RE, '').replace(/\s+/g, '_').trim() || 'file';

    const maxBaseLength = MAX_MINTS_FILENAME_LENGTH - normalizedExt.length;
    const initialCandidate = `${truncateSafeUtf16Length(sanitizedBase, maxBaseLength)}${normalizedExt}`;
    if (!usedNames.has(initialCandidate)) {
      return ok(initialCandidate);
    }

    let counter = 2;
    while (counter < 100000) {
      const suffix = `_${counter}`;
      const allowedBaseLength = maxBaseLength - suffix.length;
      if (allowedBaseLength < 1) {
        return err('INVALID_INPUT', '100文字以内で一意なファイル名を生成できません。');
      }
      const candidate = `${truncateSafeUtf16Length(sanitizedBase, allowedBaseLength)}${suffix}${normalizedExt}`;
      if (!usedNames.has(candidate)) {
        return ok(candidate);
      }
      counter += 1;
    }

    return err('INVARIANT_VIOLATION', '一意なファイル名の採番上限に到達しました。');
  },

  planBatchSubmission(
    files: readonly MintsCandidateFile[],
    maxBatchBytes: number = DEFAULT_MAX_BATCH_BYTES,
  ) {
    if (!Array.isArray(files)) {
      return err('INVALID_INPUT', 'files は配列である必要があります。');
    }
    if (!Number.isInteger(maxBatchBytes) || maxBatchBytes <= 0) {
      return err('INVALID_INPUT', 'maxBatchBytes は1以上の整数である必要があります。');
    }

    for (const file of files) {
      if (typeof file.evidenceId !== 'string' || file.evidenceId.trim().length === 0) {
        return err('INVALID_INPUT', 'evidenceId は空文字にできません。');
      }
      if (!Number.isFinite(file.sizeBytes) || file.sizeBytes < 0) {
        return err('INVALID_INPUT', `証跡「${file.evidenceId}」のファイルサイズが不正です。`);
      }
      if (!normalizeExtension(file.extension)) {
        return err('INVALID_INPUT', `証跡「${file.evidenceId}」の拡張子が空または不正です。`);
      }
      if (file.isPasswordProtectedPdf) {
        return err(
          'PASSWORD_PROTECTED_PDF',
          `証跡「${file.evidenceId}」はパスワード保護されたPDFです。mints提出前にパスワード解除してください。`,
        );
      }
      if (file.sizeBytes > maxBatchBytes) {
        return err(
          'SIZE_LIMIT_EXCEEDED',
          `証跡「${file.evidenceId}」のサイズ（${file.sizeBytes} bytes）がバッチ上限（${maxBatchBytes} bytes）を超過しています。`,
        );
      }
    }

    const usedNames = new Set<string>();
    const plannedFiles: MintsPlannedFile[] = [];
    let currentBatchIndex = 1;
    let currentBatchBytes = 0;

    for (const file of files) {
      const combinedBase =
        file.exhibitLabel.trim().length > 0
          ? `${file.exhibitLabel.trim()}_${file.originalTitle.trim()}`
          : file.originalTitle.trim();
      const safeNameRes = this.sanitizeFileName(combinedBase, file.extension, usedNames);
      if (!safeNameRes.ok) {
        return safeNameRes;
      }
      usedNames.add(safeNameRes.value);

      if (currentBatchBytes > 0 && currentBatchBytes + file.sizeBytes > maxBatchBytes) {
        currentBatchIndex += 1;
        currentBatchBytes = 0;
      }
      currentBatchBytes += file.sizeBytes;

      const warnings: string[] = [];
      if (file.pageSizeSpec === 'other') {
        warnings.push('用紙サイズがA4/A3規格外です。裁判所提出前にA4またはA3へ変換してください。');
      }

      plannedFiles.push({
        evidenceId: file.evidenceId,
        safeFileName: safeNameRes.value,
        batchIndex: currentBatchIndex,
        sizeBytes: file.sizeBytes,
        warnings,
      });
    }

    return ok({
      plannedFiles,
      totalBatches: files.length === 0 ? 0 : currentBatchIndex,
      blockingErrors: [],
    });
  },

  validatePasteText(text: string, limitKind: 'short-400' | 'long-10000') {
    if (typeof text !== 'string') {
      return err('INVALID_INPUT', 'text は文字列である必要があります。');
    }
    if (limitKind !== 'short-400' && limitKind !== 'long-10000') {
      return err('INVALID_INPUT', '未対応の貼付文字数制限種別です。');
    }

    const limit = limitKind === 'short-400' ? SHORT_PASTE_LIMIT : LONG_PASTE_LIMIT;
    const charCount = countGraphemes(text);
    return ok({
      charCount,
      withinLimit: charCount <= limit,
      remainingChars: limit - charCount,
    });
  },

  buildMultiPartyCsv(rows: readonly MultiPartyCsvRow[]): Result<string> {
    if (!Array.isArray(rows)) {
      return err('INVALID_INPUT', 'rows は配列である必要があります。');
    }

    const lines: string[] = ['role,name,postalCode,address'];
    for (const row of rows) {
      if (!VALID_PARTY_ROLES.has(row.role)) {
        return err('INVALID_INPUT', '未対応の当事者区分（role）が含まれています。');
      }
      lines.push(
        [
          escapeCsvCell(row.role),
          escapeCsvCell(row.name),
          escapeCsvCell(row.postalCode),
          escapeCsvCell(row.address),
        ].join(','),
      );
    }

    return ok(lines.join('\r\n'));
  },
};
