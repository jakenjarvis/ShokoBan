/**
 * Phase 3 Red Tests: B-07 (CourtExportGenerator), B-08 (OfficePreviewAdapter), B-09 (OfflineShareHtmlBuilder)
 * 参照IF定義書:
 * - docs/interfaces/B07-court-export-generator.md
 * - docs/interfaces/B08-office-preview-adapter.md
 * - docs/interfaces/B09-offline-share-html-builder.md
 */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { ClockPort } from '../../../domain/contracts';
import { createCourtExportGenerator } from '../courtExportGenerator';
import { officePreviewAdapter } from '../officePreviewAdapter';
import { offlineShareHtmlBuilder } from '../offlineShareHtmlBuilder';

const fixedClock: ClockPort = {
  nowIso: () => '2026-04-15T09:30:00.000Z',
  nowEpochMs: () => Date.parse('2026-04-15T09:30:00.000Z'),
};

describe('B-07: CourtExportGenerator (docs/interfaces/B07-court-export-generator.md)', () => {
  it('[Confirmation] 提出サマリPDFとExcelおよびmintsバッチZIPを正常なバイナリとして生成する', async () => {
    const gen = createCourtExportGenerator({ clock: fixedClock });
    const pdfRes = await gen.generateSubmissionSummaryPdf({
      caseTitle: '貸金返還請求',
      position: 'plaintiff',
      courtName: '東京簡易裁判所',
      exhibits: [
        {
          displayLabel: '甲第1号証',
          evidenceId: 'E-001',
          title: '契約書',
          sha256: 'a'.repeat(64),
          processingSummary: '原本保全',
        },
      ],
    });
    expect(pdfRes.ok).toBe(true);
    if (pdfRes.ok) expect(pdfRes.value.byteLength).toBeGreaterThan(200);

    const xlRes = gen.generatePaymentLedgerExcel({
      caseTitle: '貸金返還請求',
      reconciled: [
        {
          scheduledTxId: 'TX-20260425-0001',
          dueDateYmd: '2026-04-25',
          expectedYen: 50000,
          paidYen: 20000,
          unpaidYen: 30000,
          status: 'partial',
          delayDays: 0,
          linkedActualTxIds: ['TX-20260425-0002'],
        },
      ],
      delayDamagesYen: 1200,
      stampDutyYen: 1000,
    });
    expect(xlRes.ok).toBe(true);
    if (xlRes.ok) expect(xlRes.value.byteLength).toBeGreaterThan(200);

    const zipRes = await gen.generateMintsZipBundle({
      files: [{ name: 'ko_01.txt', content: 'sample', batchIndex: 1 }],
    });
    expect(zipRes.ok).toBe(true);
    if (zipRes.ok) expect(zipRes.value.byteLength).toBeGreaterThan(30);
  });

  it('[Falsification #1] 空のmintsファイル配列を INVALID_INPUT で拒否する', async () => {
    const gen = createCourtExportGenerator({ clock: fixedClock });
    const res = await gen.generateMintsZipBundle({ files: [] });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe('INVALID_INPUT');
  });
});

describe('B-08: OfficePreviewAdapter (docs/interfaces/B08-office-preview-adapter.md)', () => {
  it('[Confirmation] 有効な.xlsxバイナリから読取専用CSVテキストを抽出する', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([{ 日付: '2026-04-10', 金額: 50000 }]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const res = await officePreviewAdapter.extractReadOnlyPreview('ledger.xlsx', arr);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.kind).toBe('xlsx');
    expect(res.value.textPreview).toContain('50000');
  });

  it('[Falsification #1 & #8] 非対応拡張子および0バイト空バッファを INVALID_INPUT で拒否する', async () => {
    const rExt = await officePreviewAdapter.extractReadOnlyPreview(
      'malware.exe',
      new ArrayBuffer(8),
    );
    const rEmpty = await officePreviewAdapter.extractReadOnlyPreview(
      'empty.docx',
      new ArrayBuffer(0),
    );
    expect(rExt.ok).toBe(false);
    expect(rEmpty.ok).toBe(false);
  });
});

describe('B-09: OfflineShareHtmlBuilder (docs/interfaces/B09-offline-share-html-builder.md)', () => {
  it('[Falsification #11] </script> および <script> タグを完全無害化した自己完結HTMLを構築する', () => {
    const res = offlineShareHtmlBuilder.build({
      title: '共有<script>alert(1)</script>',
      envelopeJson: JSON.stringify({ note: '</script><img src=x><!--comment-->' }),
      shareKeyHint: 'SKB-1234',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).not.toContain('</script><img');
    expect(res.value).not.toContain('<script>alert(1)</script>');
    expect(res.value).not.toContain('<!--comment-->');
  });

  it('[Falsification #1 & #8] 空文字または不正JSON構文のエンベロープを INVALID_INPUT で拒否する', () => {
    expect(
      offlineShareHtmlBuilder.build({ title: 'a', envelopeJson: '', shareKeyHint: 'x' }).ok,
    ).toBe(false);
    expect(
      offlineShareHtmlBuilder.build({ title: 'a', envelopeJson: '{broken-json', shareKeyHint: 'x' })
        .ok,
    ).toBe(false);
  });
});
