/**
 * 実装 B-12: MintsZipExportAdapter
 * 参照IF定義書: docs/interfaces/B12-mints-zip-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import JSZip from 'jszip';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  MintsZipBatchOutput,
  MintsZipEntryInput,
  MintsZipExportAdapter,
} from './mintsZipExportAdapter.contract';

const DEFAULT_MAX_BATCH_BYTES = 200 * 1024 * 1024;
const MAX_SAFE_FILENAME_LENGTH = 100;
// biome-ignore lint/suspicious/noControlCharactersInRegex: Zip Slip・制御文字防御の明示的検証
const FORBIDDEN_ZIP_ENTRY_RE = /[\u0000-\u001F\u007F/\\]/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isSafeZipFileName(name: string): boolean {
  if (
    typeof name !== 'string' ||
    name.trim().length === 0 ||
    name.length > MAX_SAFE_FILENAME_LENGTH
  ) {
    return false;
  }
  if (FORBIDDEN_ZIP_ENTRY_RE.test(name) || name.includes('..')) {
    return false;
  }
  return true;
}

export const mintsZipExportAdapter: MintsZipExportAdapter = {
  async generateBatchZips(input): Promise<Result<readonly MintsZipBatchOutput[]>> {
    if (!Array.isArray(input.entries) || input.entries.length === 0) {
      return err('INVALID_INPUT', 'ZIP 生成対象のエントリが空です。');
    }

    const maxBatchBytes = input.maxBatchBytes ?? DEFAULT_MAX_BATCH_BYTES;
    if (!Number.isInteger(maxBatchBytes) || maxBatchBytes <= 0) {
      return err('INVALID_INPUT', 'maxBatchBytes は1以上の整数である必要があります。');
    }

    const grouped = new Map<number, MintsZipEntryInput[]>();
    for (const entry of input.entries) {
      if (!Number.isInteger(entry.batchIndex) || entry.batchIndex < 1) {
        return err('INVALID_INPUT', 'batchIndex は1以上の整数である必要があります。');
      }
      if (!isSafeZipFileName(entry.safeFileName)) {
        return err(
          'INVALID_INPUT',
          `エントリファイル名「${entry.safeFileName}」は100文字制限またはパス区切り禁止規則に違反しています。`,
        );
      }
      if (!(entry.bytes instanceof Uint8Array)) {
        return err('INVALID_INPUT', 'エントリ bytes は Uint8Array である必要があります。');
      }

      const list = grouped.get(entry.batchIndex) ?? [];
      list.push(entry);
      grouped.set(entry.batchIndex, list);
    }

    const sortedBatchIndices = Array.from(grouped.keys()).sort((a, b) => a - b);
    const outputs: MintsZipBatchOutput[] = [];

    try {
      for (const batchIndex of sortedBatchIndices) {
        const batchEntries = grouped.get(batchIndex) ?? [];
        const sortedEntries = [...batchEntries].sort((a, b) =>
          a.safeFileName.localeCompare(b.safeFileName),
        );

        const zip = new JSZip();
        const usedNames = new Set<string>();
        for (const entry of sortedEntries) {
          if (usedNames.has(entry.safeFileName)) {
            return err(
              'INVALID_INPUT',
              `バッチ ${batchIndex} 内でファイル名「${entry.safeFileName}」が重複しています。`,
            );
          }
          usedNames.add(entry.safeFileName);
          zip.file(entry.safeFileName, entry.bytes);
        }

        zip.file('manifest.txt', input.manifestText);
        if (
          batchIndex === sortedBatchIndices[0] &&
          typeof input.multiPartyCsvText === 'string' &&
          input.multiPartyCsvText.length > 0
        ) {
          zip.file('parties.csv', input.multiPartyCsvText);
        }

        const zipBytes = await zip.generateAsync({
          type: 'uint8array',
          compression: 'DEFLATE',
        });

        if (zipBytes.byteLength > maxBatchBytes) {
          return err(
            'SIZE_LIMIT_EXCEEDED',
            `バッチ ${batchIndex} の生成 ZIP サイズ（${zipBytes.byteLength} bytes）が上限（${maxBatchBytes} bytes）を超過しました。`,
          );
        }

        outputs.push({
          batchIndex,
          archiveFileName: `mints_batch_${batchIndex}.zip`,
          zipBytes,
          entryCount: sortedEntries.length,
        });
      }

      return ok(outputs);
    } catch {
      return err('EXTERNAL_IO_ERROR', 'mints 提出用 ZIP アーカイブの生成に失敗しました。');
    }
  },
};
