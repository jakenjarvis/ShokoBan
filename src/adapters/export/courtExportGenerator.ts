/**
 * Phase 4 Green: B-07 CourtExportGenerator
 * 参照IF定義書: docs/interfaces/B07-court-export-generator.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import JSZip from 'jszip';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as XLSX from 'xlsx';
import type {
  ClockPort,
  OutputPosition,
  ReconciledScheduleStatus,
  Result,
} from '../../domain/contracts';
import type {
  CourtExportGeneratorContract,
  CourtExportGeneratorDeps,
} from './courtExportGenerator.contract';

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const A4_CANVAS_WIDTH_PX = 1240;
const A4_CANVAS_HEIGHT_PX = 1754;

const defaultClock: ClockPort = {
  nowIso: () => new Date().toISOString(),
  nowEpochMs: () => Date.now(),
};

export async function rasterizeRedactedPreviewPng(params: {
  readonly title: string;
  readonly lines: readonly string[];
  readonly redactedLineIndices: readonly number[];
  readonly stampLabel: string;
}): Promise<Uint8Array> {
  if (typeof document === 'undefined') return new Uint8Array();
  const canvas = document.createElement('canvas');
  canvas.width = A4_CANVAS_WIDTH_PX;
  canvas.height = A4_CANVAS_HEIGHT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 4;
  ctx.strokeRect(940, 48, 240, 64);
  ctx.fillStyle = '#DC2626';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(params.stampLabel, 960, 90);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(params.title, 80, 140);

  ctx.font = '24px monospace';
  let y = 210;
  params.lines.forEach((line, idx) => {
    if (params.redactedLineIndices.includes(idx)) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(80, y - 24, 1080, 34);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillText(line.slice(0, 62), 80, y);
    }
    y += 44;
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

function toWinAnsiSafe(raw: string): string {
  // pdf-lib StandardFonts.Helvetica only encodes WinAnsi (0x20-0x7E)
  const cleaned = raw.replace(/[^\x20-\x7E]/g, '').trim();
  return cleaned.length > 0
    ? cleaned
    : '(Japanese text rendered in attached sheet / Unicode metadata)';
}

export function createCourtExportGenerator(
  deps: CourtExportGeneratorDeps = {},
): CourtExportGeneratorContract {
  const clock = deps.clock ?? defaultClock;

  return {
    async detectPdfPasswordProtected(bytes: Uint8Array): Promise<boolean> {
      try {
        await PDFDocument.load(bytes, { ignoreEncryption: false });
        return false;
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        return msg.includes('encrypt') || msg.includes('password');
      }
    },

    async generateSubmissionSummaryPdf(params: {
      readonly caseTitle: string;
      readonly position: OutputPosition;
      readonly courtName: string;
      readonly exhibits: readonly {
        readonly displayLabel: string;
        readonly evidenceId: string;
        readonly title: string;
        readonly sha256: string;
        readonly processingSummary: string;
      }[];
      readonly includeRasterizedRedactionDemoPage?: boolean;
    }): Promise<Result<Uint8Array>> {
      if (!params.caseTitle.trim()) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: '事案名が空です。' } };
      }
      try {
        const pdf = await PDFDocument.create();
        pdf.setTitle(params.caseTitle);
        pdf.setSubject(`ShokoBan Submission Package (${params.position})`);
        const font = await pdf.embedFont(StandardFonts.Helvetica);

        // In browser runtime, render full Japanese A4 summary sheet via Canvas -> PNG so CJK renders crisply
        const jpSummaryPng = await rasterizeRedactedPreviewPng({
          title: `証拠番 提出パッケージ：${params.caseTitle}`,
          lines: [
            `提出先裁判所：${params.courtName || '（簡易裁判所 未指定）'}`,
            `出力立場：${params.position === 'plaintiff' ? '原告（甲号証）' : params.position === 'defendant' ? '被告（乙号証）' : '中立（資料番号）'}`,
            `生成日時(UTC)：${clock.nowIso()}`,
            '--- 証跡一覧（SHA-256 原本完全性証明） ---',
            ...params.exhibits
              .slice(0, 26)
              .map(
                (ex) =>
                  `${ex.displayLabel} [${ex.evidenceId}] ${ex.title} / ${ex.processingSummary} (${ex.sha256.slice(0, 16)}...)`,
              ),
          ],
          redactedLineIndices: [],
          stampLabel:
            params.position === 'defendant'
              ? '乙号証'
              : params.position === 'plaintiff'
                ? '甲号証'
                : '中立資料',
        });

        if (jpSummaryPng.length > 0) {
          const summaryImg = await pdf.embedPng(jpSummaryPng);
          const jpPage = pdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
          jpPage.drawImage(summaryImg, { x: 0, y: 0, width: A4_WIDTH_PT, height: A4_HEIGHT_PT });
        }

        // Machine-readable ASCII integrity index page (always present in both browser & headless runtimes)
        const page = pdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
        const posText =
          params.position === 'plaintiff'
            ? 'Plaintiff Mode (Complaint & Exhibit Ko)'
            : params.position === 'defendant'
              ? 'Defendant Mode (Answer & Exhibit Otsu)'
              : 'Neutral Archival Package (Chronology & Materials)';

        page.drawText('ShokoBan - Court Submission & Evidence Integrity Index', {
          x: 42,
          y: 790,
          size: 16,
          font,
          color: rgb(0.118, 0.227, 0.373),
        });
        page.drawText(`Mode: ${posText}`, { x: 42, y: 765, size: 11, font });
        page.drawText(`Court: ${toWinAnsiSafe(params.courtName || 'Unspecified Summary Court')}`, {
          x: 42,
          y: 748,
          size: 10,
          font,
        });
        page.drawText(`Generated UTC: ${clock.nowIso()}`, {
          x: 42,
          y: 732,
          size: 9,
          font,
          color: rgb(0.35, 0.4, 0.48),
        });

        let y = 700;
        for (const ex of params.exhibits) {
          if (y < 80) break;
          page.drawText(`[${toWinAnsiSafe(ex.evidenceId)}] SHA-256: ${ex.sha256.slice(0, 32)}...`, {
            x: 42,
            y,
            size: 9,
            font,
          });
          y -= 16;
        }

        if (params.includeRasterizedRedactionDemoPage) {
          const pngBytes = await rasterizeRedactedPreviewPng({
            title: '黒塗り焼き込み証跡プレビュー（テキスト層物理除去済）',
            lines: [
              `事案名：${params.caseTitle}`,
              '行1：対象取引に関する客観的記録（原本保全済）',
              'REDACTED_PRIVATE_ACCOUNT_LINE',
              '行3：原本ファイルはSHA-256/512二重ハッシュで別途不変保存されています',
            ],
            redactedLineIndices: [2],
            stampLabel:
              params.position === 'defendant'
                ? '乙第1号証'
                : params.position === 'plaintiff'
                  ? '甲第1号証'
                  : '資料1',
          });
          if (pngBytes.length > 0) {
            const pngImage = await pdf.embedPng(pngBytes);
            const rPage = pdf.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
            rPage.drawImage(pngImage, { x: 0, y: 0, width: A4_WIDTH_PT, height: A4_HEIGHT_PT });
          }
        }

        const saved = await pdf.save();
        return { ok: true, value: saved };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: '提出用PDFの生成に失敗しました。' },
        };
      }
    },

    generatePaymentLedgerExcel(params: {
      readonly caseTitle: string;
      readonly reconciled: readonly ReconciledScheduleStatus[];
      readonly delayDamagesYen: number;
      readonly stampDutyYen: number;
    }): Result<Uint8Array> {
      if (!params.caseTitle.trim()) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: '事案名が空です。' } };
      }
      try {
        const rows = params.reconciled.map((r, idx) => ({
          回数: idx + 1,
          予定取引ID: r.scheduledTxId,
          約定支払期日: r.dueDateYmd,
          約定金額_円: r.expectedYen,
          実入金合計_円: r.paidYen,
          未払残高_円: r.unpaidYen,
          ステータス: r.status,
          遅延日数: r.delayDays,
          充当実績ID: r.linkedActualTxIds.join(', '),
        }));
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, '支払経過・未払残高一覧');

        const summaryWs = XLSX.utils.json_to_sheet([
          { 項目: '事案名', 値: params.caseTitle },
          { 項目: '未払元金合計(円)', 値: params.reconciled.reduce((s, r) => s + r.unpaidYen, 0) },
          { 項目: '遅延損害金(円)', 値: params.delayDamagesYen },
          { 項目: '収入印紙代目安(円)', 値: params.stampDutyYen },
        ]);
        XLSX.utils.book_append_sheet(wb, summaryWs, '集計サマリ');

        const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
        return { ok: true, value: new Uint8Array(out) };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: 'Excel計算書の生成に失敗しました。' },
        };
      }
    },

    async generateMintsZipBundle(params: {
      readonly files: readonly {
        readonly name: string;
        readonly content: string | Uint8Array;
        readonly batchIndex: number;
      }[];
    }): Promise<Result<Uint8Array>> {
      if (params.files.length === 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'ZIPに含めるファイルが0件です。' },
        };
      }
      try {
        const zip = new JSZip();
        for (const f of params.files) {
          zip.file(`batch_${f.batchIndex}/${f.name}`, f.content);
        }
        const bytes = await zip.generateAsync({ type: 'uint8array' });
        return { ok: true, value: bytes };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: 'mints用ZIPバッチの生成に失敗しました。' },
        };
      }
    },
  };
}

export const defaultCourtExportGenerator = createCourtExportGenerator();
