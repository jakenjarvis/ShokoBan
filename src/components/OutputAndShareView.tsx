import {
  AlertTriangle,
  Ban,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  Lock,
  Mail,
  MonitorPlay,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { CopyKind, PaperSizeSpec } from '../domain/common/contracts';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  PseudonymRule as LegacyPseudonymRule,
  OutputPosition,
  PresentationRecipe,
} from '../domain/contracts';
import { redactionRecipeEngine } from '../domain/evidence/redactionRecipeEngine';
import type { NonDestructiveRecipe } from '../domain/evidence/redactionRecipeEngine.contract';
import { contractPaymentLedgerEngine } from '../domain/finance/contractPaymentLedgerEngine';
import type {
  ActualTransaction,
  ScheduledTransaction,
} from '../domain/finance/contractPaymentLedgerEngine.contract';
import { statutoryClaimCalculator } from '../domain/finance/statutoryClaimCalculator';
import { disputeProcedureGuideEngine } from '../domain/legal/disputeProcedureGuideEngine';
import type { JapaneseCourtKind } from '../domain/legal/disputeProcedureGuideEngine.contract';
import { certifiedMailFormatter } from '../domain/output/certifiedMailFormatter';
import {
  E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT,
  E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT,
  E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL,
  type ECertifiedMailOrientation,
  type ECertifiedMailStampMarginEdge,
} from '../domain/output/certifiedMailFormatter.contract';
import { exhibitNumberingAndBriefEngine } from '../domain/output/exhibitNumberingAndBriefEngine';
import { mintsSubmissionPlanner } from '../domain/output/mintsSubmissionPlanner';
import { pseudonymMappingEngine } from '../domain/privacy/pseudonymMappingEngine';
import type { PseudonymRule as D19PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import {
  SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES,
  SHARE_OFFLINE_MAX_ATTACHMENT_BYTES,
} from '../domain/share/scopedSharePolicyEngine.contract';
import { immutableAuditTrailEngine } from '../domain/timeline/immutableAuditTrailEngine';
import type { ImmutableAuditEntry } from '../domain/timeline/immutableAuditTrailEngine.contract';
import type { ShareAttachmentSelection } from '../orchestrators/submissionAndShareOrchestrator.contract';
import type { ECertifiedMailDraftRecord, ScopedShareRecord } from '../store/contracts';
import {
  browserTextSheetRasterizerPort,
  createBrowserJapaneseFontProvider,
  createCourtPdfExportAdapter,
  defaultBrowserOcrAndPdfInspectAdapter,
  mintsZipExportAdapter,
  type PdfExhibitPageInput,
  type StitchableImageMimeType,
  type StitchImageItemInput,
  triggerBrowserDownload,
} from '../store/runtime/uiAdapterBridge';
import { useVault } from '../store/vaultStore';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import {
  EMAIL_ORIENTATION_OPTIONS,
  EMAIL_STAMP_EDGE_OPTIONS,
  MINTS_PASTE_LIMIT_OPTIONS,
  parseOneOf,
  SHARE_ATTACH_MODE_OPTIONS,
  SHARE_MODE_OPTIONS,
  SHARE_PERM_OPTIONS,
} from './ui/enumSelectParsers';
import { MaskedSecretInput } from './ui/MaskedSecretInput';
import { safeCopyToClipboard } from './ui/safeClipboard';
import {
  CONSULTATION_SUMMARY_LIMIT_CATALOG,
  COURT_PAGE_ORIENTATION_CATALOG,
  SHARE_ACCESS_MODE_CATALOG,
  SHARE_ATTACHMENT_MODE_CATALOG,
  SHARE_PACKAGE_FORMAT_CATALOG,
  STAMP_EDGE_POSITION_CATALOG,
} from './ui/selectCatalogs';

const STITCHABLE_IMAGE_MIMES: readonly StitchableImageMimeType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];

const SHARE_SAFE_ATTACHMENT_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

function isStitchableImageMime(mimeType: string): mimeType is StitchableImageMimeType {
  return (STITCHABLE_IMAGE_MIMES as readonly string[]).includes(mimeType);
}

function mapPresentationToD08Recipe(
  evidenceId: string,
  recipe: PresentationRecipe,
): NonDestructiveRecipe {
  const layoutModeMap: Record<
    PresentationRecipe['layoutMode'],
    NonDestructiveRecipe['layoutMode']
  > = {
    'raw-a4-sequential': 'a4-sequential-recommended',
    'a3-keep': 'a3-merge',
    'a4-split': 'a4-split',
    'reference-stitch-with-warning': 'combined-reference-with-warning',
  };
  return {
    layoutMode: layoutModeMap[recipe.layoutMode],
    stripExifOnExport: recipe.stripExifOnExport,
    redactions: recipe.redactions.map((r, idx) => ({
      id: `redaction-${evidenceId}-${idx + 1}`,
      pageNumber: r.page,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      reason: r.reason,
      basisLawIds: r.basisLawIds,
    })),
    highlights: recipe.highlights.map((h, idx) => ({
      id: `highlight-${evidenceId}-${idx + 1}`,
      pageNumber: h.page,
      x: h.x,
      y: h.y,
      width: h.width,
      height: h.height,
      label: h.label,
    })),
    arrows: (recipe.arrows ?? []).map((a, idx) => ({
      id: a.id || `arrow-${evidenceId}-${idx + 1}`,
      pageNumber: a.page,
      x1: a.x1,
      y1: a.y1,
      x2: a.x2,
      y2: a.y2,
      colorHex: a.colorHex,
      label: a.label,
    })),
    annotations: (recipe.annotations ?? []).map((n, idx) => ({
      id: n.id || `annotation-${evidenceId}-${idx + 1}`,
      pageNumber: n.page,
      x: n.x,
      y: n.y,
      text: n.text,
      colorHex: n.colorHex,
    })),
  };
}

const DEFAULT_OUTPUT_DPI = 150;

interface BuildPdfPagesResult {
  readonly ok: true;
  readonly pages: readonly PdfExhibitPageInput[];
  readonly warnings: readonly string[];
}

interface BuildPdfPagesError {
  readonly ok: false;
  readonly errorMessage: string;
}

async function buildTwoLayerPdfPagesFromSource(params: {
  readonly sourceBytes: Uint8Array;
  readonly displayLabel: string;
  readonly recipe: NonDestructiveRecipe;
  readonly paperSize: PaperSizeSpec;
  readonly maskedOcr: string;
  readonly abortOnPageRasterError: boolean;
}): Promise<BuildPdfPagesResult | BuildPdfPagesError> {
  const { sourceBytes, displayLabel, recipe, paperSize, maskedOcr, abortOnPageRasterError } =
    params;

  const inspectRes = await defaultBrowserOcrAndPdfInspectAdapter.inspectPdf(sourceBytes);
  if (!inspectRes.ok) {
    return { ok: false, errorMessage: `${displayLabel}: ${inspectRes.error.message}` };
  }
  if (inspectRes.value.isPasswordProtected) {
    return {
      ok: false,
      errorMessage: `${displayLabel}: パスワード保護PDFのため処理できません（解除後に再登録してください）`,
    };
  }

  const pageCount = Math.max(1, inspectRes.value.pageCount);
  const planRes = redactionRecipeEngine.planPageProcessingModes(recipe, pageCount);
  const modeByPage = new Map(planRes.ok ? planRes.value.map((p) => [p.pageNumber, p.mode]) : []);

  const pages: PdfExhibitPageInput[] = [];
  const warnings: string[] = [];
  let pageSeq = 1;

  for (let srcPageNum = 1; srcPageNum <= pageCount; srcPageNum += 1) {
    if (modeByPage.get(srcPageNum) === 'rasterize-burn-in-no-text-layer') {
      const burnedRes = await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithLayout({
        sourceBytes,
        mimeType: 'application/pdf',
        pageNumber: srcPageNum,
        layoutMode: recipe.layoutMode,
        paperSize,
        redactions: recipe.redactions.filter((r) => r.pageNumber === srcPageNum),
        highlights: recipe.highlights.filter((h) => h.pageNumber === srcPageNum),
        arrows: (recipe.arrows ?? []).filter((a) => a.pageNumber === srcPageNum),
        annotations: (recipe.annotations ?? []).filter((n) => n.pageNumber === srcPageNum),
        exhibitStampLabel: displayLabel,
        dpi: DEFAULT_OUTPUT_DPI,
      });
      if (!burnedRes.ok) {
        const msg = `${displayLabel} p.${srcPageNum}: ${burnedRes.error.message}`;
        if (abortOnPageRasterError) {
          return { ok: false, errorMessage: msg };
        }
        warnings.push(msg);
        continue;
      }
      for (const pageImg of burnedRes.value) {
        pages.push({
          pageNumber: pageSeq,
          processingMode: 'rasterize-burn-in-no-text-layer',
          rasterizedPngBytes: pageImg.pngBytes,
          paperSize,
        });
        pageSeq += 1;
      }
      continue;
    }

    pages.push({
      pageNumber: pageSeq,
      processingMode: 'preserve-with-transparent-ocr-layer',
      originalPageImageOrPdfBytes: sourceBytes,
      sourceMimeType: 'application/pdf',
      sourcePdfPageIndex: srcPageNum - 1,
      paperSize,
      transparentOcrText: srcPageNum === 1 && maskedOcr ? maskedOcr : undefined,
    });
    pageSeq += 1;
  }

  return { ok: true, pages, warnings };
}

export type OutputSubTabId = 'certified' | 'e-certified' | 'package' | 'share' | 'hearing';

const COURT_KIND_FILTER_OPTIONS: readonly {
  readonly id: JapaneseCourtKind | 'all';
  readonly label: string;
}[] = [
  { id: 'all', label: '全種別' },
  { id: 'summary', label: '簡易' },
  { id: 'district-main', label: '地裁本庁' },
  { id: 'district-branch', label: '地裁支部' },
  { id: 'high', label: '高裁' },
];

const COURT_KIND_LABELS: Readonly<Record<JapaneseCourtKind, string>> = {
  summary: '簡易裁判所',
  'district-main': '地方裁判所（本庁）',
  'district-branch': '地方裁判所（支部）',
  high: '高等裁判所',
};

export interface OutputAndShareViewProps {
  readonly focusedSubTab?: OutputSubTabId | null;
  readonly focusSeq?: number;
  readonly onOpenGuestShare?: () => void;
}

export const OutputAndShareView: React.FC<OutputAndShareViewProps> = ({
  focusedSubTab,
  focusSeq,
  onOpenGuestShare,
}) => {
  const {
    header,
    firebaseUser,
    activeCase,
    globalData,
    livePseudonymMode,
    setLivePseudonymMode,
    evaluateProtectedActionReauth,
    verifyVaultMasterPassphrase: verifyMasterPassphrase,
    lockVaultNow,
    mergedPseudonymRules,
    maskText,
    runTrackedTask,
    getDecryptedEvidenceBytes,
    requestConfirmation,
    updateCaseMeta,
    createScopedSharePackage,
    revokeScopedShare,
    exportECertifiedMailDocx,
    getCurrentIso,
  } = useVault();

  const flowPolicy = useMemo(() => createWorkspaceFlowAndWindowPolicy(), []);
  const screenSpec = useMemo(() => {
    const res = flowPolicy.getScreenWorkflowSpec('output');
    return res.ok ? res.value : null;
  }, [flowPolicy]);
  const [outputSubTab, setOutputSubTab] = useState<OutputSubTabId>(focusedSubTab ?? 'package');

  useEffect(() => {
    if (focusedSubTab && (focusSeq ?? 0) >= 0) {
      setOutputSubTab(focusedSubTab);
    }
  }, [focusedSubTab, focusSeq]);

  const [position, setPosition] = useState<OutputPosition>(globalData.defaultOutputPosition);
  const [copyKind, setCopyKind] = useState<CopyKind>('original-sei');
  const [pseudonymized, setPseudonymized] = useState(false);
  const [courtQuery, setCourtQuery] = useState('');
  const [courtKindFilter, setCourtKindFilter] = useState<JapaneseCourtKind | 'all'>('all');
  const [courtPrefectureFilter, setCourtPrefectureFilter] = useState<string>('');
  const [courtEntryMode, setCourtEntryMode] = useState<'preset' | 'manual'>(
    activeCase?.targetCourtSource === 'manual' ? 'manual' : 'preset',
  );
  const [manualCourtName, setManualCourtName] = useState(activeCase?.targetCourtName ?? '');
  const [manualCourtPrefecture, setManualCourtPrefecture] = useState(
    activeCase?.targetCourtPrefecture ?? '',
  );
  const [manualPostageYen, setManualPostageYen] = useState(
    activeCase?.targetCourtPostageHintYen ?? 6000,
  );
  const [courtJurisdictionMemo, setCourtJurisdictionMemo] = useState(
    activeCase?.targetCourtJurisdictionMemo ?? '',
  );
  const [courtValidationErr, setCourtValidationErr] = useState<string | null>(null);
  const [courtSavedNotice, setCourtSavedNotice] = useState<string | null>(null);
  const [mailDraft, setMailDraft] = useState(activeCase?.certifiedMailDraft ?? '');
  const [formattedMail, setFormattedMail] = useState<string | null>(null);

  // Independent e内容証明 (electronic certified mail) state
  const defaultECertSettings = useMemo(
    () => certifiedMailFormatter.getDefaultECertifiedMailSettings('a4-portrait-horizontal'),
    [],
  );
  const [eMailOrientation, setEMailOrientation] = useState<ECertifiedMailOrientation>(
    activeCase?.eCertifiedMailDraft?.orientation ?? defaultECertSettings.orientation,
  );
  const [eMailFontSizePt, setEMailFontSizePt] = useState<number>(
    activeCase?.eCertifiedMailDraft?.fontSizePt ?? defaultECertSettings.fontSizePt,
  );
  const [eMailMarginsMm, setEMailMarginsMm] = useState(
    activeCase?.eCertifiedMailDraft?.marginsMm ?? defaultECertSettings.marginsMm,
  );
  const [eMailStampEdge, setEMailStampEdge] = useState<ECertifiedMailStampMarginEdge>(
    activeCase?.eCertifiedMailDraft?.stampMarginEdge ?? defaultECertSettings.stampMarginEdge,
  );
  const [eMailTitle, setEMailTitle] = useState(activeCase?.eCertifiedMailDraft?.title ?? '通知書');
  const [eMailDateText, setEMailDateText] = useState(
    activeCase?.eCertifiedMailDraft?.documentDateText ?? '',
  );
  const [eMailSenderName, setEMailSenderName] = useState(
    activeCase?.eCertifiedMailDraft?.senderName ?? '',
  );
  const [eMailSenderAddr, setEMailSenderAddr] = useState(
    activeCase?.eCertifiedMailDraft?.senderAddress ?? '',
  );
  const [eMailRecipientName, setEMailRecipientName] = useState(
    activeCase?.eCertifiedMailDraft?.recipientName ?? '',
  );
  const [eMailRecipientAddr, setEMailRecipientAddr] = useState(
    activeCase?.eCertifiedMailDraft?.recipientAddress ?? '',
  );
  const [eMailBody, setEMailBody] = useState(activeCase?.eCertifiedMailDraft?.bodyText ?? '');
  const [eMailStatusNotice, setEMailStatusNotice] = useState<string | null>(null);
  const [eMailErr, setEMailErr] = useState<string | null>(null);
  const [busyEMailExport, setBusyEMailExport] = useState(false);

  const [exportErr, setExportErr] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState(false);
  const [hearingCheatSheetDraft, setHearingCheatSheetDraft] = useState(
    activeCase?.hearingCheatSheet ?? '',
  );
  const [enforcementMemoDraft, setEnforcementMemoDraft] = useState(
    activeCase?.enforcementMemo ?? '',
  );

  const caseId = activeCase?.id;
  const caseCourtName = activeCase?.targetCourtName;
  const caseCourtPrefecture = activeCase?.targetCourtPrefecture;
  const caseCourtPostageHintYen = activeCase?.targetCourtPostageHintYen;
  const caseCourtJurisdictionMemo = activeCase?.targetCourtJurisdictionMemo;
  const caseCourtSource = activeCase?.targetCourtSource;
  const casePaperMailDraft = activeCase?.certifiedMailDraft;
  const caseEMailDraft = activeCase?.eCertifiedMailDraft;
  const caseHearingCheatSheet = activeCase?.hearingCheatSheet;
  const caseEnforcementMemo = activeCase?.enforcementMemo;

  useEffect(() => {
    if (!caseId) return;
    setCourtEntryMode(caseCourtSource === 'manual' ? 'manual' : 'preset');
    setManualCourtName(caseCourtName ?? '');
    setManualCourtPrefecture(caseCourtPrefecture ?? '');
    setManualPostageYen(caseCourtPostageHintYen ?? 6000);
    setCourtJurisdictionMemo(caseCourtJurisdictionMemo ?? '');
    setCourtValidationErr(null);
    setCourtSavedNotice(null);
  }, [
    caseId,
    caseCourtName,
    caseCourtPrefecture,
    caseCourtPostageHintYen,
    caseCourtJurisdictionMemo,
    caseCourtSource,
  ]);

  useEffect(() => {
    if (!caseId) return;
    setMailDraft(casePaperMailDraft ?? '');
  }, [caseId, casePaperMailDraft]);

  useEffect(() => {
    if (!caseId) return;
    setHearingCheatSheetDraft(caseHearingCheatSheet ?? '');
  }, [caseId, caseHearingCheatSheet]);

  useEffect(() => {
    if (!caseId) return;
    setEnforcementMemoDraft(caseEnforcementMemo ?? '');
  }, [caseId, caseEnforcementMemo]);

  useEffect(() => {
    if (!caseId || !caseEMailDraft) return;
    setEMailOrientation(caseEMailDraft.orientation);
    setEMailFontSizePt(caseEMailDraft.fontSizePt);
    setEMailMarginsMm(caseEMailDraft.marginsMm);
    setEMailStampEdge(caseEMailDraft.stampMarginEdge);
    setEMailTitle(caseEMailDraft.title);
    setEMailDateText(caseEMailDraft.documentDateText);
    setEMailSenderName(caseEMailDraft.senderName);
    setEMailSenderAddr(caseEMailDraft.senderAddress);
    setEMailRecipientName(caseEMailDraft.recipientName);
    setEMailRecipientAddr(caseEMailDraft.recipientAddress);
    setEMailBody(caseEMailDraft.bodyText);
  }, [caseId, caseEMailDraft]);

  // mints 400 / 10,000 char paste checker
  const [mintsPasteLimit, setMintsPasteLimit] = useState<'short-400' | 'long-10000'>('short-400');
  const [mintsPasteText, setMintsPasteText] = useState('');
  const [copiedMintsPaste, setCopiedMintsPaste] = useState(false);

  // Scoped Share form
  const [shareTitle, setShareTitle] = useState('');
  const [shareMode, setShareMode] = useState<'offline-html' | 'offline-zip' | 'firestore-link'>(
    'offline-html',
  );
  const [sharePerm, setSharePerm] = useState<'view-only' | 'download-allowed'>('view-only');
  const [shareMaxViews, setShareMaxViews] = useState(5);
  const [sharePasscode, setSharePasscode] = useState('');
  const [shareWatermark, setShareWatermark] = useState('');
  const [shareAttachMode, setShareAttachMode] = useState<'none' | 'all-safe' | 'selected'>(
    'all-safe',
  );
  const [shareSelectedEvidenceIds, setShareSelectedEvidenceIds] = useState<readonly string[]>([]);
  const shareExpireDays = 7;
  const [latestShare, setLatestShare] = useState<ScopedShareRecord | null>(null);
  const [shareErr, setShareErr] = useState<string | null>(null);

  // Face-to-Face Presentation Mode
  const [presentMode, setPresentMode] = useState(false);
  const [presentRevealPromptOpen, setPresentRevealPromptOpen] = useState(false);
  const [presentPassphrase, setPresentPassphrase] = useState('');
  const [presentPassBusy, setPresentPassBusy] = useState(false);
  const [presentPassError, setPresentPassError] = useState<string | null>(null);

  useEffect(() => {
    if (!presentMode) return;
    const handlePresentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setPresentRevealPromptOpen(false);
        setPresentMode(false);
      }
    };
    window.addEventListener('keydown', handlePresentKeyDown);
    return () => {
      window.removeEventListener('keydown', handlePresentKeyDown);
    };
  }, [presentMode]);

  const handlePresentationTogglePseudonym = () => {
    setPresentPassError(null);
    if (!livePseudonymMode) {
      // Switching to pseudonym mode is immediate (emergency privacy protection)
      setPresentRevealPromptOpen(false);
      setLivePseudonymMode(true);
      return;
    }
    // Switching from pseudonym -> real-names requires reauth policy check
    const requiresPassphrase = evaluateProtectedActionReauth('reveal-real-names');
    if (!requiresPassphrase) {
      setPresentRevealPromptOpen(false);
      setLivePseudonymMode(false);
      return;
    }
    setPresentPassphrase('');
    setPresentRevealPromptOpen(true);
  };

  const handleConfirmPresentationRevealRealNames = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presentPassphrase) {
      setPresentPassError('マスターパスフレーズを入力してください。');
      return;
    }
    setPresentPassBusy(true);
    setPresentPassError(null);
    try {
      const res = await verifyMasterPassphrase(presentPassphrase);
      setPresentPassphrase('');
      if (!res.ok) {
        setPresentPassError(res.error.message);
        return;
      }
      setPresentRevealPromptOpen(false);
      setLivePseudonymMode(false);
    } finally {
      setPresentPassBusy(false);
    }
  };

  const activeEvidences = useMemo(
    () => (activeCase?.evidences ?? []).filter((e) => !e.softDeleted),
    [activeCase],
  );

  const unredactedImageCount = useMemo(
    () =>
      activeEvidences.filter(
        (e) =>
          (e.mimeType.startsWith('image/') || e.mimeType === 'application/pdf') &&
          e.recipe.redactions.length === 0,
      ).length,
    [activeEvidences],
  );

  const assignedExhibits = useMemo(() => {
    const buildProcessingLabel = (ev: (typeof activeEvidences)[number]): string => {
      const redCount = ev.recipe.redactions.length;
      const hlCount = ev.recipe.highlights.length;
      const arrowCount = ev.recipe.arrows?.length ?? 0;
      const noteCount = ev.recipe.annotations?.length ?? 0;
      if (redCount === 0 && hlCount === 0 && arrowCount === 0 && noteCount === 0) {
        return '原本そのまま保全';
      }
      const parts: string[] = [];
      if (redCount > 0) parts.push(`黒塗り${redCount}箇所`);
      if (hlCount > 0) parts.push(`赤枠${hlCount}箇所`);
      if (arrowCount > 0) parts.push(`矢印${arrowCount}本`);
      if (noteCount > 0) parts.push(`注釈${noteCount}件`);
      return `${parts.join('・')}（ラスタライズ焼込）`;
    };
    const res = exhibitNumberingAndBriefEngine.assignExhibits(
      position,
      pseudonymized ? 'pseudonym' : 'real-name',
      activeEvidences.map((e) => {
        const legalBasisIds = Array.from(
          new Set(e.recipe.redactions.flatMap((r) => r.basisLawIds ?? [])),
        );
        return {
          evidenceId: e.id,
          title: e.title,
          groupKey: e.groupKey,
          branchIndex: e.branchIndex,
          sha256: e.hashes.sha256,
          lastVerifiedAtIso: e.lastVerifiedAtIso ?? null,
          processingSummary: buildProcessingLabel(e),
          basisLawIds: legalBasisIds,
          hasUnredactedImage:
            (e.mimeType.startsWith('image/') || e.mimeType === 'application/pdf') &&
            e.recipe.redactions.length === 0,
        };
      }),
    );
    if (!res.ok) return [];
    const byId = new Map(activeEvidences.map((ev) => [ev.id, ev]));
    return res.value.flatMap((item) => {
      const ev = byId.get(item.evidenceId);
      if (!ev) return [];
      return [
        {
          ...item,
          ev,
          title: ev.title,
          sha256: ev.hashes.sha256,
          sizeBytes: ev.sizeBytes,
          processingSummary: buildProcessingLabel(ev),
        },
      ];
    });
  }, [activeEvidences, position, pseudonymized]);

  const courtStats = useMemo(() => disputeProcedureGuideEngine.getCourtCatalogStats(), []);
  const courtPrefectures = useMemo(() => disputeProcedureGuideEngine.listPrefectures(), []);
  const courtMatches = useMemo(
    () =>
      disputeProcedureGuideEngine.searchCourts({
        query: courtQuery,
        kind: courtKindFilter,
        ...(courtPrefectureFilter ? { prefecture: courtPrefectureFilter } : {}),
      }),
    [courtQuery, courtKindFilter, courtPrefectureFilter],
  );
  const selectedCourt = useMemo(
    () =>
      courtMatches.find((c) => c.name === activeCase?.targetCourtName) ??
      disputeProcedureGuideEngine
        .searchCourts({ query: activeCase?.targetCourtName ?? '' })
        .find((c) => c.name === activeCase?.targetCourtName) ??
      null,
    [courtMatches, activeCase?.targetCourtName],
  );

  const eCertifiedMailDraftInput = useMemo(
    () => ({
      orientation: eMailOrientation,
      fontSizePt: eMailFontSizePt,
      marginsMm: eMailMarginsMm,
      stampMarginEdge: eMailStampEdge,
      title: eMailTitle,
      documentDateText: eMailDateText,
      sender: { name: eMailSenderName, address: eMailSenderAddr },
      recipient: { name: eMailRecipientName, address: eMailRecipientAddr },
      bodyText: eMailBody,
    }),
    [
      eMailOrientation,
      eMailFontSizePt,
      eMailMarginsMm,
      eMailStampEdge,
      eMailTitle,
      eMailDateText,
      eMailSenderName,
      eMailSenderAddr,
      eMailRecipientName,
      eMailRecipientAddr,
      eMailBody,
    ],
  );

  const eCertifiedPlanResult = useMemo(
    () => certifiedMailFormatter.evaluateECertifiedMail(eCertifiedMailDraftInput),
    [eCertifiedMailDraftInput],
  );

  const browserCourtPdfAdapter = useMemo(
    () =>
      createCourtPdfExportAdapter({
        textSheetRasterizer: browserTextSheetRasterizerPort,
        unicodeFontProvider: createBrowserJapaneseFontProvider(),
      }),
    [],
  );

  const shareSafeEvidences = useMemo(
    () => activeEvidences.filter((ev) => SHARE_SAFE_ATTACHMENT_MIMES.has(ev.mimeType)),
    [activeEvidences],
  );

  const shareMaxBudgetBytes =
    shareMode === 'firestore-link'
      ? SHARE_FIRESTORE_MAX_ATTACHMENT_BYTES
      : SHARE_OFFLINE_MAX_ATTACHMENT_BYTES;

  const estimatedShareAttachmentBytes = useMemo(() => {
    if (shareAttachMode === 'none') return 0;
    const targets =
      shareAttachMode === 'all-safe'
        ? shareSafeEvidences
        : shareSafeEvidences.filter((ev) => shareSelectedEvidenceIds.includes(ev.id));
    return targets.reduce((sum, ev) => sum + ev.sizeBytes, 0);
  }, [shareAttachMode, shareSafeEvidences, shareSelectedEvidenceIds]);

  const dynamicStampFeeYen = useMemo(() => {
    if (!activeCase) return 1000;
    const activeTxs = activeCase.transactions.filter((t) => !t.softDeleted);
    const activeAgrs = activeCase.agreements.filter((a) => !a.softDeleted);
    const scheduledTxs = activeTxs.filter((t) => t.kind === 'scheduled');
    const actualTxs = activeTxs.filter(
      (t) => t.kind === 'actual-payment' || t.kind === 'partial' || t.kind === 'one-time',
    );
    const d12Schedules: ScheduledTransaction[] = scheduledTxs.map((tx, idx) => ({
      txId: tx.id,
      agreementId: tx.agreementId ?? 'AGR-001',
      installmentIndex: idx + 1,
      dueDateYmd: tx.dueDateYmd ?? tx.recordedAtIso.slice(0, 10),
      expectedAmountYen: tx.amountYen,
    }));
    const d12Actuals: ActualTransaction[] = actualTxs.map((tx) => ({
      txId: tx.id,
      actualDateYmd: tx.actualDateYmd ?? tx.dueDateYmd ?? tx.recordedAtIso.slice(0, 10),
      amountYen: tx.amountYen,
      kind: tx.kind === 'partial' ? 'partial-payment' : 'actual-payment',
    }));
    const reconciledRes =
      d12Schedules.length > 0
        ? contractPaymentLedgerEngine.reconcileMn(d12Schedules, d12Actuals, activeCase.allocations)
        : null;
    const reconciled = reconciledRes?.ok ? reconciledRes.value.rows : [];
    const todayYmd = getCurrentIso().slice(0, 10);
    const annualRateBps = activeAgrs[0]?.annualInterestRateBps ?? 300;
    let unpaidPrincipal = 0;
    let delayDamages = 0;
    for (const row of reconciled) {
      unpaidPrincipal += row.unpaidAmountYen;
      if (row.unpaidAmountYen > 0 && row.dueDateYmd < todayYmd) {
        const calc = statutoryClaimCalculator.calculateDelayDamages({
          principalYen: row.unpaidAmountYen,
          annualRateBps,
          dueDateYmd: row.dueDateYmd,
          asOfDateYmd: todayYmd,
          leapYearMode: 'actual-year-days',
        });
        if (calc.ok) {
          delayDamages += calc.value.delayDamagesYen;
        }
      }
    }
    const claimTotalYen = Math.max(1, unpaidPrincipal + delayDamages);
    const stampEval = statutoryClaimCalculator.calculateCourtStampFee(claimTotalYen);
    return stampEval.ok ? stampEval.value.stampFeeYen : 1000;
  }, [activeCase, getCurrentIso]);

  const mintsPasteEval = useMemo(() => {
    const res = mintsSubmissionPlanner.validatePasteText(mintsPasteText, mintsPasteLimit);
    return res.ok ? res.value : null;
  }, [mintsPasteText, mintsPasteLimit]);

  if (!activeCase) return null;

  const d19Rules: readonly D19PseudonymRule[] = mergedPseudonymRules.map(
    (r: LegacyPseudonymRule) => ({
      id: r.id,
      sourceText: r.realValue,
      replacementText: r.aliasValue,
      category: r.category === 'bank' ? 'bank-account' : 'other',
      scope: r.scope,
    }),
  );

  const applyOutMask = (raw: string) => {
    if (!pseudonymized) return raw;
    const masked = pseudonymMappingEngine.applyPseudonyms(raw, d19Rules);
    return masked.ok ? masked.value.outputText : raw;
  };

  const handleGeneratePdf = async () => {
    setBusyExport(true);
    setExportErr(null);
    try {
      await runTrackedTask(
        `提出用PDF生成（${copyKind === 'original-sei' ? '正本' : '副本'}・二層処理）`,
        async (setPct) => {
          setPct(15);
          const activeEvents = [...activeCase.timelineEvents]
            .filter((ev) => !ev.softDeleted)
            .sort((a, b) => a.timelineOrder.localeCompare(b.timelineOrder));
          const totalEventRevisions = activeEvents.reduce(
            (sum, ev) => sum + ev.auditHistory.length,
            0,
          );
          const auditSheetLines: string[] = [
            `事案名: ${applyOutMask(activeCase.title)}`,
            `対象出来事数: ${activeEvents.length}件 / 改訂履歴エントリ総数: ${totalEventRevisions}件`,
            '※ 本書面は出来事（EVT-）の初回記録日時および全訂正前後の差分監査履歴を改変せず添付したものです。',
            '------------------------------------------------------------------',
          ];
          for (const ev of activeEvents) {
            auditSheetLines.push(
              `[${ev.id}] 発生:${ev.occurredAt ?? '日時不明'} / 初回記録:${ev.recordedAtIso} | ${applyOutMask(ev.title)}`,
            );
            if (ev.auditHistory.length === 0) {
              auditSheetLines.push('  └ 改訂なし（初回記録のまま保全）');
              continue;
            }
            const initRes = immutableAuditTrailEngine.createInitialEntry({
              createdAtIso: ev.recordedAtIso,
              initialFields: {
                title:
                  ev.auditHistory[0]?.field === 'title' ? ev.auditHistory[0].beforeValue : ev.title,
                description:
                  ev.auditHistory[0]?.field === 'description'
                    ? ev.auditHistory[0].beforeValue
                    : ev.description,
              },
              reason: '初回記録',
            });
            let trail: readonly ImmutableAuditEntry[] = initRes.ok ? [initRes.value] : [];
            let currentTitle =
              ev.auditHistory[0]?.field === 'title' ? ev.auditHistory[0].beforeValue : ev.title;
            let currentDesc =
              ev.auditHistory[0]?.field === 'description'
                ? ev.auditHistory[0].beforeValue
                : ev.description;
            ev.auditHistory.forEach((h, hIdx) => {
              const nextTitle = h.field === 'title' ? h.afterValue : currentTitle;
              const nextDesc = h.field === 'description' ? h.afterValue : currentDesc;
              if (trail.length > 0) {
                const appended = immutableAuditTrailEngine.appendAuditEntry({
                  existingTrail: trail,
                  action: 'edit-fact',
                  editedAtIso: h.editedAtIso,
                  reason: h.reason?.trim() || '事実訂正',
                  beforeFields: { title: currentTitle, description: currentDesc },
                  afterFields: { title: nextTitle, description: nextDesc },
                });
                if (appended.ok) {
                  trail = appended.value;
                }
              }
              currentTitle = nextTitle;
              currentDesc = nextDesc;
              auditSheetLines.push(
                `  └ 改訂#${hIdx + 1} (${h.editedAtIso}) 項目:${h.field} 理由:${applyOutMask(h.reason ?? '記録')} | 「${applyOutMask(h.beforeValue).slice(0, 48)}」→「${applyOutMask(h.afterValue).slice(0, 48)}」`,
              );
            });
            if (trail.length > 0) {
              const verified = immutableAuditTrailEngine.verifyTrailIntegrity(trail);
              const tipHash = trail[trail.length - 1]?.entryHashSha256.slice(0, 16) ?? '';
              auditSheetLines.push(
                `  └ SHA-256連鎖検証: ${verified.ok && verified.value.valid ? `整合OK (tip:${tipHash}…)` : '要確認'}`,
              );
            }
          }

          const auditPagesRes =
            await defaultBrowserOcrAndPdfInspectAdapter.rasterizeTextSheetToPages({
              heading: '経緯書・出来事イミュータブル編集差分監査履歴',
              subHeading: `証拠番 ShokoBan · 出力日時 ${getCurrentIso().slice(0, 10)}`,
              lines: auditSheetLines,
              dpi: 150,
              maxLinesPerPage: 48,
            });
          setPct(35);

          const exhibitPages: {
            readonly exhibitLabel: string;
            readonly pages: readonly PdfExhibitPageInput[];
          }[] = [];

          if (auditPagesRes.ok && auditPagesRes.value.length > 0) {
            exhibitPages.push({
              exhibitLabel: '経緯書・出来事編集差分監査履歴',
              pages: auditPagesRes.value.map((pageImg, idx) => ({
                pageNumber: idx + 1,
                processingMode: 'rasterize-burn-in-no-text-layer' as const,
                rasterizedPngBytes: pageImg.pngBytes,
                paperSize: 'A4' as const,
              })),
            });
          }

          const rasterWarnings: string[] = [];
          for (let i = 0; i < assignedExhibits.length; i += 1) {
            const ex = assignedExhibits[i];

            if (
              ex.ev.recipe.layoutMode === 'reference-stitch-with-warning' &&
              isStitchableImageMime(ex.ev.mimeType)
            ) {
              const stitchBatch = [ex];
              if (ex.ev.groupKey) {
                while (i + stitchBatch.length < assignedExhibits.length) {
                  const candidate = assignedExhibits[i + stitchBatch.length];
                  if (
                    candidate.ev.groupKey === ex.ev.groupKey &&
                    candidate.ev.recipe.layoutMode === 'reference-stitch-with-warning' &&
                    isStitchableImageMime(candidate.ev.mimeType)
                  ) {
                    stitchBatch.push(candidate);
                  } else {
                    break;
                  }
                }
              }

              const stitchItems: StitchImageItemInput[] = [];
              for (const batchItem of stitchBatch) {
                const decBatch = await getDecryptedEvidenceBytes(batchItem.evidenceId);
                if (!decBatch.ok) {
                  rasterWarnings.push(`${batchItem.displayLabel}: ${decBatch.error.message}`);
                  continue;
                }
                if (!isStitchableImageMime(decBatch.value.mimeType)) {
                  continue;
                }
                const itemRecipe = mapPresentationToD08Recipe(
                  batchItem.evidenceId,
                  batchItem.ev.recipe,
                );
                stitchItems.push({
                  sourceBytes: decBatch.value.bytes,
                  mimeType: decBatch.value.mimeType,
                  redactions: itemRecipe.redactions,
                  highlights: itemRecipe.highlights,
                  arrows: itemRecipe.arrows,
                  annotations: itemRecipe.annotations,
                });
              }

              if (stitchItems.length > 0) {
                const batchLabel =
                  stitchBatch.length > 1
                    ? `${ex.displayLabel}〜${stitchBatch[stitchBatch.length - 1].displayLabel}`
                    : ex.displayLabel;
                const stitchedRes =
                  await defaultBrowserOcrAndPdfInspectAdapter.stitchImagesWithLayout({
                    items: stitchItems,
                    warningHeaderText:
                      '※ 参考連結出力（原本は別途無加工保全済み・証拠説明書へ加工理由を明記）',
                    exhibitStampLabel: batchLabel,
                    paperSize: 'A4',
                    dpi: DEFAULT_OUTPUT_DPI,
                  });
                if (stitchedRes.ok) {
                  exhibitPages.push({
                    exhibitLabel: batchLabel,
                    pages: stitchedRes.value.map((pageImg, pageIdx) => ({
                      pageNumber: pageIdx + 1,
                      processingMode: 'rasterize-burn-in-no-text-layer' as const,
                      rasterizedPngBytes: pageImg.pngBytes,
                      paperSize: 'A4' as const,
                    })),
                  });
                } else {
                  rasterWarnings.push(`${batchLabel}: ${stitchedRes.error.message}`);
                }
              }

              i += stitchBatch.length - 1;
              setPct(35 + Math.round(((i + 1) / Math.max(1, assignedExhibits.length)) * 50));
              continue;
            }

            const dec = await getDecryptedEvidenceBytes(ex.evidenceId);
            if (!dec.ok) {
              rasterWarnings.push(`${ex.displayLabel}: ${dec.error.message}`);
              setPct(35 + Math.round(((i + 1) / Math.max(1, assignedExhibits.length)) * 50));
              continue;
            }

            const d08Recipe = mapPresentationToD08Recipe(ex.evidenceId, ex.ev.recipe);
            const targetPaperSize: PaperSizeSpec =
              d08Recipe.layoutMode === 'a3-merge' ? 'A3' : 'A4';
            const maskedOcr = applyOutMask(ex.ev.ocrText).trim();

            if (dec.value.mimeType.startsWith('image/')) {
              const planRes = redactionRecipeEngine.planPageProcessingModes(d08Recipe, 1);
              const page1Mode = planRes.ok ? planRes.value[0]?.mode : undefined;
              const needsBurnIn =
                !planRes.ok ||
                page1Mode === 'rasterize-burn-in-no-text-layer' ||
                d08Recipe.highlights.length > 0 ||
                (d08Recipe.arrows?.length ?? 0) > 0 ||
                (d08Recipe.annotations?.length ?? 0) > 0 ||
                d08Recipe.layoutMode === 'a4-split' ||
                d08Recipe.layoutMode === 'a3-merge' ||
                d08Recipe.layoutMode === 'combined-reference-with-warning' ||
                (dec.value.mimeType !== 'image/png' && dec.value.mimeType !== 'image/jpeg');

              if (needsBurnIn) {
                const burnedRes =
                  await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithLayout({
                    sourceBytes: dec.value.bytes,
                    mimeType: dec.value.mimeType,
                    pageNumber: 1,
                    layoutMode: d08Recipe.layoutMode,
                    paperSize: targetPaperSize,
                    redactions: d08Recipe.redactions,
                    highlights: d08Recipe.highlights,
                    arrows: d08Recipe.arrows,
                    annotations: d08Recipe.annotations,
                    exhibitStampLabel: ex.displayLabel,
                    dpi: DEFAULT_OUTPUT_DPI,
                  });
                if (burnedRes.ok) {
                  exhibitPages.push({
                    exhibitLabel: ex.displayLabel,
                    pages: burnedRes.value.map((pageImg, pageIdx) => ({
                      pageNumber: pageIdx + 1,
                      processingMode: 'rasterize-burn-in-no-text-layer' as const,
                      rasterizedPngBytes: pageImg.pngBytes,
                      paperSize: targetPaperSize,
                    })),
                  });
                } else {
                  rasterWarnings.push(`${ex.displayLabel}: ${burnedRes.error.message}`);
                }
              } else {
                exhibitPages.push({
                  exhibitLabel: ex.displayLabel,
                  pages: [
                    {
                      pageNumber: 1,
                      processingMode: 'preserve-with-transparent-ocr-layer',
                      originalPageImageOrPdfBytes: dec.value.bytes,
                      sourceMimeType: dec.value.mimeType as 'image/png' | 'image/jpeg',
                      paperSize: targetPaperSize,
                      transparentOcrText: maskedOcr || undefined,
                    },
                  ],
                });
              }
            } else if (dec.value.mimeType === 'application/pdf') {
              const built = await buildTwoLayerPdfPagesFromSource({
                sourceBytes: dec.value.bytes,
                displayLabel: ex.displayLabel,
                recipe: d08Recipe,
                paperSize: targetPaperSize,
                maskedOcr,
                abortOnPageRasterError: false,
              });
              if (!built.ok) {
                rasterWarnings.push(built.errorMessage);
              } else {
                rasterWarnings.push(...built.warnings);
                if (built.pages.length > 0) {
                  exhibitPages.push({
                    exhibitLabel: ex.displayLabel,
                    pages: built.pages,
                  });
                }
              }
            }
            setPct(35 + Math.round(((i + 1) / Math.max(1, assignedExhibits.length)) * 50));
          }
          if (rasterWarnings.length > 0) {
            setExportErr(`一部証跡のPDF変換に注意があります（${rasterWarnings.join(' / ')}）`);
          }

          const evidenceDescriptionRows = assignedExhibits.map((ex) => {
            const d08Recipe = mapPresentationToD08Recipe(ex.evidenceId, ex.ev.recipe);
            const summaryRes = redactionRecipeEngine.summarizeForEvidenceDescription(d08Recipe);
            const redactionDetails = summaryRes.ok
              ? summaryRes.value.redactionDetails.map((detail) => ({
                  ...detail,
                  reason: applyOutMask(detail.reason),
                }))
              : [];
            const relatedEdits = activeCase.timelineEvents
              .filter(
                (ev) => !ev.softDeleted && ev.linkedRefs.some((r) => r.startsWith(ex.evidenceId)),
              )
              .reduce((acc, ev) => acc + ev.auditHistory.length, 0);
            return {
              exhibitLabel: ex.displayLabel,
              evidenceId: ex.evidenceId,
              title: applyOutMask(ex.title),
              sha256: ex.sha256,
              lastVerifiedAtIso: ex.ev.lastVerifiedAtIso ?? null,
              processingSummary: summaryRes.ok
                ? summaryRes.value.summaryText
                : ex.processingSummary,
              redactionDetails,
              basisLawIds: activeCase.lawRefs
                .filter((l) => !l.softDeleted)
                .map((l) => l.snapshot.lawRefId),
              auditHistorySummary:
                relatedEdits > 0 ? `関連出来事の監査履歴 ${relatedEdits}件` : null,
            };
          });

          const resolvedPostageYen =
            activeCase.targetCourtPostageHintYen ?? selectedCourt?.postageHintYen ?? 6000;
          const postageBreakdownNote = activeCase.targetCourtName
            ? `${activeCase.targetCourtName}${activeCase.targetCourtPrefecture ? `（${activeCase.targetCourtPrefecture}）` : ''} の目安（${resolvedPostageYen.toLocaleString()}円前後・管轄窓口で最新内訳を確認要）${activeCase.targetCourtJurisdictionMemo ? ` / 管轄メモ: ${applyOutMask(activeCase.targetCourtJurisdictionMemo)}` : ''}`
            : '管轄簡易裁判所窓口で最新の予納郵券内訳を確認要';

          const originalChecklistItems = assignedExhibits.map(
            (ex) => `${ex.displayLabel} [${ex.evidenceId}] ${applyOutMask(ex.title)}（原本持参要）`,
          );

          const pdfRes = await browserCourtPdfAdapter.generateSubmissionPdf({
            caseTitle: applyOutMask(activeCase.title),
            position,
            courtName: activeCase.targetCourtName,
            stampFeeYen: dynamicStampFeeYen,
            postageHintYen: resolvedPostageYen,
            postageBreakdownNote,
            originalChecklistItems,
            evidenceDescriptionRows,
            exhibitPages,
            copyKind,
          });
          setPct(95);
          if (pdfRes.ok) {
            triggerBrowserDownload(
              pdfRes.value,
              `shokoban_submission_${position}_${copyKind}.pdf`,
              'application/pdf',
            );
          } else {
            setExportErr(pdfRes.error.message);
          }
        },
      );
    } finally {
      setBusyExport(false);
    }
  };

  const handleGenerateMintsZip = async () => {
    setBusyExport(true);
    setExportErr(null);
    try {
      await runTrackedTask(
        'mints / TreeeS 提出パッケージ (ZIP) 生成（A4/A3統一PDF・EXIF除去・黒塗り焼込）',
        async (setPct) => {
          setPct(10);
          const convertedByEvidenceId = new Map<
            string,
            { readonly pdfBytes: Uint8Array; readonly paperSize: 'A4' | 'A3' }
          >();

          for (let i = 0; i < assignedExhibits.length; i += 1) {
            const ex = assignedExhibits[i];
            if (ex.ev.isPasswordProtectedPdf) {
              setExportErr(
                `mints提出ブロック: ${ex.displayLabel}（${ex.evidenceId}）はパスワード保護PDFのため解除してから再登録してください。`,
              );
              return;
            }
            const dec = await getDecryptedEvidenceBytes(ex.evidenceId);
            if (!dec.ok) {
              setExportErr(`mints提出PDF変換エラー（${ex.displayLabel}）: ${dec.error.message}`);
              return;
            }

            const d08Recipe = mapPresentationToD08Recipe(ex.evidenceId, ex.ev.recipe);
            const targetPaperSize: 'A4' | 'A3' = d08Recipe.layoutMode === 'a3-merge' ? 'A3' : 'A4';
            const maskedOcr = applyOutMask(ex.ev.ocrText).trim();
            const mintsPages: PdfExhibitPageInput[] = [];

            if (
              d08Recipe.layoutMode === 'combined-reference-with-warning' &&
              isStitchableImageMime(dec.value.mimeType)
            ) {
              const stitchedRes =
                await defaultBrowserOcrAndPdfInspectAdapter.stitchImagesWithLayout({
                  items: [
                    {
                      sourceBytes: dec.value.bytes,
                      mimeType: dec.value.mimeType,
                      redactions: d08Recipe.redactions,
                      highlights: d08Recipe.highlights,
                      arrows: d08Recipe.arrows,
                      annotations: d08Recipe.annotations,
                    },
                  ],
                  warningHeaderText:
                    '※ 参考連結出力（原本は別途無加工保全済み・証拠説明書へ加工理由を明記）',
                  exhibitStampLabel: ex.displayLabel,
                  paperSize: targetPaperSize,
                  dpi: DEFAULT_OUTPUT_DPI,
                });
              if (!stitchedRes.ok) {
                setExportErr(
                  `mints提出PDF変換エラー（${ex.displayLabel}）: ${stitchedRes.error.message}`,
                );
                return;
              }
              stitchedRes.value.forEach((pageImg, idx) => {
                mintsPages.push({
                  pageNumber: idx + 1,
                  processingMode: 'rasterize-burn-in-no-text-layer',
                  rasterizedPngBytes: pageImg.pngBytes,
                  paperSize: targetPaperSize,
                });
              });
            } else if (dec.value.mimeType.startsWith('image/')) {
              const burnedRes = await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithLayout(
                {
                  sourceBytes: dec.value.bytes,
                  mimeType: dec.value.mimeType,
                  pageNumber: 1,
                  layoutMode: d08Recipe.layoutMode,
                  paperSize: targetPaperSize,
                  redactions: d08Recipe.redactions,
                  highlights: d08Recipe.highlights,
                  arrows: d08Recipe.arrows,
                  annotations: d08Recipe.annotations,
                  exhibitStampLabel: ex.displayLabel,
                  dpi: DEFAULT_OUTPUT_DPI,
                },
              );
              if (!burnedRes.ok) {
                setExportErr(
                  `mints提出PDF変換エラー（${ex.displayLabel}）: ${burnedRes.error.message}`,
                );
                return;
              }
              burnedRes.value.forEach((pageImg, idx) => {
                mintsPages.push({
                  pageNumber: idx + 1,
                  processingMode: 'rasterize-burn-in-no-text-layer',
                  rasterizedPngBytes: pageImg.pngBytes,
                  paperSize: targetPaperSize,
                });
              });
            } else if (dec.value.mimeType === 'application/pdf') {
              const built = await buildTwoLayerPdfPagesFromSource({
                sourceBytes: dec.value.bytes,
                displayLabel: ex.displayLabel,
                recipe: d08Recipe,
                paperSize: targetPaperSize,
                maskedOcr,
                abortOnPageRasterError: true,
              });
              if (!built.ok) {
                setExportErr(`mints提出PDF変換エラー（${built.errorMessage}）`);
                return;
              }
              mintsPages.push(...built.pages);
            } else {
              const textFallbackLines = [
                `${ex.displayLabel} [${ex.evidenceId}] ${applyOutMask(ex.title)}`,
                `ファイル種別: ${dec.value.mimeType} / SHA-256: ${ex.sha256}`,
                '------------------------------------------------------------------',
                ...(maskedOcr
                  ? maskedOcr.split('\n')
                  : ['（非画像・非PDFバイナリのため証跡目録シートとしてPDF化しました）']),
              ];
              const sheetRes =
                await defaultBrowserOcrAndPdfInspectAdapter.rasterizeTextSheetToPages({
                  heading: `${ex.displayLabel} 証跡シート`,
                  subHeading: `${ex.evidenceId} · 原本不変ハッシュ記録`,
                  lines: textFallbackLines,
                  dpi: 150,
                  maxLinesPerPage: 48,
                });
              if (!sheetRes.ok) {
                setExportErr(
                  `mints提出PDF変換エラー（${ex.displayLabel}）: ${sheetRes.error.message}`,
                );
                return;
              }
              sheetRes.value.forEach((pageImg, idx) => {
                mintsPages.push({
                  pageNumber: idx + 1,
                  processingMode: 'rasterize-burn-in-no-text-layer',
                  rasterizedPngBytes: pageImg.pngBytes,
                  paperSize: targetPaperSize,
                });
              });
            }

            const mintsPdfRes = await browserCourtPdfAdapter.generateMintsExhibitPdf({
              exhibitLabel: ex.displayLabel,
              pages: mintsPages,
              paperSize: targetPaperSize,
            });
            if (!mintsPdfRes.ok) {
              setExportErr(
                `mints提出PDF生成エラー（${ex.displayLabel}）: ${mintsPdfRes.error.message}`,
              );
              return;
            }
            convertedByEvidenceId.set(ex.evidenceId, {
              pdfBytes: mintsPdfRes.value,
              paperSize: targetPaperSize,
            });
            setPct(10 + Math.round(((i + 1) / Math.max(1, assignedExhibits.length)) * 55));
          }

          const candidates = assignedExhibits.map((ex) => {
            const converted = convertedByEvidenceId.get(ex.evidenceId);
            return {
              evidenceId: ex.evidenceId,
              exhibitLabel: ex.displayLabel,
              originalTitle: applyOutMask(ex.title),
              extension: 'pdf',
              sizeBytes: converted?.pdfBytes.byteLength ?? ex.sizeBytes,
              isPasswordProtectedPdf: false,
              pageSizeSpec: converted?.paperSize ?? ('A4' as const),
            };
          });
          const planRes = mintsSubmissionPlanner.planBatchSubmission(candidates);
          if (!planRes.ok) {
            setExportErr(planRes.error.message);
            return;
          }
          if (planRes.value.blockingErrors.length > 0) {
            setExportErr(
              `mints提出ブロック: ${planRes.value.blockingErrors.join(' / ')}（パスワード保護PDFは解除してから再登録してください）`,
            );
            return;
          }
          setPct(75);

          const entries: { batchIndex: number; safeFileName: string; bytes: Uint8Array }[] = [];
          for (const planned of planRes.value.plannedFiles) {
            const converted = convertedByEvidenceId.get(planned.evidenceId);
            if (!converted) {
              setExportErr(
                `mints提出PDFが見つかりません（${planned.evidenceId}）。処理を中断しました。`,
              );
              return;
            }
            entries.push({
              batchIndex: planned.batchIndex,
              safeFileName: planned.safeFileName,
              bytes: converted.pdfBytes,
            });
          }

          const multiPartyCsv = mintsSubmissionPlanner.buildMultiPartyCsv(
            [...globalData.actors, ...activeCase.actors]
              .filter((a) => !a.softDeleted)
              .map((a) => ({
                role: a.litigationRole ?? ('third-party' as const),
                name: applyOutMask(a.realName),
                postalCode: a.postalCode ?? '',
                address: applyOutMask(a.address?.trim() || a.roleLabel),
              })),
          );

          const manifestText = [
            `事案名: ${applyOutMask(activeCase.title)}`,
            `出力立場: ${position} / 提出先: ${activeCase.targetCourtName}`,
            `印紙代目安: ${dynamicStampFeeYen.toLocaleString()}円 / PDF仕様: A4・A3統一・EXIF/メタデータ除去・黒塗り焼込済`,
            `PDF/A確認: 提出前に各PDFのフォント埋込・パスワード無・白黒判読性を確認してください。`,
            '',
            ...assignedExhibits.map(
              (ex) =>
                `${ex.displayLabel}\t${ex.evidenceId}\t${applyOutMask(ex.title)}\tSHA256:${ex.sha256}\t${ex.processingSummary}`,
            ),
          ].join('\n');

          const zipRes = await mintsZipExportAdapter.generateBatchZips({
            entries,
            manifestText,
            multiPartyCsvText: multiPartyCsv.ok ? multiPartyCsv.value : undefined,
          });
          setPct(95);
          if (!zipRes.ok) {
            setExportErr(zipRes.error.message);
            return;
          }
          for (const batch of zipRes.value) {
            triggerBrowserDownload(batch.zipBytes, batch.archiveFileName, 'application/zip');
          }
        },
      );
    } finally {
      setBusyExport(false);
    }
  };

  const handleDownloadMarkdownBundle = () => {
    const md = [
      `# ${applyOutMask(activeCase.title)} — 証拠・時系列まとめ (${position})`,
      '',
      `- 提出先候補: ${activeCase.targetCourtName}`,
      `- 出力形式: ${pseudonymized ? '仮名化済み' : '実名'} / ${position}`,
      '',
      '## 1. 号証一覧（自動枝番採番）',
      ...assignedExhibits.map(
        (ex) =>
          `- **${ex.displayLabel}** [\`${ex.evidenceId}\`] ${applyOutMask(ex.title)} (SHA-256: \`${ex.sha256.slice(0, 16)}…\` / ${ex.processingSummary})`,
      ),
      '',
      '## 2. 統合時系列 ＆ イミュータブル編集差分監査履歴',
      ...activeCase.timelineEvents
        .filter((e) => !e.softDeleted)
        .sort((a, b) => a.timelineOrder.localeCompare(b.timelineOrder))
        .flatMap((e) => [
          `- **${e.occurredAt ?? '日時不明'}** [\`${e.id}\`] (初回記録: \`${e.recordedAtIso}\`) ${applyOutMask(e.title)}: ${applyOutMask(e.description)}`,
          ...(e.auditHistory.length === 0
            ? ['  - 編集履歴: 改訂なし（初回記録のまま保全）']
            : e.auditHistory.map(
                (h, idx) =>
                  `  - 改訂#${idx + 1} (\`${h.editedAtIso}\` / 項目: \`${h.field}\` / 理由: ${applyOutMask(h.reason ?? '記録')}): 「${applyOutMask(h.beforeValue)}」 → 「${applyOutMask(h.afterValue)}」`,
              )),
        ]),
      '',
      '## 3. 作成文書ドラフト',
      ...activeCase.documents
        .filter((d) => !d.softDeleted)
        .map((d) => `### ${d.id}: ${applyOutMask(d.title)}\n\n${applyOutMask(d.content)}`),
    ].join('\n');
    triggerBrowserDownload(md, `shokoban_summary_${position}.md`, 'text/markdown;charset=utf-8');
  };

  const handleDownloadDefendantAnswerDraft = () => {
    const exhibitLabelByEvidenceId: Record<string, string> = {};
    for (const ex of assignedExhibits) {
      exhibitLabelByEvidenceId[ex.evidenceId] = ex.displayLabel;
    }
    const activeClaims = (activeCase.claims ?? []).filter((c) => !c.softDeleted);
    const claimRows = activeClaims.map((claim) => {
      const stance =
        claim.admissionStatus === 'admitted'
          ? ('admit' as const)
          : claim.admissionStatus === 'denied'
            ? ('deny' as const)
            : claim.admissionStatus === 'unknown'
              ? ('unknown' as const)
              : ('pending' as const);
      const summaryText = claim.statement?.trim()
        ? `${applyOutMask(claim.title)}：${applyOutMask(claim.statement)}`
        : applyOutMask(claim.title);
      return {
        claimId: claim.claimId,
        summary: summaryText,
        stance,
        counterBasisIds: claim.linkedRefs,
        rebuttalNote: claim.rebuttalNote ? applyOutMask(claim.rebuttalNote) : undefined,
      };
    });
    const contextRows = (activeCase.contexts ?? [])
      .filter((ctx) => !ctx.softDeleted)
      .map((ctx) => ({
        contextId: ctx.id,
        title: applyOutMask(ctx.title),
        description: applyOutMask(ctx.description),
        ...(ctx.periodNote ? { periodNote: applyOutMask(ctx.periodNote) } : {}),
      }));
    const draftRes = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
      caseTitle: applyOutMask(activeCase.title),
      displayMode: pseudonymized ? 'pseudonym' : 'real-name',
      claims: claimRows,
      exhibitLabelByEvidenceId,
      contexts: contextRows,
    });
    const bodyMd = draftRes.ok
      ? draftRes.value.markdown
      : `# 答弁書・認否一覧ドラフト（被告側準備用）\n\n- 事件名: ${applyOutMask(activeCase.title)}`;
    const md = [
      bodyMd,
      '',
      `- 提出先裁判所: ${activeCase.targetCourtName}`,
      '',
      '## 提出予定の乙号証一覧',
      ...assignedExhibits.map(
        (ex) => `- ${ex.displayLabel} [${ex.evidenceId}] ${applyOutMask(ex.title)}`,
      ),
    ].join('\n');
    triggerBrowserDownload(md, 'shokoban_defendant_answer_draft.md', 'text/markdown;charset=utf-8');
  };

  const handleFormatCertifiedMail = () => {
    void updateCaseMeta({ certifiedMailDraft: mailDraft });
    const res = certifiedMailFormatter.formatCertifiedMail(applyOutMask(mailDraft));
    if (res.ok) {
      const badChars =
        res.value.disallowedCharacters.length > 0
          ? `\n⚠ 使用不可・要注意文字検出: ${res.value.disallowedCharacters.join(' ')}`
          : '';
      const warnText =
        res.value.warnings.length > 0 ? `\n注記: ${res.value.warnings.join(' / ')}` : '';
      setFormattedMail(
        `【内容証明 20字×26行 整形結果：全${res.value.totalPages}枚 / 計${res.value.totalCharacters}字】${badChars}${warnText}\n\n` +
          res.value.pages.map((p, idx) => `--- 第${idx + 1}枚目 ---\n${p.join('\n')}`).join('\n\n'),
      );
    } else {
      setFormattedMail(`エラー: ${res.error.message}`);
    }
  };

  const handleSaveECertifiedDraft = async () => {
    setEMailErr(null);
    const nextRecord: ECertifiedMailDraftRecord = {
      orientation: eMailOrientation,
      fontSizePt: eMailFontSizePt,
      marginsMm: { ...eMailMarginsMm },
      stampMarginEdge: eMailStampEdge,
      title: eMailTitle,
      documentDateText: eMailDateText,
      senderName: eMailSenderName,
      senderAddress: eMailSenderAddr,
      recipientName: eMailRecipientName,
      recipientAddress: eMailRecipientAddr,
      bodyText: eMailBody,
      updatedAtIso: getCurrentIso(),
    };
    await updateCaseMeta({ eCertifiedMailDraft: nextRecord });
    setEMailStatusNotice('e内容証明ドラフトをE2EE金庫へ保存しました（書面ドラフトとは独立）。');
  };

  const handleExportECertifiedDocx = async () => {
    setEMailErr(null);
    setEMailStatusNotice(null);
    setBusyEMailExport(true);
    try {
      const nextRecord: ECertifiedMailDraftRecord = {
        orientation: eMailOrientation,
        fontSizePt: eMailFontSizePt,
        marginsMm: { ...eMailMarginsMm },
        stampMarginEdge: eMailStampEdge,
        title: eMailTitle,
        documentDateText: eMailDateText,
        senderName: eMailSenderName,
        senderAddress: eMailSenderAddr,
        recipientName: eMailRecipientName,
        recipientAddress: eMailRecipientAddr,
        bodyText: eMailBody,
        updatedAtIso: getCurrentIso(),
      };
      await updateCaseMeta({ eCertifiedMailDraft: nextRecord });
      const res = await exportECertifiedMailDocx({
        draft: eCertifiedMailDraftInput,
        displayMode: pseudonymized ? 'pseudonym' : 'real-name',
        fileNameBase: `e_certified_mail_${activeCase.id}`,
      });
      if (!res.ok) {
        setEMailErr(res.error.message);
        return;
      }
      setEMailStatusNotice(
        `Word (.docx) ファイル「${res.value.docx.fileName}」を生成・ダウンロードしました（全${res.value.plan.estimatedPages}枚 / ${res.value.plan.totalCharacters}字）。`,
      );
    } finally {
      setBusyEMailExport(false);
    }
  };

  const handleCreateShare = async () => {
    setShareErr(null);
    const attachmentSelection: ShareAttachmentSelection =
      shareAttachMode === 'none'
        ? { mode: 'none' }
        : shareAttachMode === 'all-safe'
          ? { mode: 'all-safe' }
          : { mode: 'selected', evidenceIds: shareSelectedEvidenceIds };
    const res = await createScopedSharePackage({
      title: shareTitle.trim() || activeCase.title,
      permission: sharePerm,
      maxViews: shareMaxViews,
      expiresInDays: shareExpireDays,
      mode: shareMode,
      position,
      pseudonymized,
      passcode: sharePasscode.trim() || undefined,
      watermarkText: shareWatermark.trim() || undefined,
      attachmentSelection,
    });
    if (res.ok) {
      setLatestShare(res.value);
      setShareTitle('');
      setSharePasscode('');
    } else {
      setShareErr(res.error.message);
    }
  };

  const handleSelectCourtPreset = async (presetName: string) => {
    setCourtValidationErr(null);
    setCourtSavedNotice(null);
    const resolved = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
      mode: 'preset',
      presetName,
      jurisdictionMemo: courtJurisdictionMemo.trim() || undefined,
    });
    if (!resolved.ok) {
      setCourtValidationErr(resolved.error.message);
      return;
    }
    await updateCaseMeta({
      targetCourtName: resolved.value.courtName,
      targetCourtKind: resolved.value.courtKind,
      targetCourtPrefecture: resolved.value.prefecture,
      targetCourtPostageHintYen: resolved.value.postageHintYen,
      targetCourtJurisdictionMemo: resolved.value.jurisdictionMemo,
      targetCourtSource: 'preset',
    });
    setCourtSavedNotice(
      `プリセット「${resolved.value.courtName}（${resolved.value.prefecture} / 予納郵券目安 ¥${resolved.value.postageHintYen.toLocaleString()}）」を保存しました。`,
    );
  };

  const handleSaveManualCourt = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourtValidationErr(null);
    setCourtSavedNotice(null);
    const resolved = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
      mode: 'manual',
      courtName: manualCourtName,
      prefecture: manualCourtPrefecture.trim() || undefined,
      postageHintYen: manualPostageYen,
      jurisdictionMemo: courtJurisdictionMemo.trim() || undefined,
    });
    if (!resolved.ok) {
      setCourtValidationErr(resolved.error.message);
      return;
    }
    await updateCaseMeta({
      targetCourtName: resolved.value.courtName,
      targetCourtPrefecture: resolved.value.prefecture,
      targetCourtPostageHintYen: resolved.value.postageHintYen,
      targetCourtJurisdictionMemo: resolved.value.jurisdictionMemo,
      targetCourtSource: 'manual',
    });
    setCourtSavedNotice(
      `手入力補正「${resolved.value.courtName}（予納郵券目安 ¥${resolved.value.postageHintYen.toLocaleString()}）」を保存しました。`,
    );
  };

  const onlineShareBlockedByMode =
    header?.operationMode === 'local' || header?.operationMode === 'byo-cloud';

  const mintsExportGuardRes = flowPolicy.evaluateActionPreconditions({
    action: 'mints-zip-export',
    passwordProtectedEvidenceIds: assignedExhibits
      .filter((ex) => ex.ev.isPasswordProtectedPdf)
      .map((ex) => ex.evidenceId),
    targetEvidenceCount: assignedExhibits.length,
  });
  const mintsExportGuard = mintsExportGuardRes.ok ? mintsExportGuardRes.value : null;

  const shareAttachmentSelectionKind =
    shareAttachMode === 'none' ? 'none' : shareAttachMode === 'all-safe' ? 'all' : 'selected';
  const shareSelectedAttachmentCount =
    shareAttachMode === 'none'
      ? 0
      : shareAttachMode === 'all-safe'
        ? shareSafeEvidences.length
        : shareSelectedEvidenceIds.length;
  const shareOperationMode =
    header?.operationMode === 'byo-cloud'
      ? 'mode-b-byo-cloud'
      : header?.operationMode === 'byo-firebase'
        ? 'mode-c1-byo-firebase'
        : header?.operationMode === 'owner-firebase'
          ? 'mode-c2-owner-firebase'
          : 'mode-a-local';
  const scopedShareGuardRes = flowPolicy.evaluateActionPreconditions({
    action: 'scoped-share-create',
    deliveryMode: shareMode === 'firestore-link' ? 'firestore-link' : 'offline-html',
    operationMode: shareOperationMode,
    isFirebaseAuthenticated: Boolean(firebaseUser),
    attachmentSelectionKind: shareAttachmentSelectionKind,
    selectedAttachmentCount: shareSelectedAttachmentCount,
    totalAttachmentBytes: estimatedShareAttachmentBytes,
    maxAttachmentBytes: shareMaxBudgetBytes,
  });
  const scopedShareGuard = scopedShareGuardRes.ok ? scopedShareGuardRes.value : null;

  return (
    <div className="space-y-5">
      {/* D-33 Rev.5 Procedural Sub-View Bar (Segmented Track) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="出力・提出・共有シナリオ切替"
          className={BUTTON_GROUP_TRACK.navSegment}
        >
          {(
            screenSpec?.subViews ?? [
              { id: 'certified', label: '内容証明郵便（書面）', responsibility: '' },
              { id: 'e-certified', label: 'e内容証明（電子申請）', responsibility: '' },
              { id: 'package', label: '提出パッケージ（mints/PDF）', responsibility: '' },
              { id: 'share', label: '弁護士・相談先共有', responsibility: '' },
              { id: 'hearing', label: '期日カンペ・持参原本・執行', responsibility: '' },
            ]
          ).map((sv) => {
            const subId = sv.id as OutputSubTabId;
            const active = outputSubTab === subId;
            const countText =
              subId === 'package'
                ? `${assignedExhibits.length}件`
                : subId === 'share' && activeCase.shares.length > 0
                  ? `${activeCase.shares.filter((s) => !s.revoked).length}件有効`
                  : null;
            return (
              <button
                key={sv.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={sv.responsibility}
                onClick={() => setOutputSubTab(subId)}
                className={BUTTON_ROLE_CLASS.navSegmentItem(active)}
              >
                <span>{sv.label}</span>
                {countText && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-brand dark:text-sky-300' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    ({countText})
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="text-[11px] font-mono text-slate-500 px-2">
          提出先: {activeCase.targetCourtName || '未設定'} · 印紙目安 ¥
          {dynamicStampFeeYen.toLocaleString()}
        </div>
      </div>

      {exportErr && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
          {maskText(exportErr)}
        </div>
      )}

      {/* Sub-View 1: Certified Mail 20x26 Formatter */}
      {outputSubTab === 'certified' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="text-sm font-bold flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-brand dark:text-sky-400" />
            <span>内容証明郵便（書面・20字×26行）自動整形 ＆ 使用不可文字チェッカー</span>
          </div>
          <p className="text-xs text-slate-500">
            訴え提起前の催告・時効完成猶予通知のドラフトを、日本郵便の書面内容証明規格（20字×26行）で枚数・禁則文字検証します。電子申請版（.docx）は「e内容証明」タブで独立管理されます。
          </p>
          <textarea
            rows={10}
            value={mailDraft}
            onChange={(e) => setMailDraft(e.target.value)}
            onBlur={() => void updateCaseMeta({ certifiedMailDraft: mailDraft })}
            placeholder="通知書の本文を入力すると、内容証明の20字×26行規格で枚数・文字数・使用不可文字を検証します..."
            className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="button"
            disabled={!mailDraft.trim()}
            onClick={handleFormatCertifiedMail}
            className="min-h-[44px] px-4 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50"
          >
            20字×26行で整形・使用不可文字を検査（保存）
          </button>
          {formattedMail && (
            <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] whitespace-pre-wrap overflow-x-auto max-h-80">
              {formattedMail}
            </pre>
          )}
        </section>
      )}

      {/* Sub-View 1b: Independent e内容証明 (Electronic Certified Mail .docx) */}
      {outputSubTab === 'e-certified' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-brand dark:text-sky-400" />
              <span>e内容証明（電子申請版 Word .docx 生成 ＆ 規格準拠チェック）</span>
            </div>
            <a
              href={E_CERTIFIED_MAIL_OFFICIAL_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-brand dark:text-sky-400 hover:underline inline-flex items-center gap-1"
            >
              日本郵便 e内容証明公式 <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-xs text-slate-500">
            書面内容証明（20字×26行）とは独立した電子申請仕様（A4・最大5枚・10.5〜145pt・余白15mm以上・認証印余白70mm以上）で検証し、Word（.docx）ファイルをブラウザ内で直接生成します。
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-500">用紙・文字組</span>
              <select
                value={eMailOrientation}
                onChange={(e) => {
                  const nextOrient = parseOneOf(
                    e.target.value,
                    EMAIL_ORIENTATION_OPTIONS,
                    'a4-portrait-horizontal',
                  );
                  const defs = certifiedMailFormatter.getDefaultECertifiedMailSettings(nextOrient);
                  setEMailOrientation(nextOrient);
                  setEMailMarginsMm(defs.marginsMm);
                  setEMailStampEdge(defs.stampMarginEdge);
                }}
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {COURT_PAGE_ORIENTATION_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-500">
                文字サイズ（{E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT}〜{E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT}
                pt）
              </span>
              <input
                type="number"
                step={0.5}
                min={E_CERTIFIED_MAIL_MIN_FONT_SIZE_PT}
                max={E_CERTIFIED_MAIL_MAX_FONT_SIZE_PT}
                value={eMailFontSizePt}
                onChange={(e) => setEMailFontSizePt(Number(e.target.value))}
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-500">
                電子認証印余白の辺（70mm以上）
              </span>
              <select
                value={eMailStampEdge}
                onChange={(e) =>
                  setEMailStampEdge(parseOneOf(e.target.value, EMAIL_STAMP_EDGE_OPTIONS, 'top'))
                }
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {STAMP_EDGE_POSITION_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-slate-500">日付表記（任意）</span>
              <input
                type="text"
                value={eMailDateText}
                onChange={(e) => setEMailDateText(e.target.value)}
                placeholder="例：令和8年5月1日"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(
              [
                { key: 'topMm', label: '上余白 (mm)' },
                { key: 'bottomMm', label: '下余白 (mm)' },
                { key: 'leftMm', label: '左余白 (mm)' },
                { key: 'rightMm', label: '右余白 (mm)' },
              ] as const
            ).map((edge) => (
              <label key={edge.key} className="space-y-1">
                <span className="block text-[11px] text-slate-500">{edge.label}</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={eMailMarginsMm[edge.key]}
                  onChange={(e) =>
                    setEMailMarginsMm((prev) => ({
                      ...prev,
                      [edge.key]: Number(e.target.value),
                    }))
                  }
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="font-semibold text-slate-700 dark:text-slate-200">差出人（必須）</div>
              <input
                type="text"
                value={eMailSenderName}
                onChange={(e) => setEMailSenderName(e.target.value)}
                placeholder="差出人氏名・法人名"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={eMailSenderAddr}
                onChange={(e) => setEMailSenderAddr(e.target.value)}
                placeholder="差出人住所"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="space-y-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="font-semibold text-slate-700 dark:text-slate-200">受取人（必須）</div>
              <input
                type="text"
                value={eMailRecipientName}
                onChange={(e) => setEMailRecipientName(e.target.value)}
                placeholder="受取人氏名・法人名"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={eMailRecipientAddr}
                onChange={(e) => setEMailRecipientAddr(e.target.value)}
                placeholder="受取人住所"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">文書件名（必須）</span>
              <input
                type="text"
                value={eMailTitle}
                onChange={(e) => setEMailTitle(e.target.value)}
                placeholder="例：通知書・催告書"
                className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">本文（画像・表・図形は使用不可）</span>
              <textarea
                rows={10}
                value={eMailBody}
                onChange={(e) => setEMailBody(e.target.value)}
                placeholder="e内容証明の本文を入力してください..."
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </label>
          </div>

          {/* Real-time D-24 Compliance Evaluation Panel */}
          {eCertifiedPlanResult.ok ? (
            <div
              className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                eCertifiedPlanResult.value.compliant
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
                  : 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span>
                  {eCertifiedPlanResult.value.compliant
                    ? '規格適合（.docx 出力可能）'
                    : '規格不適合（エラーを解消してください）'}
                </span>
                <span className="font-mono text-[11px]">
                  推定 {eCertifiedPlanResult.value.estimatedPages} /{' '}
                  {eCertifiedPlanResult.value.maxAllowedPages}枚 · 計
                  {eCertifiedPlanResult.value.totalCharacters}字 ·{' '}
                  {eCertifiedPlanResult.value.estimatedCharsPerLine}字×
                  {eCertifiedPlanResult.value.estimatedLinesPerPage}行
                </span>
              </div>
              {eCertifiedPlanResult.value.issues.length > 0 && (
                <ul className="space-y-1 text-[11px] list-disc pl-4">
                  {eCertifiedPlanResult.value.issues.map((issue) => (
                    <li key={`${issue.code}-${issue.field}-${issue.message}`}>
                      <span className="font-mono mr-1">[{issue.code}]</span>
                      {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-900 dark:text-red-200">
              {eCertifiedPlanResult.error.message}
            </div>
          )}

          {eMailErr && (
            <div className="p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-900 dark:text-red-200">
              {maskText(eMailErr)}
            </div>
          )}
          {eMailStatusNotice && (
            <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200">
              {maskText(eMailStatusNotice)}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={pseudonymized}
                onChange={(e) => setPseudonymized(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-brand"
              />
              <span>
                出力時に仮名辞書を適用する（現在: {pseudonymized ? '仮名化出力' : '実名出力'}）
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveECertifiedDraft()}
                className={BUTTON_ROLE_CLASS.exportUtility}
              >
                ドラフトを保存
              </button>
              <button
                type="button"
                disabled={
                  busyEMailExport ||
                  !eCertifiedPlanResult.ok ||
                  !eCertifiedPlanResult.value.compliant
                }
                onClick={() => void handleExportECertifiedDocx()}
                className={BUTTON_ROLE_CLASS.primaryCreate}
              >
                <Download className="w-3.5 h-3.5" />
                {busyEMailExport ? '生成中...' : 'e内容証明 Word (.docx) を生成・DL'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Sub-View 2: Exhibit Numbering, Court Selection, Court PDF, mints ZIP, Markdown & Defendant Draft */}
      {outputSubTab === 'package' && (
        <div className="space-y-4">
          {/* Output-Time Position × CopyKind × Pseudonym Switcher (Scoped to Submission Package) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold">出力時 立場切替 × 正本/副本 × 実名/仮名スイッチ</h2>
              <p className="text-xs text-slate-500">
                金庫内データは立場ニュートラルに保持し、提出出力の瞬間だけ番号体系と名称を切り替えます。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-semibold">
                {(
                  [
                    { id: 'neutral', label: '中立（資料1, 2…）' },
                    { id: 'plaintiff', label: '原告（甲第1号証…）' },
                    { id: 'defendant', label: '被告（乙第1号証…）' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPosition(opt.id)}
                    className={`min-h-[44px] px-3.5 transition-colors whitespace-nowrap ${
                      position === opt.id
                        ? 'bg-brand text-white dark:bg-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-semibold">
                {(
                  [
                    { id: 'original-sei', label: '正本' },
                    { id: 'duplicate-fuku', label: '副本' },
                  ] as const
                ).map((ck) => (
                  <button
                    key={ck.id}
                    type="button"
                    onClick={() => setCopyKind(ck.id)}
                    className={`min-h-[44px] px-3 transition-colors whitespace-nowrap ${
                      copyKind === ck.id
                        ? 'bg-brand text-white dark:bg-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {ck.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={pseudonymized}
                  onChange={(e) => setPseudonymized(e.target.checked)}
                />
                <span>出力物を仮名化する（法テラス・弁護士初回相談向け）</span>
              </label>
            </div>

            {pseudonymized && unredactedImageCount > 0 && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>
                  <strong>未黒塗り画像/PDFの注意</strong>：黒塗り領域が未設定の画像・PDFが{' '}
                  {unredactedImageCount}{' '}
                  件含まれています。画像内に印字された実名・口座番号はテキスト置換では消えないため、ノード編集の証跡作業台で黒塗り設定を行ってください。
                </span>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold">
                自動枝番採番プレビュー（{assignedExhibits.length}件）
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyExport}
                  onClick={() => void handleGeneratePdf()}
                  className={BUTTON_ROLE_CLASS.primaryCreate}
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" /> 提出用PDF（
                  {copyKind === 'original-sei' ? '正本' : '副本'}・焼込）
                </button>
                <div aria-hidden="true" className={BUTTON_GROUP_TRACK.divider} />
                <button
                  type="button"
                  disabled={busyExport || Boolean(mintsExportGuard && !mintsExportGuard.allowed)}
                  title={
                    mintsExportGuard && !mintsExportGuard.allowed
                      ? mintsExportGuard.reason
                      : undefined
                  }
                  onClick={() => void handleGenerateMintsZip()}
                  className={BUTTON_ROLE_CLASS.exportUtility}
                >
                  <FileArchive className="w-3.5 h-3.5 shrink-0" /> mints ZIP一式
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMarkdownBundle}
                  className={BUTTON_ROLE_CLASS.exportUtility}
                >
                  Markdown一括
                </button>
                {position === 'defendant' && (
                  <button
                    type="button"
                    onClick={handleDownloadDefendantAnswerDraft}
                    className={BUTTON_ROLE_CLASS.privacyToggle(true)}
                  >
                    答弁書・認否一覧ドラフト出力
                  </button>
                )}
              </div>
            </div>
            {mintsExportGuard && !mintsExportGuard.allowed && (
              <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-100">
                <strong className="font-bold">mints ZIP一式は現在出力できません：</strong>
                {mintsExportGuard.reason}
              </div>
            )}

            {assignedExhibits.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                証跡が登録されると、自動的に枝番付き号証一覧が生成されます。
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {assignedExhibits.map((ex) => (
                  <div
                    key={ex.evidenceId}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div>
                      <span className="font-bold text-red-700 dark:text-red-400 mr-2">
                        {ex.displayLabel}
                      </span>
                      <span className="font-mono text-slate-500 mr-2">[{ex.evidenceId}]</span>
                      <span>{applyOutMask(ex.title)}</span>
                    </div>
                    <span className="text-[11px] text-slate-500">{ex.processingSummary}</span>
                  </div>
                ))}
              </div>
            )}

            {/* mints 400 / 10,000 char paste counter (Progressive Disclosure) */}
            <details className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <summary className="cursor-pointer select-none min-h-[44px] flex items-center justify-between gap-2 font-bold text-slate-700 dark:text-slate-200">
                <span>mints 入力欄コピペ支援（400字 / 10,000字カウンター）</span>
                <span className="text-[11px] font-normal text-slate-500">開いて文字数検証</span>
              </summary>
              <div className="pt-2 space-y-2">
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <select
                    aria-label="文字数上限"
                    value={mintsPasteLimit}
                    onChange={(e) =>
                      setMintsPasteLimit(
                        parseOneOf(e.target.value, MINTS_PASTE_LIMIT_OPTIONS, 'short-400'),
                      )
                    }
                    className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {CONSULTATION_SUMMARY_LIMIT_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!mintsPasteText.trim()}
                    onClick={async () => {
                      const res = await safeCopyToClipboard(applyOutMask(mintsPasteText));
                      if (res.ok) {
                        setCopiedMintsPaste(true);
                        setTimeout(() => setCopiedMintsPaste(false), 2000);
                      }
                    }}
                    className="min-h-[44px] px-3 rounded border border-slate-300 dark:border-slate-700 font-medium inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" /> {copiedMintsPaste ? 'コピー済' : 'コピー'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={mintsPasteText}
                  onChange={(e) => setMintsPasteText(e.target.value)}
                  placeholder="mints フォームへ貼り付けるテキストを入力すると文字数上限をリアルタイム検証します..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                {mintsPasteEval && (
                  <div
                    className={`font-mono text-[11px] tabular-nums ${
                      mintsPasteEval.withinLimit
                        ? 'text-slate-600 dark:text-slate-400'
                        : 'text-red-700 dark:text-red-400 font-bold'
                    }`}
                  >
                    現在 {mintsPasteEval.charCount} 字 / 残り {mintsPasteEval.remainingChars} 字（
                    {mintsPasteEval.withinLimit ? '上限以内' : '文字数超過！'}）
                  </div>
                )}
              </div>
            </details>
          </section>

          {/* Court Lookup (Full 705 statutory courts) tucked into Submission Package workflow */}
          <details className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 select-none">
              提出先 裁判所プリセット検索（全{courtStats.totalCount}庁）＆ 手入力補正（現在:{' '}
              {activeCase.targetCourtName || '未設定'}）
            </summary>
            <div className="pt-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  簡易{courtStats.summaryCount} / 地裁本庁{courtStats.districtMainCount} / 地裁支部
                  {courtStats.districtBranchCount} / 高裁{courtStats.highCount}（全47都道府県）
                </div>
                <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setCourtEntryMode('preset');
                      setCourtValidationErr(null);
                    }}
                    className={`min-h-[44px] px-3 transition-colors whitespace-nowrap ${
                      courtEntryMode === 'preset'
                        ? 'bg-brand text-white dark:bg-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    プリセット検索
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCourtEntryMode('manual');
                      setCourtValidationErr(null);
                    }}
                    className={`min-h-[44px] px-3 transition-colors whitespace-nowrap ${
                      courtEntryMode === 'manual'
                        ? 'bg-brand text-white dark:bg-sky-600'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    手入力補正
                  </button>
                </div>
              </div>
              {/* Current court summary */}

              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-500">現在の設定：</span>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {activeCase.targetCourtName}
                    </strong>
                    {activeCase.targetCourtPrefecture && (
                      <span className="ml-1.5 text-slate-500">
                        ({activeCase.targetCourtPrefecture})
                      </span>
                    )}
                  </div>
                  <a
                    href={
                      selectedCourt?.officialLookupUrl ??
                      'https://www.courts.go.jp/courthouse/map/index.html'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-brand dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                  >
                    裁判所公式管轄表 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  区分: {activeCase.targetCourtSource === 'manual' ? '手入力補正' : 'プリセット'} ·
                  予納郵券目安: ¥
                  {(
                    activeCase.targetCourtPostageHintYen ??
                    selectedCourt?.postageHintYen ??
                    6000
                  ).toLocaleString()}
                  前後
                </div>
                {activeCase.targetCourtJurisdictionMemo && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    管轄メモ: {maskText(activeCase.targetCourtJurisdictionMemo)}
                  </div>
                )}
              </div>

              {courtValidationErr && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                  {courtValidationErr}
                </div>
              )}
              {courtSavedNotice && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
                  {courtSavedNotice}
                </div>
              )}

              {courtEntryMode === 'preset' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <fieldset
                      className={`${BUTTON_GROUP_TRACK.filterStrip} border-0 m-0 p-0 min-w-0`}
                      aria-label="裁判所種別フィルタ"
                    >
                      {COURT_KIND_FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCourtKindFilter(opt.id)}
                          className={BUTTON_ROLE_CLASS.filterToggleItem(courtKindFilter === opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </fieldset>
                    <select
                      aria-label="都道府県で絞り込み"
                      value={courtPrefectureFilter}
                      onChange={(e) => setCourtPrefectureFilter(e.target.value)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="">全都道府県（47）</option>
                      {courtPrefectures.map((pref) => (
                        <option key={pref} value={pref}>
                          {pref}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    aria-label="裁判所プリセット検索"
                    value={courtQuery}
                    onChange={(e) => setCourtQuery(e.target.value)}
                    placeholder="都道府県・市区町村・裁判所名で検索（例：東京、立川、大阪地裁、那覇）"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="管轄確認メモ（プリセット選択時に同時保存）"
                    value={courtJurisdictionMemo}
                    onChange={(e) => setCourtJurisdictionMemo(e.target.value)}
                    placeholder="管轄確認メモ（任意：相手方住所地・義務履行地・合意管轄など）"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <div className="text-[11px] text-slate-500">
                    該当 {courtMatches.length}{' '}
                    件（先頭120件まで表示・キーワードや都道府県で絞り込み可）
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto text-xs">
                    {courtMatches.length === 0 ? (
                      <div className="py-3 text-slate-500">
                        該当するプリセットがありません。「手入力補正」タブから任意の裁判所名と予納郵券目安を登録できます。
                      </div>
                    ) : (
                      courtMatches.slice(0, 120).map((c) => (
                        <div
                          key={`${c.kind}-${c.prefecture}-${c.name}`}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold">
                              {c.name}
                              <span className="ml-2 text-[10px] font-normal text-slate-500">
                                {COURT_KIND_LABELS[c.kind]}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {c.prefecture} · 予納郵券目安: {c.postageHintYen.toLocaleString()}
                              円前後
                            </div>
                            {c.municipalityKeywords.length > 0 && (
                              <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                                主な管轄キーワード: {c.municipalityKeywords.slice(0, 5).join('・')}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleSelectCourtPreset(c.name)}
                              className="min-h-[44px] px-3 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              選択
                            </button>
                            <a
                              href={c.officialLookupUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${c.name} 公式ページ`}
                              className="min-h-[44px] min-w-[44px] rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveManualCourt} className="space-y-2.5 text-xs">
                  <div>
                    <label htmlFor="manual-court-name" className="block text-[11px] text-slate-500">
                      裁判所名（必須・例：立川簡易裁判所）
                    </label>
                    <input
                      id="manual-court-name"
                      type="text"
                      required
                      value={manualCourtName}
                      onChange={(e) => setManualCourtName(e.target.value)}
                      placeholder="例：立川簡易裁判所"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="manual-court-prefecture"
                        className="block text-[11px] text-slate-500"
                      >
                        都道府県（任意）
                      </label>
                      <input
                        id="manual-court-prefecture"
                        type="text"
                        value={manualCourtPrefecture}
                        onChange={(e) => setManualCourtPrefecture(e.target.value)}
                        placeholder="例：東京都"
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-court-postage"
                        className="block text-[11px] text-slate-500"
                      >
                        予納郵券目安（円）
                      </label>
                      <input
                        id="manual-court-postage"
                        type="number"
                        min={0}
                        max={100000}
                        step={1}
                        value={manualPostageYen}
                        onChange={(e) => setManualPostageYen(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="manual-court-memo" className="block text-[11px] text-slate-500">
                      管轄確認メモ（任意）
                    </label>
                    <input
                      id="manual-court-memo"
                      type="text"
                      value={courtJurisdictionMemo}
                      onChange={(e) => setCourtJurisdictionMemo(e.target.value)}
                      placeholder="例：被告住所地管轄（2026年窓口確認・切手内訳確認済）"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
                  >
                    手入力補正を保存
                  </button>
                </form>
              )}
            </div>
          </details>
        </div>
      )}

      {/* Sub-View 4: Hearing Cheat Sheet, Original Bring-in Checklist & Enforcement Memo */}
      {outputSubTab === 'hearing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>期日持参カンペ ＆ 強制執行準備メモ</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(
                    `# 期日持参カンペ & 強制執行準備メモ\n\n## 口頭弁論・和解協議要点\n${applyOutMask(activeCase.hearingCheatSheet || '（未記入）')}\n\n## 強制執行準備メモ\n${applyOutMask(activeCase.enforcementMemo || '（未記入）')}\n`,
                    'shokoban_hearing_and_enforcement_memo.md',
                    'text/markdown;charset=utf-8',
                  )
                }
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                メモをDL
              </button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-[11px] font-medium text-slate-500">
                口頭弁論・和解協議の要点メモ（フォーカスを外すと自動保存）
              </span>
              <textarea
                rows={6}
                value={hearingCheatSheetDraft}
                onChange={(e) => setHearingCheatSheetDraft(e.target.value)}
                onBlur={() => void updateCaseMeta({ hearingCheatSheet: hearingCheatSheetDraft })}
                placeholder="口頭弁論・和解協議の要点メモ（フォーカスを外すと暗号化自動保存）..."
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[11px] font-medium text-slate-500">
                強制執行準備メモ（勤務先・取引銀行支店・財産開示メモ）
              </span>
              <textarea
                rows={6}
                value={enforcementMemoDraft}
                onChange={(e) => setEnforcementMemoDraft(e.target.value)}
                onBlur={() => void updateCaseMeta({ enforcementMemo: enforcementMemoDraft })}
                placeholder="強制執行準備メモ（相手方勤務先・取引銀行支店名・財産開示手続メモ）..."
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </label>
          </section>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              期日持参原本・提出前チェックリスト
            </div>
            <div className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <div>□ 契約書・領収書・通帳・撮影端末の一次データなど全書証の「原本」</div>
              <div>□ 正本（裁判所用）・副本（相手方人数分）・控え（自分用）</div>
              <div>
                □ 収入印紙（目安 ¥{dynamicStampFeeYen.toLocaleString()}）・予納郵便切手（目安 ¥
                {(
                  activeCase.targetCourtPostageHintYen ??
                  selectedCourt?.postageHintYen ??
                  6000
                ).toLocaleString()}
                前後）
              </div>
            </div>
            {assignedExhibits.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  持参対象の原本証跡（{assignedExhibits.length}件）
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {assignedExhibits.map((ex) => (
                    <div key={ex.evidenceId} className="py-1.5 text-[11px]">
                      <span className="font-bold text-red-700 dark:text-red-400 mr-1.5">
                        {ex.displayLabel}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400 mr-1.5">
                        [{ex.evidenceId}]
                      </span>
                      <span>{applyOutMask(ex.title)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="text-[10px] text-slate-500 pt-1">
              ※
              管轄裁判所の最終確認・予納郵券内訳・法的判断は裁判所公式サイトおよび弁護士へご確認ください（弁護士法72条に基づく免責）。
            </div>
          </div>
        </div>
      )}

      {/* Sub-View 3: Scoped E2EE Lawyer Share Center + Face-to-Face Presentation + Guest Share Viewer */}
      {outputSubTab === 'share' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Share2 className="w-4 h-4 text-brand dark:text-sky-400" />
              <span>
                弁護士・相談先向け スコープ限定E2EE共有（単体復号HTML / 暗号化ZIP /
                URLフラグメント鍵）
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPresentMode(true)}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <MonitorPlay className="w-4 h-4" /> 対面相談プレゼン
              </button>
              {onOpenGuestShare && (
                <button
                  type="button"
                  onClick={onOpenGuestShare}
                  className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" /> 共有パックを復号する
                </button>
              )}
            </div>
          </div>

          {shareErr && (
            <div className="p-3 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
              {shareErr}
            </div>
          )}

          {shareMode === 'firestore-link' && onlineShareBlockedByMode && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
              現在の運用モード（{header?.operationMode}
              ）ではオンライン共有リンクは使用できません。「オフライン暗号化HTML /
              ZIP出力」をご利用いただくか、設定画面で Mode C-1 / C-2 へ切り替えてください。
            </div>
          )}

          <section aria-label="限定共有パッケージ作成" className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4">
                <label htmlFor="share-title" className="block text-[11px] text-slate-500 mb-1">
                  共有パッケージ名
                </label>
                <input
                  id="share-title"
                  type="text"
                  value={shareTitle}
                  onChange={(e) => setShareTitle(e.target.value)}
                  placeholder="例：初回弁護士相談用まとめ"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="share-mode" className="block text-[11px] text-slate-500 mb-1">
                  共有方式
                </label>
                <select
                  id="share-mode"
                  value={shareMode}
                  onChange={(e) =>
                    setShareMode(parseOneOf(e.target.value, SHARE_MODE_OPTIONS, 'offline-html'))
                  }
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {[
                    ...SHARE_PACKAGE_FORMAT_CATALOG.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                      disabled: false,
                    })),
                    {
                      value: 'firestore-link' as const,
                      label: `オンライン限定リンク（#key= フラグメント鍵）${
                        onlineShareBlockedByMode
                          ? '［Mode C-1/C-2限定］'
                          : !firebaseUser
                            ? '［要サインイン］'
                            : ''
                      }`,
                      disabled: onlineShareBlockedByMode || !firebaseUser,
                    },
                  ].map((opt) => (
                    <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="share-perm" className="block text-[11px] text-slate-500 mb-1">
                  権限
                </label>
                <select
                  id="share-perm"
                  value={sharePerm}
                  onChange={(e) =>
                    setSharePerm(parseOneOf(e.target.value, SHARE_PERM_OPTIONS, 'view-only'))
                  }
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {SHARE_ACCESS_MODE_CATALOG.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label htmlFor="share-max-views" className="block text-[11px] text-slate-500 mb-1">
                  回数上限
                </label>
                <input
                  id="share-max-views"
                  type="number"
                  min={1}
                  max={100}
                  value={shareMaxViews}
                  onChange={(e) => setShareMaxViews(Number(e.target.value))}
                  className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={Boolean(scopedShareGuard && !scopedShareGuard.allowed)}
                  onClick={() => void handleCreateShare()}
                  title={
                    scopedShareGuard && !scopedShareGuard.allowed
                      ? scopedShareGuard.reason
                      : undefined
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" /> 共有を生成
                </button>
              </div>
            </div>
            {scopedShareGuard && !scopedShareGuard.allowed && (
              <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-100">
                <strong className="font-bold">この条件では共有を生成できません：</strong>
                {scopedShareGuard.reason}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <MaskedSecretInput
                value={sharePasscode}
                onChange={setSharePasscode}
                placeholder="追加パスコード（任意・別経路で相手方へ伝達推奨）"
              />
              <input
                type="text"
                value={shareWatermark}
                onChange={(e) => setShareWatermark(e.target.value)}
                placeholder="画面透かし（ウォーターマーク）文言（例：○○法律事務所相談限定）"
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            {/* REQ-077: Attachment selection & capacity budget */}
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="share-attach-mode"
                    className="font-semibold text-slate-700 dark:text-slate-200"
                  >
                    証跡バイナリ添付（黒塗り設定済みの画像・PDFは自動焼込後に暗号化）
                  </label>
                  <select
                    id="share-attach-mode"
                    value={shareAttachMode}
                    onChange={(e) =>
                      setShareAttachMode(
                        parseOneOf(e.target.value, SHARE_ATTACH_MODE_OPTIONS, 'all-safe'),
                      )
                    }
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    {SHARE_ATTACHMENT_MODE_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value === 'all-safe'
                          ? `${opt.label} (${shareSafeEvidences.length}件)`
                          : opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div
                  className={`font-mono text-[11px] ${
                    estimatedShareAttachmentBytes > shareMaxBudgetBytes
                      ? 'text-red-700 dark:text-red-400 font-bold'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  推定添付サイズ: {Math.ceil(estimatedShareAttachmentBytes / 1024).toLocaleString()}{' '}
                  KiB / 上限 {Math.floor(shareMaxBudgetBytes / 1024).toLocaleString()} KiB（
                  {shareMode === 'firestore-link' ? 'オンライン共有' : 'オフライン共有'}）
                </div>
              </div>

              {estimatedShareAttachmentBytes > shareMaxBudgetBytes && (
                <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                  選択中の証跡合計が共有上限を超えています。オフライン暗号化HTML/ZIPへ切り替えるか、添付対象を絞り込んでください。
                </div>
              )}

              {shareAttachMode === 'selected' && (
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
                  {shareSafeEvidences.length === 0 ? (
                    <div className="p-2.5 text-[11px] text-slate-500">
                      添付可能な形式（PNG / JPEG / WebP / PDF / テキスト）の証跡がありません。
                    </div>
                  ) : (
                    shareSafeEvidences.map((ev) => {
                      const checked = shareSelectedEvidenceIds.includes(ev.id);
                      return (
                        <label
                          key={ev.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setShareSelectedEvidenceIds((prev) =>
                                  e.target.checked
                                    ? [...prev, ev.id]
                                    : prev.filter((id) => id !== ev.id),
                                )
                              }
                            />
                            <HumanFirstEntityTitle
                              title={applyOutMask(ev.title)}
                              kindLabel="原本証跡"
                              entityId={ev.id}
                              displayMode="compact"
                              showSubtleId={true}
                            />
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            {Math.ceil(ev.sizeBytes / 1024)} KiB
                            {ev.recipe.redactions.length > 0
                              ? ` · 黒塗り${ev.recipe.redactions.length}件焼込`
                              : ''}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </section>

          {latestShare?.shareUrlWithFragment && (
            <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-1.5 text-xs">
              <div className="font-semibold">
                {latestShare.shareUrlWithFragment.startsWith('http')
                  ? '共有URL（#key= 以降はサーバーへ送信されません。パスコード設定時は必ず別経路で伝えてください）'
                  : 'オフライン共有復号鍵（HTML/ZIPファイルとは別経路で相手方へ伝達してください・再表示不可）'}
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 p-2 rounded bg-white dark:bg-slate-900 font-mono text-[11px] break-all">
                  {latestShare.shareUrlWithFragment}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    const shareUrl = latestShare.shareUrlWithFragment;
                    if (shareUrl) {
                      void safeCopyToClipboard(shareUrl);
                    }
                  }}
                  className="min-h-[44px] px-3 rounded-lg bg-brand text-white flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" /> コピー
                </button>
              </div>
            </div>
          )}

          {activeCase.shares.length > 0 && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {activeCase.shares.map((s) => (
                <div key={s.shareId} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-brand dark:text-sky-300">{s.shareId}</span> ·{' '}
                    {maskText(s.title)} · 期限 {s.expiresAtIso.slice(0, 10)} ·{' '}
                    {s.revoked ? '失効済み' : '有効'}
                  </div>
                  {!s.revoked && (
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirmation({
                          title: `共有 ${s.shareId} を即時失効しますか？`,
                          description:
                            '失効後、相手方はこのオンライン共有リンクから暗号化データを閲覧できなくなります。',
                          confirmLabel: '即時失効する',
                          tone: 'danger',
                          onConfirm: () => revokeScopedShare(s.shareId),
                        })
                      }
                      className="min-h-[44px] px-3 rounded-lg border border-red-300 text-red-700 dark:text-red-300 flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" /> 失効
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Face-to-Face Presentation Mode Overlay with Live Pseudonym & Instant Lock */}
      {presentMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="対面相談プレゼン"
          data-testid="face-to-face-overlay"
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setPresentRevealPromptOpen(false);
              setPresentMode(false);
            }
          }}
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundModal }}
          className="fixed inset-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-6 sm:p-10 overflow-y-auto outline-none"
        >
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-xs font-mono text-sky-700 dark:text-sky-400">
                  FACE-TO-FACE PRESENTATION MODE · {position.toUpperCase()}
                </div>
                <h2 className="text-2xl font-bold mt-1">
                  {livePseudonymMode ? `事案 [${activeCase.id}]` : applyOutMask(activeCase.title)}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePresentationTogglePseudonym}
                  className={`min-h-[44px] px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                    livePseudonymMode
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {livePseudonymMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span>
                    {livePseudonymMode
                      ? 'ライブ仮名 ON（実名復帰は要認証）'
                      : '実名表示（クリックで仮名保護）'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresentRevealPromptOpen(false);
                    setPresentMode(false);
                    lockVaultNow();
                  }}
                  className="min-h-[44px] px-3.5 rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-200 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Lock className="w-4 h-4" /> 即時ロック
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresentRevealPromptOpen(false);
                    setPresentMode(false);
                  }}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" /> 終了
                </button>
              </div>
            </div>

            {presentRevealPromptOpen && livePseudonymMode && (
              <form
                onSubmit={(e) => void handleConfirmPresentationRevealRealNames(e)}
                className="p-4 rounded-xl border border-amber-500/60 bg-white dark:bg-slate-900 space-y-3"
              >
                <div className="text-sm font-bold text-amber-700 dark:text-amber-300">
                  実名表示へ戻すにはマスターパスフレーズ確認が必要です
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  対面画面共有中の誤操作による実名露出を防ぐため、再認証ポリシーに従い本人確認を行います。
                </p>
                {presentPassError && (
                  <div className="text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {presentPassError}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={presentPassphrase}
                    onChange={(e) => setPresentPassphrase(e.target.value)}
                    placeholder="マスターパスフレーズを入力"
                    className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={presentPassBusy}
                    className="min-h-[44px] px-4 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 disabled:opacity-60"
                  >
                    {presentPassBusy ? '検証中…' : '認証して実名表示'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPresentRevealPromptOpen(false);
                      setPresentPassphrase('');
                      setPresentPassError(null);
                    }}
                    className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                  >
                    キャンセル
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-4">
              <h3 className="text-sm font-bold text-slate-600 dark:text-slate-400">
                主要証跡（{assignedExhibits.length}件）
              </h3>
              {assignedExhibits.map((ex) => (
                <div
                  key={ex.evidenceId}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <div className="text-lg font-bold text-sky-700 dark:text-sky-300">
                    {ex.displayLabel} —{' '}
                    {livePseudonymMode ? maskText(ex.title) : applyOutMask(ex.title)}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                    {ex.evidenceId} · SHA-256: {ex.sha256.slice(0, 24)}… · {ex.processingSummary}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
