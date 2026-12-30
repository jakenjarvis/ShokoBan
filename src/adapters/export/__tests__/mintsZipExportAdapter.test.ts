/**
 * Phase 4 (Red) テスト: B-12 MintsZipExportAdapter
 * SSOT: docs/interfaces/B12-mints-zip-export-adapter.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-12)
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { mintsZipExportAdapter } from '../mintsZipExportAdapter';

describe('B-12: MintsZipExportAdapter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B12-C01: generateBatchZips はバッチ別 ZIP・マニフェスト・多数当事者 CSV を生成し再解凍で完全一致する', async () => {
      // Act
      const result = await mintsZipExportAdapter.generateBatchZips({
        entries: [
          {
            batchIndex: 2,
            safeFileName: 'Ko2_Receipt.pdf',
            bytes: new TextEncoder().encode('pdf-body-2'),
          },
          {
            batchIndex: 1,
            safeFileName: 'Ko1_Contract.pdf',
            bytes: new TextEncoder().encode('pdf-body-1'),
          },
        ],
        manifestText: '証拠説明書マニフェスト',
        multiPartyCsvText: 'role,name,postalCode,address\r\nplaintiff,原告太郎,100-0001,東京都',
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(2);
        expect(result.value[0]?.batchIndex).toBe(1);
        expect(result.value[1]?.batchIndex).toBe(2);

        const zip1 = await JSZip.loadAsync(result.value[0]?.zipBytes ?? new Uint8Array());
        const file1 = await zip1.file('Ko1_Contract.pdf')?.async('string');
        expect(file1).toBe('pdf-body-1');
        expect(zip1.file('manifest.txt')).not.toBeNull();
        expect(zip1.file('parties.csv')).not.toBeNull();
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空エントリ・Zip Slip・100文字超過・サイズ上限超過', () => {
    it('[Falsification #1/#11] B12-F01: 空エントリ・100文字超過・/や..パストラバーサルは INVALID_INPUT を返す', async () => {
      // Act
      const emptyEntries = await mintsZipExportAdapter.generateBatchZips({
        entries: [],
        manifestText: 'manifest',
      });
      const over100 = await mintsZipExportAdapter.generateBatchZips({
        entries: [
          {
            batchIndex: 1,
            safeFileName: `${'a'.repeat(97)}.pdf`,
            bytes: new Uint8Array([1]),
          },
        ],
        manifestText: 'manifest',
      });
      const zipSlip = await mintsZipExportAdapter.generateBatchZips({
        entries: [
          {
            batchIndex: 1,
            safeFileName: '../evil.pdf',
            bytes: new Uint8Array([1]),
          },
        ],
        manifestText: 'manifest',
      });

      // Assert
      for (const failure of [emptyEntries, over100, zipSlip]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #10] B12-F02: 生成 ZIP サイズが maxBatchBytes を超過する場合は SIZE_LIMIT_EXCEEDED を返す', async () => {
      // Act
      const result = await mintsZipExportAdapter.generateBatchZips({
        entries: [
          {
            batchIndex: 1,
            safeFileName: 'large.bin',
            bytes: new Uint8Array(2048).fill(65),
          },
        ],
        manifestText: 'manifest',
        maxBatchBytes: 100,
      });

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SIZE_LIMIT_EXCEEDED');
      }
    });
  });
});
