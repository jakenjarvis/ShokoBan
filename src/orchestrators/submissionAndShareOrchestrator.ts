/**
 * 実装: O-06 SubmissionAndShareOrchestrator
 * 参照IF定義書: docs/interfaces/O06-submission-and-share-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { PdfExhibitPageInput } from '../adapters/export/courtPdfExportAdapter.contract';
import type { ECertifiedMailDocxOutput } from '../adapters/export/eCertifiedMailDocxAdapter.contract';
import type { MintsZipBatchOutput } from '../adapters/export/mintsZipExportAdapter.contract';
import type { PaymentExcelSheetRow } from '../adapters/export/paymentExcelExportAdapter.contract';
import type {
  StitchableImageMimeType,
  StitchImageItemInput,
} from '../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type {
  AadContext,
  CopyKind,
  NameDisplayMode,
  OutputPosition,
  Result,
} from '../domain/common/contracts';
import type {
  CertifiedMailFormatOptions,
  CertifiedMailFormattedResult,
  ECertifiedMailDocumentPlan,
  ECertifiedMailDraftInput,
} from '../domain/output/certifiedMailFormatter.contract';
import type { ExhibitSourceItem } from '../domain/output/exhibitNumberingAndBriefEngine.contract';
import type { MintsCandidateFile } from '../domain/output/mintsSubmissionPlanner.contract';
import type { PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import {
  type AllowedShareAttachmentMimeType,
  type ScopedShareSpec,
  SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES,
  SHARE_OFFLINE_MAX_ATTACHMENT_BYTES,
  type ShareDeliveryMode,
  type SharedEvidenceAttachment,
  type SharePermissionMode,
} from '../domain/share/scopedSharePolicyEngine.contract';
import type {
  ScopedShareCreatedResult,
  ShareAttachmentSelection,
  SubmissionAndShareOrchestrator,
  SubmissionAndShareOrchestratorDeps,
  SubmissionCaseDataset,
  SubmissionEvidenceBundleItem,
} from './submissionAndShareOrchestrator.contract';

const STITCHABLE_IMAGE_MIMES = new Set<string>(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_SHARE_ATTACHMENT_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);
const COMBINED_REFERENCE_HEADER_TEXT =
  '【参考結合資料】複数画像を参考用に縦連結しています（原本は個別証跡として保全済）';
const COMBINED_REFERENCE_WARNING_TEXT =
  '参考結合レイアウト（combined-reference-with-warning）で複数画像を連結出力しました。原本は個別証跡として保全されています。';

function isStitchableImageMime(mime: string): mime is StitchableImageMimeType {
  return STITCHABLE_IMAGE_MIMES.has(mime);
}

function isAllowedShareAttachmentMime(mime: string): mime is AllowedShareAttachmentMimeType {
  return ALLOWED_SHARE_ATTACHMENT_MIMES.has(mime);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function normalizeConvertedFileName(originalName: string, targetExt: 'png' | 'pdf'): string {
  const cleaned = originalName.replace(/[/\\]/g, '_').replace(/\.[^.]+$/, '');
  const base = cleaned.trim().length > 0 ? cleaned.trim() : 'evidence';
  return `${base}_redacted.${targetExt}`;
}

function escapeXml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function generateShareWords(bytes: Uint8Array): readonly string[] {
  const words: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const hi = bytes[i * 2] ?? 0;
    const lo = bytes[i * 2 + 1] ?? 0;
    words.push(`shoko-${((hi << 8) | lo).toString(16).padStart(4, '0')}`);
  }
  return words;
}

export function createSubmissionAndShareOrchestrator(
  deps: SubmissionAndShareOrchestratorDeps,
): SubmissionAndShareOrchestrator {
  const requireDataset = (caseId: string): Result<SubmissionCaseDataset> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }
    const dataset = deps.context.getCaseDataset(caseId);
    if (!dataset) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案のデータが見つかりません。' },
      };
    }
    return { ok: true, value: dataset };
  };

  const applyDisplayMode = (
    text: string,
    displayMode: NameDisplayMode,
    rules: readonly PseudonymRule[],
  ): string => {
    if (displayMode !== 'pseudonym') {
      return text;
    }
    const masked = deps.pseudonymEngine.applyPseudonyms(text, rules);
    return masked.ok ? masked.value.outputText : text;
  };

  const exportSubmissionPdf = async (input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly copyKind: CopyKind;
  }): Promise<
    Result<{
      readonly fileName: string;
      readonly bytes: Uint8Array;
      readonly warnings: readonly string[];
    }>
  > => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const pwProtected = dataset.exhibits.find((e) => e.isPasswordProtectedPdf);
    if (pwProtected) {
      return {
        ok: false,
        error: {
          code: 'PASSWORD_PROTECTED_PDF',
          message: `パスワード保護PDF（${pwProtected.fileName}）はそのまま提出できません。解除後に再登録してください。`,
        },
      };
    }

    const taskId = `export-pdf-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '提出用PDFを生成中');

    const maskedSources: ExhibitSourceItem[] = [];
    for (const item of dataset.exhibits) {
      const summarized = deps.redactionRecipe.summarizeForEvidenceDescription(item.recipe);
      if (!summarized.ok) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: summarized.error.message,
        });
        return summarized;
      }
      const resolvedRedactionDetails =
        item.sourceItem.redactionDetails ?? summarized.value.redactionDetails;
      maskedSources.push({
        ...item.sourceItem,
        title: applyDisplayMode(item.sourceItem.title, input.displayMode, dataset.pseudonymRules),
        processingSummary: applyDisplayMode(
          item.sourceItem.processingSummary,
          input.displayMode,
          dataset.pseudonymRules,
        ),
        redactionDetails: resolvedRedactionDetails.map((detail) => ({
          pageNumber: detail.pageNumber,
          reason: applyDisplayMode(detail.reason, input.displayMode, dataset.pseudonymRules),
          basisLawIds: [...detail.basisLawIds],
        })),
      });
    }

    const assignedRes = deps.exhibitEngine.assignExhibits(
      input.position,
      input.displayMode,
      maskedSources,
    );
    if (!assignedRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: assignedRes.error.message });
      return assignedRes;
    }

    const auditMap: Record<string, string> = {};
    for (const item of dataset.exhibits) {
      if (item.auditHistorySummary) {
        auditMap[item.sourceItem.evidenceId] = applyDisplayMode(
          item.auditHistorySummary,
          input.displayMode,
          dataset.pseudonymRules,
        );
      }
    }

    const rowsRes = deps.exhibitEngine.buildEvidenceDescriptionRows(
      assignedRes.value,
      maskedSources,
      auditMap,
    );
    if (!rowsRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: rowsRes.error.message });
      return rowsRes;
    }

    const exhibitGroups: {
      readonly exhibitLabel: string;
      readonly pages: readonly PdfExhibitPageInput[];
    }[] = [];
    const warnings: string[] = [];

    for (let i = 0; i < dataset.exhibits.length; i += 1) {
      const exhibit = dataset.exhibits[i];
      const assigned = assignedRes.value[i];
      if (!exhibit || !assigned) continue;

      if (assigned.pseudonymImageWarning) {
        warnings.push(assigned.pseudonymImageWarning);
      }

      // 同一 groupKey で連続配置された combined-reference-with-warning 画像群を 1 結合グループとして連結焼込
      if (
        exhibit.recipe.layoutMode === 'combined-reference-with-warning' &&
        isStitchableImageMime(exhibit.mimeType)
      ) {
        const groupKey = (exhibit.sourceItem.groupKey ?? '').trim();
        const grouped: SubmissionEvidenceBundleItem[] = [exhibit];
        let nextIndex = i + 1;
        while (groupKey.length > 0 && nextIndex < dataset.exhibits.length) {
          const candidate = dataset.exhibits[nextIndex];
          const candidateAssigned = assignedRes.value[nextIndex];
          if (!candidate) {
            break;
          }
          if (
            candidate.recipe.layoutMode !== 'combined-reference-with-warning' ||
            !isStitchableImageMime(candidate.mimeType) ||
            (candidate.sourceItem.groupKey ?? '').trim() !== groupKey
          ) {
            break;
          }
          if (candidateAssigned?.pseudonymImageWarning) {
            warnings.push(candidateAssigned.pseudonymImageWarning);
          }
          grouped.push(candidate);
          nextIndex += 1;
        }

        const stitchItems: StitchImageItemInput[] = grouped.map((item) => ({
          sourceBytes: item.fileBytes,
          mimeType: item.mimeType as StitchableImageMimeType,
          redactions: item.recipe.redactions.filter((r) => r.pageNumber === 1),
          highlights: item.recipe.highlights.filter((h) => h.pageNumber === 1),
        }));

        const stitched = await deps.pdfInspect.stitchImagesWithLayout({
          items: stitchItems,
          warningHeaderText: COMBINED_REFERENCE_HEADER_TEXT,
          exhibitStampLabel: assigned.displayLabel,
          paperSize: 'A4',
          dpi: 150,
        });
        if (!stitched.ok) {
          deps.uiFeedback.finishTask(taskId, {
            ok: false,
            rawErrorMessage: stitched.error.message,
          });
          return stitched;
        }

        const stitchedPages: PdfExhibitPageInput[] = stitched.value.map((rendered, idx) => ({
          processingMode: 'rasterize-burn-in-no-text-layer',
          pageNumber: idx + 1,
          rasterizedPngBytes: rendered.pngBytes,
          paperSize: 'A4',
        }));

        exhibitGroups.push({
          exhibitLabel: assigned.displayLabel,
          pages: stitchedPages,
        });
        warnings.push(COMBINED_REFERENCE_WARNING_TEXT);
        i = nextIndex - 1;
        continue;
      }

      const planRes = deps.redactionRecipe.planPageProcessingModes(
        exhibit.recipe,
        exhibit.pageCount,
      );
      if (!planRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: planRes.error.message });
        return planRes;
      }

      const groupPages: PdfExhibitPageInput[] = [];
      for (const pagePlan of planRes.value) {
        if (pagePlan.mode === 'rasterize-burn-in-no-text-layer') {
          const pageRects = exhibit.recipe.redactions.filter(
            (r) => r.pageNumber === pagePlan.pageNumber,
          );
          const pageHighlights = exhibit.recipe.highlights.filter(
            (h) => h.pageNumber === pagePlan.pageNumber,
          );
          const burned = await deps.pdfInspect.rasterizePageWithLayout({
            sourceBytes: exhibit.fileBytes,
            mimeType: exhibit.mimeType,
            pageNumber: pagePlan.pageNumber,
            redactions: pageRects,
            highlights: pageHighlights,
            exhibitStampLabel: assigned.displayLabel,
            dpi: 200,
            layoutMode: exhibit.recipe.layoutMode,
          });
          if (!burned.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: burned.error.message,
            });
            return burned;
          }
          const pagePaperSize = exhibit.recipe.layoutMode === 'a3-merge' ? 'A3' : 'A4';
          for (const renderedPage of burned.value) {
            groupPages.push({
              processingMode: 'rasterize-burn-in-no-text-layer',
              pageNumber: pagePlan.pageNumber,
              rasterizedPngBytes: renderedPage.pngBytes,
              paperSize: pagePaperSize,
            });
          }
        } else {
          const rawOcr = exhibit.ocrTextByPage?.[pagePlan.pageNumber];
          const sourceMimeType =
            exhibit.mimeType === 'application/pdf' ||
            exhibit.mimeType === 'image/png' ||
            exhibit.mimeType === 'image/jpeg'
              ? exhibit.mimeType
              : undefined;
          groupPages.push({
            processingMode: 'preserve-with-transparent-ocr-layer',
            pageNumber: pagePlan.pageNumber,
            originalPageImageOrPdfBytes: exhibit.fileBytes,
            ...(sourceMimeType !== undefined ? { sourceMimeType } : {}),
            ...(sourceMimeType === 'application/pdf'
              ? { sourcePdfPageIndex: pagePlan.pageNumber - 1 }
              : {}),
            transparentOcrText:
              rawOcr !== undefined
                ? applyDisplayMode(rawOcr, input.displayMode, dataset.pseudonymRules)
                : undefined,
          });
        }
      }
      exhibitGroups.push({
        exhibitLabel: assigned.displayLabel,
        pages: groupPages,
      });
    }

    let dynamicStampFeeYen = 0;
    if (dataset.scheduledTransactions.length > 0) {
      const reconciled = deps.ledgerEngine.reconcileMn(
        dataset.scheduledTransactions,
        dataset.actualTransactions,
        dataset.allocations,
      );
      if (reconciled.ok) {
        const totalUnpaid = reconciled.value.rows.reduce(
          (acc, row) => acc + row.unpaidAmountYen,
          0,
        );
        if (totalUnpaid > 0) {
          const stampRes = deps.claimCalculator.calculateCourtStampFee(totalUnpaid);
          if (stampRes.ok) {
            dynamicStampFeeYen = stampRes.value.stampFeeYen;
          }
        }
      }
    }

    const pdfRes = await deps.courtPdfExport.generateSubmissionPdf({
      caseTitle: applyDisplayMode(dataset.caseTitle, input.displayMode, dataset.pseudonymRules),
      position: input.position,
      courtName: dataset.courtName ?? '管轄裁判所',
      stampFeeYen: dynamicStampFeeYen,
      postageHintYen: dataset.postageHintYen ?? 0,
      ...(dataset.postageBreakdownNote !== undefined
        ? { postageBreakdownNote: dataset.postageBreakdownNote }
        : {}),
      ...(dataset.originalChecklistItems !== undefined
        ? {
            originalChecklistItems: dataset.originalChecklistItems.map((item) =>
              applyDisplayMode(item, input.displayMode, dataset.pseudonymRules),
            ),
          }
        : {}),
      copyKind: input.copyKind,
      evidenceDescriptionRows: rowsRes.value,
      exhibitPages: exhibitGroups,
    });
    if (!pdfRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: pdfRes.error.message });
      return pdfRes;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        fileName: `submission_${input.caseId}_${input.copyKind}.pdf`,
        bytes: pdfRes.value,
        warnings: Array.from(new Set(warnings)),
      },
    };
  };

  const exportPaymentExcel = async (input: {
    readonly caseId: string;
    readonly asOfDateYmd: string;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>> => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const taskId = `export-excel-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '入出金・遅延損害金Excelを生成中');

    const reconciledRes = deps.ledgerEngine.reconcileMn(
      dataset.scheduledTransactions,
      dataset.actualTransactions,
      dataset.allocations,
    );
    if (!reconciledRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: reconciledRes.error.message,
      });
      return reconciledRes;
    }

    const rows: PaymentExcelSheetRow[] = [];
    let totalUnpaidPrincipalYen = 0;
    let totalDelayDamagesYen = 0;
    for (const row of reconciledRes.value.rows) {
      const dmgRes = deps.claimCalculator.calculateDelayDamages({
        principalYen: row.unpaidAmountYen,
        annualRateBps: dataset.annualInterestRateBps,
        dueDateYmd: row.dueDateYmd,
        asOfDateYmd: input.asOfDateYmd,
        leapYearMode: 'fixed-365',
      });
      const delayDamagesYen = dmgRes.ok ? dmgRes.value.delayDamagesYen : 0;
      const overdueDays = dmgRes.ok ? dmgRes.value.overdueDays : 0;
      totalUnpaidPrincipalYen += row.unpaidAmountYen;
      totalDelayDamagesYen += delayDamagesYen;
      rows.push({
        scheduledTxId: row.scheduledTxId,
        dueDateYmd: row.dueDateYmd,
        expectedAmountYen: row.expectedAmountYen,
        paidAmountYen: row.paidAmountYen,
        unpaidAmountYen: row.unpaidAmountYen,
        statusLabel: row.status,
        overdueDays,
        delayDamagesYen,
        evidenceBasisRef: row.scheduledTxId,
      });
    }

    const stampRes = deps.claimCalculator.calculateCourtStampFee(
      Math.max(1, totalUnpaidPrincipalYen),
    );
    const stampFeeYen = stampRes.ok ? stampRes.value.stampFeeYen : 0;

    const workbookRes = await deps.paymentExcelExport.generateWorkbookBytes({
      caseTitle: applyDisplayMode(dataset.caseTitle, input.displayMode, dataset.pseudonymRules),
      asOfDateYmd: input.asOfDateYmd,
      rows,
      totalUnpaidPrincipalYen,
      totalDelayDamagesYen,
      stampFeeYen,
    });
    if (!workbookRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: workbookRes.error.message });
      return workbookRes;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        fileName: `payment_ledger_${input.caseId}.xlsx`,
        bytes: workbookRes.value,
      },
    };
  };

  const exportMintsZipBatches = async (input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<readonly MintsZipBatchOutput[]>> => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const pwProtected = dataset.exhibits.find((e) => e.isPasswordProtectedPdf);
    if (pwProtected) {
      return {
        ok: false,
        error: {
          code: 'PASSWORD_PROTECTED_PDF',
          message: `mints提出禁止のパスワード保護PDF（${pwProtected.fileName}）が含まれています。`,
        },
      };
    }

    const taskId = `export-mints-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'mints提出用ZIPバッチを生成中');

    const maskedSources = dataset.exhibits.map((e) => ({
      ...e.sourceItem,
      title: applyDisplayMode(e.sourceItem.title, input.displayMode, dataset.pseudonymRules),
    }));
    const assignedRes = deps.exhibitEngine.assignExhibits(
      input.position,
      input.displayMode,
      maskedSources,
    );
    if (!assignedRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: assignedRes.error.message });
      return assignedRes;
    }

    // 不変条件: 未加工・未黒塗り・EXIF残存の原本を直接ZIP格納せず、全証跡をサニタイズ済PDFへ変換する
    const sanitizedPdfByEvidenceId = new Map<string, Uint8Array>();
    const generatedCandidates: MintsCandidateFile[] = [];

    for (let idx = 0; idx < dataset.exhibits.length; idx += 1) {
      const exhibit = dataset.exhibits[idx];
      const assigned = assignedRes.value[idx];
      if (!exhibit || !assigned) continue;

      const planRes = deps.redactionRecipe.planPageProcessingModes(
        exhibit.recipe,
        exhibit.pageCount,
      );
      if (!planRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: planRes.error.message });
        return planRes;
      }

      const paperSize: 'A4' | 'A3' = exhibit.recipe.layoutMode === 'a3-merge' ? 'A3' : 'A4';
      const mintsPages: PdfExhibitPageInput[] = [];
      for (const pagePlan of planRes.value) {
        const mustRasterize =
          pagePlan.mode === 'rasterize-burn-in-no-text-layer' ||
          exhibit.mimeType.startsWith('image/');
        if (mustRasterize) {
          const pageRects = exhibit.recipe.redactions.filter(
            (r) => r.pageNumber === pagePlan.pageNumber,
          );
          const pageHighlights = exhibit.recipe.highlights.filter(
            (h) => h.pageNumber === pagePlan.pageNumber,
          );
          const burned = await deps.pdfInspect.rasterizePageWithLayout({
            sourceBytes: exhibit.fileBytes,
            mimeType: exhibit.mimeType,
            pageNumber: pagePlan.pageNumber,
            redactions: pageRects,
            highlights: pageHighlights,
            exhibitStampLabel: assigned.displayLabel,
            dpi: 200,
            paperSize,
            layoutMode: exhibit.recipe.layoutMode,
          });
          if (!burned.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: burned.error.message,
            });
            return burned;
          }
          for (const renderedPage of burned.value) {
            mintsPages.push({
              processingMode: 'rasterize-burn-in-no-text-layer',
              pageNumber: pagePlan.pageNumber,
              rasterizedPngBytes: renderedPage.pngBytes,
              paperSize,
            });
          }
        } else {
          const rawOcr = exhibit.ocrTextByPage?.[pagePlan.pageNumber];
          mintsPages.push({
            processingMode: 'preserve-with-transparent-ocr-layer',
            pageNumber: pagePlan.pageNumber,
            originalPageImageOrPdfBytes: exhibit.fileBytes,
            sourceMimeType: 'application/pdf',
            sourcePdfPageIndex: pagePlan.pageNumber - 1,
            paperSize,
            transparentOcrText:
              rawOcr !== undefined
                ? applyDisplayMode(rawOcr, input.displayMode, dataset.pseudonymRules)
                : undefined,
          });
        }
      }

      const mintsPdfRes = await deps.courtPdfExport.generateMintsExhibitPdf({
        exhibitLabel: assigned.displayLabel,
        pages: mintsPages,
        paperSize,
      });
      if (!mintsPdfRes.ok) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: mintsPdfRes.error.message,
        });
        return mintsPdfRes;
      }

      sanitizedPdfByEvidenceId.set(exhibit.sourceItem.evidenceId, mintsPdfRes.value);
      generatedCandidates.push({
        evidenceId: exhibit.sourceItem.evidenceId,
        exhibitLabel: assigned.displayLabel,
        originalTitle: applyDisplayMode(
          exhibit.sourceItem.title,
          input.displayMode,
          dataset.pseudonymRules,
        ),
        extension: 'pdf',
        sizeBytes: mintsPdfRes.value.byteLength,
        isPasswordProtectedPdf: false,
        pageSizeSpec: paperSize,
      });
    }

    const candidates: MintsCandidateFile[] =
      dataset.mintsCandidates !== undefined ? [...dataset.mintsCandidates] : generatedCandidates;

    const planRes = deps.mintsPlanner.planBatchSubmission(candidates);
    if (!planRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: planRes.error.message });
      return planRes;
    }
    if (planRes.value.blockingErrors.length > 0) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: planRes.value.blockingErrors[0] ?? 'mints提出前チェックエラー',
      });
      return {
        ok: false,
        error: {
          code: 'PASSWORD_PROTECTED_PDF',
          message: planRes.value.blockingErrors.join(' / '),
        },
      };
    }

    const entries: {
      readonly batchIndex: number;
      readonly safeFileName: string;
      readonly bytes: Uint8Array;
    }[] = [];
    for (const planned of planRes.value.plannedFiles) {
      const sanitizedBytes = sanitizedPdfByEvidenceId.get(planned.evidenceId);
      if (!sanitizedBytes) {
        const msg = `証跡「${planned.evidenceId}」のサニタイズ済 PDF が生成されていません。`;
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: msg });
        return {
          ok: false,
          error: { code: 'INVARIANT_VIOLATION', message: msg },
        };
      }
      entries.push({
        batchIndex: planned.batchIndex,
        safeFileName: planned.safeFileName,
        bytes: sanitizedBytes,
      });
    }

    let multiPartyCsvText: string | undefined;
    if (dataset.multiPartyRows && dataset.multiPartyRows.length > 0) {
      const maskedRows = dataset.multiPartyRows.map((row) => ({
        role: row.role,
        name: applyDisplayMode(row.name, input.displayMode, dataset.pseudonymRules),
        postalCode: row.postalCode,
        address: applyDisplayMode(row.address, input.displayMode, dataset.pseudonymRules),
      }));
      const csvRes = deps.mintsPlanner.buildMultiPartyCsv(maskedRows);
      if (!csvRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: csvRes.error.message });
        return csvRes;
      }
      multiPartyCsvText = csvRes.value;
    }

    const manifestText = planRes.value.plannedFiles
      .map((f) => `${f.batchIndex}\t${f.safeFileName}\t${f.sizeBytes}`)
      .join('\n');
    const zipRes = await deps.mintsZipExport.generateBatchZips({
      entries,
      manifestText,
      ...(multiPartyCsvText !== undefined ? { multiPartyCsvText } : {}),
    });
    if (!zipRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: zipRes.error.message });
      return zipRes;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return zipRes;
  };

  const exportCertifiedMail = async (input: {
    readonly caseId: string;
    readonly documentId: string;
    readonly options: CertifiedMailFormatOptions;
    readonly displayMode: NameDisplayMode;
  }): Promise<
    Result<{
      readonly formatted: CertifiedMailFormattedResult;
      readonly fileName: string;
      readonly textUtf8: string;
    }>
  > => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const doc = dataset.documentsById[input.documentId];
    if (!doc) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象文書が見つかりません。' },
      };
    }

    const taskId = `export-certified-mail-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '内容証明郵便書式を整形中');

    const preparedText = applyDisplayMode(doc.text, input.displayMode, dataset.pseudonymRules);
    const formattedRes = deps.certifiedMailFormatter.formatCertifiedMail(
      preparedText,
      input.options,
    );
    if (!formattedRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: formattedRes.error.message,
      });
      return formattedRes;
    }

    const textUtf8 = formattedRes.value.pages.map((p) => p.join('\n')).join('\n--- PAGE ---\n');
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        formatted: formattedRes.value,
        fileName: `certified_mail_${input.documentId}.txt`,
        textUtf8,
      },
    };
  };

  const exportECertifiedMailDocx = async (input: {
    readonly caseId: string;
    readonly draft: ECertifiedMailDraftInput;
    readonly displayMode: NameDisplayMode;
    readonly fileNameBase?: string;
  }): Promise<
    Result<{
      readonly plan: ECertifiedMailDocumentPlan;
      readonly docx: ECertifiedMailDocxOutput;
    }>
  > => {
    if (input.displayMode !== 'real-name' && input.displayMode !== 'pseudonym') {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'displayMode',
          message: 'displayMode は real-name または pseudonym を指定してください。',
        },
      };
    }

    if (
      !input.draft ||
      typeof input.draft !== 'object' ||
      typeof input.draft.title !== 'string' ||
      typeof input.draft.bodyText !== 'string' ||
      (input.draft.documentDateText !== undefined &&
        typeof input.draft.documentDateText !== 'string') ||
      !input.draft.sender ||
      typeof input.draft.sender !== 'object' ||
      typeof input.draft.sender.name !== 'string' ||
      typeof input.draft.sender.address !== 'string' ||
      !input.draft.recipient ||
      typeof input.draft.recipient !== 'object' ||
      typeof input.draft.recipient.name !== 'string' ||
      typeof input.draft.recipient.address !== 'string'
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'draft',
          message: 'e内容証明ドラフト（draft）の構造が不正です。',
        },
      };
    }

    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const docxExport = deps.eCertifiedMailDocxExport;
    if (!docxExport) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'e内容証明 .docx 出力アダプタ（B-15）が構成されていません。',
        },
      };
    }

    return deps.uiFeedback.runTrackedTask('e内容証明 .docx を検証・生成中', async (report) => {
      report(20);
      const preparedDraft: ECertifiedMailDraftInput = {
        ...input.draft,
        title: applyDisplayMode(input.draft.title, input.displayMode, dataset.pseudonymRules),
        ...(input.draft.documentDateText !== undefined
          ? {
              documentDateText: applyDisplayMode(
                input.draft.documentDateText,
                input.displayMode,
                dataset.pseudonymRules,
              ),
            }
          : {}),
        sender: {
          name: applyDisplayMode(
            input.draft.sender.name,
            input.displayMode,
            dataset.pseudonymRules,
          ),
          address: applyDisplayMode(
            input.draft.sender.address,
            input.displayMode,
            dataset.pseudonymRules,
          ),
        },
        recipient: {
          name: applyDisplayMode(
            input.draft.recipient.name,
            input.displayMode,
            dataset.pseudonymRules,
          ),
          address: applyDisplayMode(
            input.draft.recipient.address,
            input.displayMode,
            dataset.pseudonymRules,
          ),
        },
        bodyText: applyDisplayMode(input.draft.bodyText, input.displayMode, dataset.pseudonymRules),
      };

      const planRes = deps.certifiedMailFormatter.evaluateECertifiedMail(preparedDraft);
      if (!planRes.ok) {
        return planRes;
      }

      if (!planRes.value.compliant) {
        const msg =
          planRes.value.issues[0]?.message ??
          'e内容証明の公式制約に適合していないため .docx を出力できません。';
        return {
          ok: false,
          error: {
            code: 'INVARIANT_VIOLATION',
            message: msg,
            details: {
              issues: planRes.value.issues,
              estimatedPages: planRes.value.estimatedPages,
            },
          },
        };
      }

      report(65);
      const docxRes = await docxExport.generateDocx({
        plan: planRes.value,
        fileNameBase: input.fileNameBase,
      });
      if (!docxRes.ok) {
        return docxRes;
      }

      report(100);
      return {
        ok: true,
        value: {
          plan: planRes.value,
          docx: docxRes.value,
        },
      };
    });
  };

  const exportOrgOrRelationChart = async (input: {
    readonly caseId: string;
    readonly format: 'svg' | 'png';
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>> => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const taskId = `export-chart-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '組織図・相関図を出力中');

    const maskedActors = dataset.actors.map((a) => ({
      ...a,
      displayName: applyDisplayMode(a.displayName, input.displayMode, dataset.pseudonymRules),
      roleTitle:
        a.roleTitle !== undefined
          ? applyDisplayMode(a.roleTitle, input.displayMode, dataset.pseudonymRules)
          : undefined,
    }));

    const chartRes = deps.orgChartEngine.generateChartExports(
      'actor-network',
      maskedActors,
      dataset.relations,
    );
    if (!chartRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: chartRes.error.message });
      return chartRes;
    }

    const svgNodes = maskedActors
      .map(
        (a, idx) =>
          `<text x="16" y="${32 + idx * 24}">${escapeXml(`${a.actorId}: ${a.displayName}`)}</text>`,
      )
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${Math.max(120, 48 + maskedActors.length * 24)}">${svgNodes}</svg>`;
    const bytes = new TextEncoder().encode(svg);

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        fileName: `org_relation_chart_${input.caseId}.${input.format}`,
        bytes,
      },
    };
  };

  const buildPresentationDeck = async (input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly slideMarkdown: string }>> => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    const taskId = `build-deck-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'プレゼン資料モデルを生成中');

    const maskedSources = dataset.exhibits.map((e) => ({
      ...e.sourceItem,
      title: applyDisplayMode(e.sourceItem.title, input.displayMode, dataset.pseudonymRules),
    }));
    const assignedRes = deps.exhibitEngine.assignExhibits(
      input.position,
      input.displayMode,
      maskedSources,
    );
    if (!assignedRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: assignedRes.error.message,
      });
      return assignedRes;
    }

    const deckRes = deps.exhibitEngine.buildPresentationDeckModel({
      position: input.position,
      displayMode: input.displayMode,
      caseTitle: applyDisplayMode(dataset.caseTitle, input.displayMode, dataset.pseudonymRules),
      exhibits: assignedRes.value,
      timelineSummaryLines: dataset.exhibits.map((e) =>
        applyDisplayMode(e.sourceItem.title, input.displayMode, dataset.pseudonymRules),
      ),
    });
    if (!deckRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: deckRes.error.message });
      return deckRes;
    }

    const slideMarkdown = deckRes.value.slides
      .map((s) => `## ${s.title}\n\n${s.bullets.map((b) => `- ${b}`).join('\n')}`)
      .join('\n\n---\n\n');
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { slideMarkdown } };
  };

  const createScopedShare = async (input: {
    readonly caseId: string;
    readonly title: string;
    readonly mode: ShareDeliveryMode;
    readonly permission: SharePermissionMode;
    readonly maxViews: number;
    readonly expiresInDays: number;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly passcode?: string;
    readonly watermarkText?: string;
    readonly attachmentSelection?: ShareAttachmentSelection;
  }): Promise<Result<ScopedShareCreatedResult>> => {
    const datasetRes = requireDataset(input.caseId);
    if (!datasetRes.ok) return datasetRes;
    const dataset = datasetRes.value;

    if (!deps.context.isConfirmationApproved('create-share')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '限定共有の作成確認承認が必要です。' },
      };
    }

    const opMode = deps.context.getOperationMode();
    if (
      input.mode === 'firestore-link' &&
      (opMode === 'mode-a-local' || opMode === 'mode-b-byo-cloud')
    ) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message:
            '現在の運用モードではオンライン共有リンクを発行できません。オフラインHTML共有（offline-html）をご利用ください。',
        },
      };
    }

    const shareId = `share_${bytesToBase64Url(deps.csprng.randomBytes(12))}`;
    const nowIso = deps.clock.nowIso();
    const baseEpochMs = Number.isNaN(Date.parse(nowIso))
      ? deps.clock.nowEpochMs()
      : Date.parse(nowIso);
    const expiresAtIso = new Date(baseEpochMs + input.expiresInDays * 86_400_000).toISOString();
    const maskedWatermark =
      input.watermarkText !== undefined
        ? applyDisplayMode(input.watermarkText, input.displayMode, dataset.pseudonymRules)
        : undefined;
    const trimmedPasscode = input.passcode?.trim() ?? '';

    const spec: ScopedShareSpec = {
      shareId,
      caseId: input.caseId,
      title: applyDisplayMode(input.title, input.displayMode, dataset.pseudonymRules),
      mode: input.mode,
      permission: input.permission,
      maxViews: input.maxViews,
      expiresAtIso,
      passcodeRequired: trimmedPasscode.length > 0,
      ...(maskedWatermark !== undefined ? { watermarkText: maskedWatermark } : {}),
    };

    const validSpec = deps.sharePolicy.validateShareSpec(spec, nowIso);
    if (!validSpec.ok) return validSpec;

    // 共有添付の選択・黒塗り事前焼込・ハッシュ整合・サイズ上限検証を暗号化前に完了させる
    const selection: ShareAttachmentSelection = input.attachmentSelection ?? { mode: 'none' };
    const selectedExhibits: SubmissionEvidenceBundleItem[] = [];

    if (selection.mode === 'selected') {
      if (!Array.isArray(selection.evidenceIds) || selection.evidenceIds.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            field: 'attachmentSelection',
            message: '選択添付モードでは 1 件以上の evidenceId を指定してください。',
          },
        };
      }
      const seenIds = new Set<string>();
      const exhibitById = new Map(dataset.exhibits.map((ex) => [ex.sourceItem.evidenceId, ex]));
      for (const rawId of selection.evidenceIds) {
        const trimmedId = rawId.trim();
        if (trimmedId.length === 0) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              field: 'attachmentSelection',
              message: '添付対象の evidenceId に空文字は指定できません。',
            },
          };
        }
        if (seenIds.has(trimmedId)) {
          return {
            ok: false,
            error: {
              code: 'DUPLICATE_ENTITY',
              field: 'attachmentSelection',
              message: `添付対象の evidenceId が重複しています: ${trimmedId}`,
            },
          };
        }
        seenIds.add(trimmedId);
        const found = exhibitById.get(trimmedId);
        if (!found) {
          return {
            ok: false,
            error: {
              code: 'NOT_FOUND',
              field: 'attachmentSelection',
              message: `指定された証跡が見つかりません: ${trimmedId}`,
            },
          };
        }
        if (!isAllowedShareAttachmentMime(found.mimeType)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              field: 'attachmentSelection',
              message: `共有添付に未対応の MIME タイプが選択されました: ${found.mimeType}`,
            },
          };
        }
        selectedExhibits.push(found);
      }
    } else if (selection.mode === 'all-safe') {
      for (const ex of dataset.exhibits) {
        if (isAllowedShareAttachmentMime(ex.mimeType)) {
          selectedExhibits.push(ex);
        }
      }
    }

    const taskId = `create-share-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '限定E2EE共有パッケージを生成中');

    const packedAttachments: SharedEvidenceAttachment[] = [];
    for (const ex of selectedExhibits) {
      let packedBytes: Uint8Array = ex.fileBytes;
      let packedMime: AllowedShareAttachmentMimeType =
        ex.mimeType as AllowedShareAttachmentMimeType;
      let packedFileName = ex.fileName;
      let sha256 = ex.sourceItem.sha256;
      let redactedForShare = false;

      if (ex.recipe.redactions.length > 0) {
        if (ex.mimeType.startsWith('image/')) {
          const burned = await deps.pdfInspect.rasterizePageWithRedactions({
            sourceBytes: ex.fileBytes,
            mimeType: ex.mimeType,
            pageNumber: 1,
            redactions: ex.recipe.redactions.filter((r) => r.pageNumber === 1),
            highlights: ex.recipe.highlights.filter((h) => h.pageNumber === 1),
            dpi: 150,
          });
          if (!burned.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: burned.error.message,
            });
            return burned;
          }
          packedBytes = burned.value.pngBytes;
          packedMime = 'image/png';
          packedFileName = normalizeConvertedFileName(ex.fileName, 'png');
          redactedForShare = true;
        } else if (ex.mimeType === 'application/pdf') {
          if (ex.isPasswordProtectedPdf) {
            const msg = `パスワード保護PDF（${ex.fileName}）は黒塗り共有できません。`;
            deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: msg });
            return { ok: false, error: { code: 'PASSWORD_PROTECTED_PDF', message: msg } };
          }
          const planRes = deps.redactionRecipe.planPageProcessingModes(ex.recipe, ex.pageCount);
          if (!planRes.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: planRes.error.message,
            });
            return planRes;
          }
          const sanitizedPages: PdfExhibitPageInput[] = [];
          for (const pagePlan of planRes.value) {
            if (pagePlan.mode === 'rasterize-burn-in-no-text-layer') {
              const burned = await deps.pdfInspect.rasterizePageWithRedactions({
                sourceBytes: ex.fileBytes,
                mimeType: 'application/pdf',
                pageNumber: pagePlan.pageNumber,
                redactions: ex.recipe.redactions.filter(
                  (r) => r.pageNumber === pagePlan.pageNumber,
                ),
                highlights: ex.recipe.highlights.filter(
                  (h) => h.pageNumber === pagePlan.pageNumber,
                ),
                dpi: 150,
              });
              if (!burned.ok) {
                deps.uiFeedback.finishTask(taskId, {
                  ok: false,
                  rawErrorMessage: burned.error.message,
                });
                return burned;
              }
              sanitizedPages.push({
                processingMode: 'rasterize-burn-in-no-text-layer',
                pageNumber: pagePlan.pageNumber,
                rasterizedPngBytes: burned.value.pngBytes,
                paperSize: 'A4',
              });
            } else {
              const rawOcr = ex.ocrTextByPage?.[pagePlan.pageNumber];
              sanitizedPages.push({
                processingMode: 'preserve-with-transparent-ocr-layer',
                pageNumber: pagePlan.pageNumber,
                originalPageImageOrPdfBytes: ex.fileBytes,
                sourceMimeType: 'application/pdf',
                sourcePdfPageIndex: pagePlan.pageNumber - 1,
                paperSize: 'A4',
                transparentOcrText:
                  rawOcr !== undefined
                    ? applyDisplayMode(rawOcr, input.displayMode, dataset.pseudonymRules)
                    : undefined,
              });
            }
          }
          const sanitizedPdf = await deps.courtPdfExport.generateMintsExhibitPdf({
            exhibitLabel: ex.sourceItem.evidenceId,
            pages: sanitizedPages,
            paperSize: 'A4',
          });
          if (!sanitizedPdf.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: sanitizedPdf.error.message,
            });
            return sanitizedPdf;
          }
          packedBytes = sanitizedPdf.value;
          packedMime = 'application/pdf';
          packedFileName = normalizeConvertedFileName(ex.fileName, 'pdf');
          redactedForShare = true;
        }

        if (redactedForShare) {
          const hashRes = await deps.cryptoWorker.computeDualHashAsync(packedBytes);
          if (!hashRes.ok) {
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: hashRes.error.message,
            });
            return hashRes;
          }
          sha256 = hashRes.value.sha256;
        }
      }

      packedAttachments.push({
        evidenceId: ex.sourceItem.evidenceId,
        title: applyDisplayMode(ex.sourceItem.title, input.displayMode, dataset.pseudonymRules),
        fileName: packedFileName,
        mimeType: packedMime,
        sha256,
        byteSize: packedBytes.byteLength,
        redactedForShare,
        contentBase64: bytesToBase64(packedBytes),
      });
    }

    const maxAttachmentBytes =
      input.mode === 'firestore-link'
        ? SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES
        : SHARE_OFFLINE_MAX_ATTACHMENT_BYTES;
    const validAttachments = deps.sharePolicy.validateShareAttachments(
      packedAttachments,
      maxAttachmentBytes,
    );
    if (!validAttachments.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: validAttachments.error.message,
      });
      return validAttachments;
    }

    const baseShareKey = deps.csprng.randomBytes(32);
    const oneTimeKeyWords = generateShareWords(baseShareKey);
    const encodedShareKey = bytesToBase64Url(baseShareKey);

    let effectiveKey = baseShareKey;
    if (trimmedPasscode.length > 0) {
      const saltRes = deps.sharePolicy.buildPasscodeBindingSalt(shareId);
      if (!saltRes.ok) {
        baseShareKey.fill(0);
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: saltRes.error.message });
        return saltRes;
      }
      const boundRes = deps.sharePolicy.derivePasscodeBoundKey(
        baseShareKey,
        trimmedPasscode,
        saltRes.value,
      );
      if (!boundRes.ok) {
        baseShareKey.fill(0);
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: boundRes.error.message });
        return boundRes;
      }
      effectiveKey = boundRes.value;
    }

    const tenantUid = deps.context.getTenantUid() ?? 'local-user';
    const aad: AadContext = {
      tenantUid,
      scope: 'case',
      caseId: input.caseId,
      recordType: 'scoped-share',
      recordId: shareId,
      keyVersion: 1,
    };

    const sharePayloadBytes = new TextEncoder().encode(
      JSON.stringify({
        caseTitle: applyDisplayMode(dataset.caseTitle, input.displayMode, dataset.pseudonymRules),
        position: input.position,
        displayMode: input.displayMode,
        permission: validSpec.value.permission,
        exhibitCount: dataset.exhibits.length,
        attachments: validAttachments.value,
        ...(validSpec.value.watermarkText !== undefined
          ? { watermarkText: validSpec.value.watermarkText }
          : {}),
      }),
    );
    const encRes = await deps.cryptoWorker.encryptBytesAsync(sharePayloadBytes, effectiveKey, aad);
    baseShareKey.fill(0);
    if (effectiveKey !== baseShareKey) {
      effectiveKey.fill(0);
    }
    if (!encRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: encRes.error.message });
      return encRes;
    }

    if (input.mode === 'offline-html') {
      const htmlRes = deps.offlineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: validSpec.value.title,
        exportedAtIso: nowIso,
        permission: validSpec.value.permission,
        passcodeRequired: validSpec.value.passcodeRequired,
        envelope: encRes.value,
      });
      if (!htmlRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: htmlRes.error.message });
        return htmlRes;
      }
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return {
        ok: true,
        value: {
          mode: 'offline-html',
          shareId,
          fileName: `shokoban_share_${shareId}.html`,
          offlineHtml: htmlRes.value,
          oneTimeKeyWords,
        },
      };
    }

    const remoteRes = await deps.firebaseGateway.createScopedShare(
      shareId,
      tenantUid,
      validSpec.value,
      encRes.value,
    );
    if (!remoteRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: remoteRes.error.message });
      return remoteRes;
    }

    const urlRes = deps.sharePolicy.buildShareUrlWithFragment(
      deps.context.getAppBaseUrl(),
      shareId,
      encodedShareKey,
    );
    if (!urlRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: urlRes.error.message });
      return urlRes;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        mode: 'firestore-link',
        shareId,
        shareUrlWithFragment: urlRes.value,
        oneTimeKeyWords,
      },
    };
  };

  const revokeScopedShare = async (shareId: string): Promise<Result<void>> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }
    return deps.firebaseGateway.revokeScopedShare(shareId);
  };

  return {
    exportSubmissionPdf,
    exportPaymentExcel,
    exportMintsZipBatches,
    exportCertifiedMail,
    exportECertifiedMailDocx,
    exportOrgOrRelationChart,
    buildPresentationDeck,
    createScopedShare,
    revokeScopedShare,
  };
}
