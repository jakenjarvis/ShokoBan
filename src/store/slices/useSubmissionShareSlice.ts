/**
 * Vault Store Slice 6: Scoped Share Creation, Pre-Share Redaction & Instant Revocation (O-06 + B-06 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback, useEffect } from 'react';
import { browserCsprng, defaultCryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient';
import { b14OfflineShareHtmlBuilder } from '../../adapters/export/b14OfflineShareHtmlBuilder';
import { triggerBrowserDownload } from '../../adapters/export/browserDownload';
import {
  createBrowserJapaneseFontProvider,
  createCourtPdfExportAdapter,
} from '../../adapters/export/courtPdfExportAdapter';
import type { PdfExhibitPageInput } from '../../adapters/export/courtPdfExportAdapter.contract';
import type { ECertifiedMailDocxOutput } from '../../adapters/export/eCertifiedMailDocxAdapter.contract';
import { defaultBrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter';
import { base64Codec } from '../../domain/common/base64';
import type { NameDisplayMode } from '../../domain/common/contracts';
import type { OutputPosition, Result } from '../../domain/contracts';
import { redactionRecipeEngine } from '../../domain/evidence/redactionRecipeEngine';
import type { NonDestructiveRecipe } from '../../domain/evidence/redactionRecipeEngine.contract';
import type {
  ECertifiedMailDocumentPlan,
  ECertifiedMailDraftInput,
} from '../../domain/output/certifiedMailFormatter.contract';
import { scopedSharePolicyEngine } from '../../domain/share/scopedSharePolicyEngine';
import {
  type AllowedShareAttachmentMimeType,
  SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES,
  SHARE_OFFLINE_MAX_ATTACHMENT_BYTES,
  type SharedEvidenceAttachment,
} from '../../domain/share/scopedSharePolicyEngine.contract';
import type { ShareAttachmentSelection } from '../../orchestrators/submissionAndShareOrchestrator.contract';
import type { EvidenceRecord, ScopedShareRecord } from '../contracts';
import type { SyncSliceResult } from './useSyncSlice';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import {
  applyPseudonymsCanonical,
  encodeShareKeyBase32,
  makeAad,
  toCommonEnvelope,
  toD19Rule,
  toStoreResult,
  type VaultCoreBridge,
  zeroizeBytes,
} from './vaultStoreTypes';

export interface SubmissionShareSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
  readonly getDecryptedEvidenceBytes: (
    evidenceId: string,
  ) => Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }>
  >;
}

export interface SubmissionShareSliceResult {
  readonly createScopedSharePackage: (params: {
    title: string;
    permission: 'view-only' | 'download-allowed';
    maxViews: number;
    expiresInDays: number;
    mode: 'firestore-link' | 'offline-html' | 'offline-zip';
    position: OutputPosition;
    pseudonymized: boolean;
    passcode?: string;
    watermarkText?: string;
    attachmentSelection?: ShareAttachmentSelection;
  }) => Promise<Result<ScopedShareRecord>>;
  readonly revokeScopedShare: (shareId: string) => Promise<void>;
  readonly exportECertifiedMailDocx: (params: {
    readonly draft: ECertifiedMailDraftInput;
    readonly displayMode: NameDisplayMode;
    readonly fileNameBase?: string;
  }) => Promise<
    Result<{
      readonly plan: ECertifiedMailDocumentPlan;
      readonly docx: ECertifiedMailDocxOutput;
    }>
  >;
}

export function useSubmissionShareSlice(
  deps: SubmissionShareSliceDeps,
): SubmissionShareSliceResult {
  const { bridge, ui, sync, getDecryptedEvidenceBytes } = deps;
  const { runtime, header, activeCase, firebaseUser, casesRef, globalDataRef, headerRef } = bridge;
  const { mergedPseudonymRules, runTrackedTask } = ui;
  const { commitActiveCase } = sync;
  const firebaseGateway = runtime.b06Firebase;

  useEffect(() => {
    runtime.bindContextPorts({
      submissionShare: {
        isVaultUnlocked: () => bridge.isUnlocked,
        getOperationMode: () => {
          const mode = headerRef.current?.operationMode;
          if (mode === 'byo-cloud') return 'mode-b-byo-cloud';
          if (mode === 'byo-firebase') return 'mode-c1-byo-firebase';
          if (mode === 'owner-firebase') return 'mode-c2-owner-firebase';
          return 'mode-a-local';
        },
        getTenantUid: () => headerRef.current?.tenantUid ?? null,
        getAppBaseUrl: () =>
          typeof window !== 'undefined' ? window.location.origin : 'https://shokoban.local',
        isConfirmationApproved: () => true,
        getCaseDataset: (caseId: string) => {
          const target = casesRef.current.find((c) => c.id === caseId);
          if (!target) return null;
          return {
            caseId: target.id,
            caseTitle: target.title,
            exhibits: [],
            documentsById: {},
            scheduledTransactions: [],
            actualTransactions: [],
            allocations: [],
            annualInterestRateBps: 300,
            actors: [],
            relations: [],
            pseudonymRules: [
              ...globalDataRef.current.pseudonymRules.map(toD19Rule),
              ...target.pseudonymRules.map(toD19Rule),
            ],
            courtName: target.targetCourtName,
            postageHintYen: target.targetCourtPostageHintYen,
          };
        },
      },
    });
  }, [runtime, bridge.isUnlocked, casesRef, globalDataRef, headerRef]);

  const createScopedSharePackage = useCallback(
    async (params: {
      title: string;
      permission: 'view-only' | 'download-allowed';
      maxViews: number;
      expiresInDays: number;
      mode: 'firestore-link' | 'offline-html' | 'offline-zip';
      position: OutputPosition;
      pseudonymized: boolean;
      passcode?: string;
      watermarkText?: string;
      attachmentSelection?: ShareAttachmentSelection;
    }): Promise<Result<ScopedShareRecord>> => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      return runTrackedTask('スコープ限定E2EE共有パッケージを暗号化生成中', async (setPct) => {
        const shareId = `shr_${Date.now().toString(36)}_${base64Codec
          .encodeBase64(browserCsprng.getBytes(12))
          .replace(/[^a-zA-Z0-9]/g, '')}`;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const expiresAtMs = nowMs + Math.max(1, params.expiresInDays) * 86_400_000;
        const expiresAtIso = new Date(expiresAtMs).toISOString();
        const maskIf = (s: string) =>
          params.pseudonymized ? applyPseudonymsCanonical(s, mergedPseudonymRules).outputText : s;

        const trimmedPasscode = params.passcode?.trim() ?? '';
        const maskedTitle = maskIf(params.title || activeCase.title);
        const maskedWatermark =
          params.watermarkText !== undefined ? maskIf(params.watermarkText) : undefined;

        const policyMode = params.mode === 'offline-zip' ? 'offline-html' : params.mode;
        const specRes = scopedSharePolicyEngine.validateShareSpec(
          {
            shareId,
            caseId: activeCase.id,
            title: maskedTitle,
            mode: policyMode,
            permission: params.permission,
            maxViews: params.maxViews,
            expiresAtIso,
            passcodeRequired: trimmedPasscode.length > 0,
            ...(maskedWatermark !== undefined ? { watermarkText: maskedWatermark } : {}),
          },
          nowIso,
        );
        if (!specRes.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: specRes.error.message },
          };
        }

        const allowedShareMimes = new Set<string>([
          'image/png',
          'image/jpeg',
          'image/webp',
          'application/pdf',
          'text/plain',
        ]);
        const activeEvs = activeCase.evidences.filter((e) => !e.softDeleted);
        const selection: ShareAttachmentSelection = params.attachmentSelection ?? { mode: 'none' };
        const targetEvidences: EvidenceRecord[] = [];
        if (selection.mode === 'selected') {
          if (selection.evidenceIds.length === 0) {
            return {
              ok: false,
              error: {
                code: 'INVALID_INPUT',
                message: '個別添付モードでは 1 件以上の証跡を選択してください。',
              },
            };
          }
          const byId = new Map(activeEvs.map((ev) => [ev.id, ev]));
          const seen = new Set<string>();
          for (const evId of selection.evidenceIds) {
            if (seen.has(evId)) {
              return {
                ok: false,
                error: { code: 'DUPLICATE_ID', message: `添付証跡が重複しています: ${evId}` },
              };
            }
            seen.add(evId);
            const found = byId.get(evId);
            if (!found) {
              return {
                ok: false,
                error: {
                  code: 'INVALID_INPUT',
                  message: `選択された証跡が見つかりません: ${evId}`,
                },
              };
            }
            if (!allowedShareMimes.has(found.mimeType)) {
              return {
                ok: false,
                error: {
                  code: 'INVALID_INPUT',
                  message: `共有添付未対応の形式が選択されました: ${found.fileName} (${found.mimeType})`,
                },
              };
            }
            targetEvidences.push(found);
          }
        } else if (selection.mode === 'all-safe') {
          for (const ev of activeEvs) {
            if (allowedShareMimes.has(ev.mimeType)) {
              targetEvidences.push(ev);
            }
          }
        }

        const packedAttachments: SharedEvidenceAttachment[] = [];
        if (targetEvidences.length > 0) {
          const sharePdfAdapter = createCourtPdfExportAdapter({
            unicodeFontProvider: createBrowserJapaneseFontProvider(),
          });
          for (let idx = 0; idx < targetEvidences.length; idx += 1) {
            const ev = targetEvidences[idx];
            if (!ev) continue;
            const decRes = await getDecryptedEvidenceBytes(ev.id);
            if (!decRes.ok) {
              return decRes;
            }
            let packedBytes = decRes.value.bytes;
            let packedMime = decRes.value.mimeType as AllowedShareAttachmentMimeType;
            let packedFileName = ev.fileName.replace(/[/\\]/g, '_');
            let sha256 = ev.hashes.sha256;
            let redactedForShare = false;

            if (ev.recipe.redactions.length > 0) {
              const d08Recipe: NonDestructiveRecipe = {
                layoutMode:
                  ev.recipe.layoutMode === 'a3-keep'
                    ? 'a3-merge'
                    : ev.recipe.layoutMode === 'a4-split'
                      ? 'a4-split'
                      : ev.recipe.layoutMode === 'reference-stitch-with-warning'
                        ? 'combined-reference-with-warning'
                        : 'a4-sequential-recommended',
                stripExifOnExport: ev.recipe.stripExifOnExport,
                redactions: ev.recipe.redactions.map((r, rIdx) => ({
                  id: `sh-red-${rIdx + 1}`,
                  pageNumber: r.page,
                  x: r.x,
                  y: r.y,
                  width: r.width,
                  height: r.height,
                  reason: r.reason,
                })),
                highlights: ev.recipe.highlights.map((h, hIdx) => ({
                  id: `sh-hl-${hIdx + 1}`,
                  pageNumber: h.page,
                  x: h.x,
                  y: h.y,
                  width: h.width,
                  height: h.height,
                  label: h.label,
                })),
              };
              if (decRes.value.mimeType.startsWith('image/')) {
                const burned =
                  await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithRedactions({
                    sourceBytes: decRes.value.bytes,
                    mimeType: decRes.value.mimeType,
                    pageNumber: 1,
                    redactions: d08Recipe.redactions.filter((r) => r.pageNumber === 1),
                    highlights: d08Recipe.highlights.filter((h) => h.pageNumber === 1),
                    dpi: 150,
                  });
                if (!burned.ok) return toStoreResult(burned);
                packedBytes = burned.value.pngBytes;
                packedMime = 'image/png';
                packedFileName = `${packedFileName.replace(/\.[^.]+$/, '')}_redacted.png`;
                redactedForShare = true;
              } else if (decRes.value.mimeType === 'application/pdf') {
                const inspected = await defaultBrowserOcrAndPdfInspectAdapter.inspectPdf(
                  decRes.value.bytes,
                );
                if (!inspected.ok) return toStoreResult(inspected);
                if (inspected.value.isPasswordProtected) {
                  return {
                    ok: false,
                    error: {
                      code: 'PASSWORD_PROTECTED_PDF',
                      message: `パスワード保護PDF（${ev.fileName}）は黒塗り共有できません。`,
                    },
                  };
                }
                const pageCount = Math.max(1, inspected.value.pageCount);
                const planRes = redactionRecipeEngine.planPageProcessingModes(d08Recipe, pageCount);
                if (!planRes.ok) return toStoreResult(planRes);
                const sanitizedPages: PdfExhibitPageInput[] = [];
                for (const pagePlan of planRes.value) {
                  if (pagePlan.mode === 'rasterize-burn-in-no-text-layer') {
                    const burned =
                      await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithRedactions({
                        sourceBytes: decRes.value.bytes,
                        mimeType: 'application/pdf',
                        pageNumber: pagePlan.pageNumber,
                        redactions: d08Recipe.redactions.filter(
                          (r) => r.pageNumber === pagePlan.pageNumber,
                        ),
                        highlights: d08Recipe.highlights.filter(
                          (h) => h.pageNumber === pagePlan.pageNumber,
                        ),
                        dpi: 150,
                      });
                    if (!burned.ok) return toStoreResult(burned);
                    sanitizedPages.push({
                      processingMode: 'rasterize-burn-in-no-text-layer',
                      pageNumber: pagePlan.pageNumber,
                      rasterizedPngBytes: burned.value.pngBytes,
                      paperSize: 'A4',
                    });
                  } else {
                    sanitizedPages.push({
                      processingMode: 'preserve-with-transparent-ocr-layer',
                      pageNumber: pagePlan.pageNumber,
                      originalPageImageOrPdfBytes: decRes.value.bytes,
                      sourceMimeType: 'application/pdf',
                      sourcePdfPageIndex: pagePlan.pageNumber - 1,
                      paperSize: 'A4',
                      transparentOcrText:
                        pagePlan.pageNumber === 1 && ev.ocrText.trim()
                          ? maskIf(ev.ocrText.trim())
                          : undefined,
                    });
                  }
                }
                const sanitizedPdf = await sharePdfAdapter.generateMintsExhibitPdf({
                  exhibitLabel: ev.id,
                  pages: sanitizedPages,
                  paperSize: 'A4',
                });
                if (!sanitizedPdf.ok) return toStoreResult(sanitizedPdf);
                packedBytes = sanitizedPdf.value;
                packedMime = 'application/pdf';
                packedFileName = `${packedFileName.replace(/\.[^.]+$/, '')}_redacted.pdf`;
                redactedForShare = true;
              }
              if (redactedForShare) {
                const hashRes = await defaultCryptoWorkerClient.computeDualHashAsync(packedBytes);
                if (!hashRes.ok) return hashRes;
                sha256 = hashRes.value.sha256;
              }
            }

            packedAttachments.push({
              evidenceId: ev.id,
              title: maskIf(ev.title),
              fileName: packedFileName,
              mimeType: packedMime,
              sha256,
              byteSize: packedBytes.byteLength,
              redactedForShare,
              contentBase64: base64Codec.encodeBase64(packedBytes),
            });
            setPct(10 + Math.round(((idx + 1) / targetEvidences.length) * 35));
          }
        }

        const maxShareBytes =
          params.mode === 'firestore-link'
            ? SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES
            : SHARE_OFFLINE_MAX_ATTACHMENT_BYTES;
        const validatedAttachments = scopedSharePolicyEngine.validateShareAttachments(
          packedAttachments,
          maxShareBytes,
        );
        if (!validatedAttachments.ok) {
          return toStoreResult(validatedAttachments);
        }

        const shareKey = defaultCryptoWorkerClient.generateRandomKey32();
        const shareKeyStr = encodeShareKeyBase32(shareKey);

        let effectiveKey = shareKey;
        if (trimmedPasscode.length > 0) {
          const saltRes = scopedSharePolicyEngine.buildPasscodeBindingSalt(shareId);
          if (!saltRes.ok) {
            zeroizeBytes(shareKey);
            return {
              ok: false,
              error: { code: 'INVALID_INPUT', message: saltRes.error.message },
            };
          }
          const boundRes = scopedSharePolicyEngine.derivePasscodeBoundKey(
            shareKey,
            trimmedPasscode,
            saltRes.value,
          );
          if (!boundRes.ok) {
            zeroizeBytes(shareKey);
            return {
              ok: false,
              error: { code: 'CRYPTO_INVALID_KEY', message: boundRes.error.message },
            };
          }
          effectiveKey = boundRes.value;
        }

        const sharePayload = {
          title: specRes.value.title,
          position: params.position,
          permission: params.permission,
          exportedAtIso: nowIso,
          summary: maskIf(activeCase.summary),
          ...(specRes.value.watermarkText !== undefined
            ? { watermarkText: specRes.value.watermarkText }
            : {}),
          attachments: validatedAttachments.value,
          evidences: activeEvs.map((e) => ({
            id: e.id,
            title: maskIf(e.title),
            category: e.category,
            sha256: e.hashes.sha256,
            recordedAtIso: e.recordedAtIso,
          })),
          timelineEvents: activeCase.timelineEvents
            .filter((e) => !e.softDeleted)
            .map((e) => ({
              id: e.id,
              occurredAt: e.occurredAt,
              precision: e.precision,
              title: maskIf(e.title),
              description: maskIf(e.description),
            })),
          lawRefs: activeCase.lawRefs.map((l) => ({
            id: l.snapshot.lawRefId,
            lawTitle: l.snapshot.lawTitle,
            articleNum: l.snapshot.articleNum,
            attribution: l.snapshot.attribution,
          })),
        };

        const aad = makeAad(header.tenantUid, 'case', activeCase.id, 'scoped-share', shareId, 1);
        const encRes = await defaultCryptoWorkerClient.encryptJsonAsync(
          sharePayload,
          effectiveKey,
          aad,
        );
        zeroizeBytes(shareKey);
        if (effectiveKey !== shareKey) {
          zeroizeBytes(effectiveKey);
        }
        if (!encRes.ok) return encRes;
        setPct(60);

        let shareUrlWithFragment: string | undefined;
        if (params.mode === 'offline-html') {
          const htmlRes = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
            shareTitle: specRes.value.title,
            exportedAtIso: nowIso,
            permission: params.permission,
            passcodeRequired: specRes.value.passcodeRequired,
            envelope: toCommonEnvelope(encRes.value),
          });
          if (!htmlRes.ok) return toStoreResult(htmlRes);
          triggerBrowserDownload(
            htmlRes.value,
            `shokoban_share_${shareId}.html`,
            'text/html;charset=utf-8',
          );
          shareUrlWithFragment = shareKeyStr;
        } else if (params.mode === 'offline-zip') {
          const zipRes = await b14OfflineShareHtmlBuilder.buildOfflineShareZip({
            shareTitle: specRes.value.title,
            exportedAtIso: nowIso,
            permission: params.permission,
            passcodeRequired: specRes.value.passcodeRequired,
            envelope: toCommonEnvelope(encRes.value),
          });
          if (!zipRes.ok) return toStoreResult(zipRes);
          triggerBrowserDownload(
            zipRes.value.zipBytes,
            zipRes.value.archiveFileName,
            'application/zip',
          );
          shareUrlWithFragment = shareKeyStr;
        } else {
          if (header.operationMode === 'local' || header.operationMode === 'byo-cloud') {
            return {
              ok: false,
              error: {
                code: 'INVALID_INPUT',
                message:
                  'Mode A（完全ローカル）および Mode B（BYOクラウド）ではオンライン共有リンクを発行できません。完全無料の「オフライン暗号化HTML/ZIP出力」をご利用ください。',
              },
            };
          }
          if (!firebaseUser) {
            return {
              ok: false,
              error: {
                code: 'INVALID_INPUT',
                message:
                  'オンライン共有リンクの発行にはFirebaseモードでのログインが必要です。オフライン暗号化HTML/ZIP出力をご利用ください。',
              },
            };
          }
          const createdRes = await firebaseGateway.createScopedShare(
            shareId,
            firebaseUser.uid,
            specRes.value,
            toCommonEnvelope(encRes.value),
          );
          if (!createdRes.ok) return toStoreResult(createdRes);
          shareUrlWithFragment = `${window.location.origin}/?share=${encodeURIComponent(shareId)}#key=${encodeURIComponent(shareKeyStr)}`;
        }

        const record: ScopedShareRecord = {
          shareId,
          caseId: activeCase.id,
          title: params.title || activeCase.title,
          permission: params.permission,
          maxViews: params.maxViews,
          viewCount: 0,
          expiresAtIso: new Date(expiresAtMs).toISOString(),
          revoked: false,
          shareUrlWithFragment,
          createdAtIso: new Date(nowMs).toISOString(),
        };
        const storableRecord: ScopedShareRecord = { ...record, shareUrlWithFragment: undefined };
        await commitActiveCase((c) => ({ ...c, shares: [...c.shares, storableRecord] }));
        setPct(100);
        return { ok: true, value: record };
      });
    },
    [
      header,
      activeCase,
      firebaseUser,
      firebaseGateway,
      mergedPseudonymRules,
      commitActiveCase,
      runTrackedTask,
      getDecryptedEvidenceBytes,
    ],
  );

  const revokeScopedShare = useCallback(
    async (shareId: string) =>
      runTrackedTask('共有パッケージを即時失効中', async (setPct) => {
        setPct(30);
        if (firebaseUser) {
          await firebaseGateway.revokeScopedShare(shareId);
        }
        setPct(75);
        await commitActiveCase((c) => ({
          ...c,
          shares: c.shares.map((s) => (s.shareId === shareId ? { ...s, revoked: true } : s)),
        }));
        setPct(100);
      }),
    [firebaseUser, firebaseGateway, commitActiveCase, runTrackedTask],
  );

  const exportECertifiedMailDocx = useCallback(
    async (params: {
      readonly draft: ECertifiedMailDraftInput;
      readonly displayMode: NameDisplayMode;
      readonly fileNameBase?: string;
    }): Promise<
      Result<{
        readonly plan: ECertifiedMailDocumentPlan;
        readonly docx: ECertifiedMailDocxOutput;
      }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const res = await runtime.o06SubmissionShare.exportECertifiedMailDocx({
        caseId: activeCase.id,
        draft: params.draft,
        displayMode: params.displayMode,
        ...(params.fileNameBase ? { fileNameBase: params.fileNameBase } : {}),
      });
      if (!res.ok) {
        return toStoreResult(res);
      }
      triggerBrowserDownload(
        res.value.docx.docxBytes,
        res.value.docx.fileName,
        res.value.docx.mimeType,
      );
      return { ok: true, value: res.value };
    },
    [activeCase, runtime],
  );

  return {
    createScopedSharePackage,
    revokeScopedShare,
    exportECertifiedMailDocx,
  };
}
