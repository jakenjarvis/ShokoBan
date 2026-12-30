import {
  ArrowLeftRight,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  History,
  MessageSquarePlus,
  RotateCcw,
  ScanText,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { base64Codec } from '../domain/common/base64';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  ChatDiffResult,
  ChatPlatform,
  EntityPrefix,
  PseudonymRule as LegacyPseudonymRule,
  PresentationRecipe,
} from '../domain/contracts';
import { markdownCanvasDiffEngine } from '../domain/document/markdownCanvasDiffEngine';
import type {
  CanvasDiffHunk,
  HunkDecision,
} from '../domain/document/markdownCanvasDiffEngine.contract';
import { redactionRecipeEngine } from '../domain/evidence/redactionRecipeEngine';
import type { NonDestructiveRecipe } from '../domain/evidence/redactionRecipeEngine.contract';
import { unifiedIdAndBacklinkEngine } from '../domain/identity/unifiedIdAndBacklinkEngine';
import type { SubAnchorSpec } from '../domain/identity/unifiedIdAndBacklinkEngine.contract';
import { liveLeakGuardPolicy } from '../domain/privacy/liveLeakGuardPolicy';
import { pseudonymMappingEngine } from '../domain/privacy/pseudonymMappingEngine';
import type { PseudonymRule as D19PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import type { WorkspaceSubTabId } from '../domain/search/vaultSearchIndexEngine.contract';
import type { CanvasConversationTurn } from '../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import type { TrashableEntityKind } from '../orchestrators/caseWorkspaceOrchestrator.contract';
import type { EvidenceRecord } from '../store/contracts';
import {
  type ByoAiInlineImageInput,
  type ByoAiProfile,
  createB08ByoAiClient,
  defaultBrowserOcrAndPdfInspectAdapter,
  defaultByoAiClient,
  MAX_BYO_AI_INLINE_IMAGE_BYTES,
  type OcrExtractedBlock,
  officePreviewAdapter,
  type RegisteredAiProfile,
} from '../store/runtime/uiAdapterBridge';
import { useVault } from '../store/vaultStore';
import { BacklinkInspectorPanel } from './BacklinkInspectorPanel';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import {
  CHAT_PLATFORM_OPTIONS,
  ENTITY_PREFIX_OPTIONS,
  EVIDENCE_CATEGORY_OPTIONS,
  EVIDENCE_LAYOUT_OPTIONS,
  parseOneOf,
  SUB_ANCHOR_KIND_OPTIONS,
  TEXT_IMAGE_DISPLAY_MODE_OPTIONS,
} from './ui/enumSelectParsers';
import {
  BYO_STORAGE_PRIORITY_CATALOG,
  CHAT_IMPORT_SOURCE_CATALOG,
  OCR_PDF_MODE_CATALOG,
  PINPOINT_LOCATOR_KIND_CATALOG,
  SPREAD_LAYOUT_MODE_CATALOG,
} from './ui/selectCatalogs';

const FLOW_POLICY = createWorkspaceFlowAndWindowPolicy();
const b08OcrAiClient = createB08ByoAiClient();
const DEFAULT_PDF_PREVIEW_DPI = 150;
const DEFAULT_AUDIO_RANGE_WINDOW_SEC = 10;

function mapRegisteredProfileToB08(profile: RegisteredAiProfile): ByoAiProfile | null {
  if (profile.kind === 'browser-local-rules') {
    return null;
  }
  if (profile.kind === 'local-openai') {
    const isNativeOllama = profile.baseUrl.includes('11434') && !profile.baseUrl.includes('/v1');
    return {
      profileId: profile.id,
      transport: 'browser-direct-local',
      provider: isNativeOllama ? 'ollama-local' : 'openai-compatible',
      endpointUrl: profile.baseUrl,
      model: profile.model,
      apiKey: profile.apiKey,
    };
  }
  return {
    profileId: profile.id,
    transport: 'cloud-direct',
    provider: 'openai-compatible',
    endpointUrl: profile.baseUrl,
    model: profile.model,
    apiKey: profile.apiKey ?? '',
  };
}

function mapLegacyRulesToD19(rules: readonly LegacyPseudonymRule[]): readonly D19PseudonymRule[] {
  return rules.map((rule) => ({
    id: rule.id,
    sourceText: rule.realValue,
    replacementText: rule.aliasValue,
    category: rule.category === 'bank' ? 'bank-account' : rule.category,
    scope: rule.scope,
  }));
}

function formatSecondsToMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildSubAnchorSpecFromInput(
  anchorType: SubAnchorKind,
  rawInput: string,
): SubAnchorSpec | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (anchorType === 'page') {
    const cleaned = trimmed.replace(/^#?p?/i, '');
    if (!/^\d+$/.test(cleaned)) return null;
    const pageNumber = Number.parseInt(cleaned, 10);
    return pageNumber >= 1 ? { kind: 'pdf-page', pageNumber } : null;
  }

  if (anchorType === 'time') {
    const cleaned = trimmed.replace(/^@/, '');
    const match = cleaned.match(/^(\d{1,3}):([0-5]\d)-(\d{1,3}):([0-5]\d)$/);
    if (!match) return null;
    const startSeconds = Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
    const endSeconds = Number.parseInt(match[3], 10) * 60 + Number.parseInt(match[4], 10);
    if (endSeconds <= startSeconds) return null;
    return { kind: 'audio-range', startSeconds, endSeconds };
  }

  if (anchorType === 'row') {
    const cleaned = trimmed.replace(/^#?(?:row)?/i, '');
    if (!/^\d+$/.test(cleaned)) return null;
    const rowNumber = Number.parseInt(cleaned, 10);
    return rowNumber >= 1 ? { kind: 'passbook-row', rowNumber } : null;
  }

  if (anchorType === 'clause') {
    const cleaned = trimmed.replace(/^#?(?:clause)?/i, '').trim();
    return cleaned.length > 0 ? { kind: 'clause', clauseNumber: cleaned } : null;
  }

  if (anchorType === 'version') {
    const cleaned = trimmed.replace(/^#?v?/i, '');
    if (!/^\d+$/.test(cleaned)) return null;
    const version = Number.parseInt(cleaned, 10);
    return version >= 1 ? { kind: 'doc-version', version } : null;
  }

  if (anchorType === 'law-art') {
    const cleaned = trimmed.replace(/^#?(?:art)?/i, '');
    const match = cleaned.match(/^(\d+(?:-\d+)?)(?:-p(\d+))?$/i);
    if (!match) return null;
    const paragraphNum = match[2] ? Number.parseInt(match[2], 10) : undefined;
    return { kind: 'law-article', articleNum: match[1], paragraphNum };
  }

  const headingSlug = trimmed.replace(/^#/, '').trim();
  return headingSlug.length > 0 ? { kind: 'heading', headingSlug } : null;
}

const EVIDENCE_CATEGORIES: readonly {
  readonly id: EvidenceRecord['category'];
  readonly label: string;
}[] = [
  { id: 'unset', label: '未分類（あとで設定・AI提案可）' },
  { id: 'contract', label: '契約書・合意書' },
  { id: 'bank-passbook', label: '通帳・振込明細' },
  { id: 'receipt-invoice', label: '領収書・請求書・見積書' },
  { id: 'chat-export', label: 'チャット・メール履歴' },
  { id: 'sns-web', label: 'SNS投稿・Web画面保存' },
  { id: 'call-log', label: '通話履歴・着信記録' },
  { id: 'audio', label: '録音データ' },
  { id: 'photo-video', label: '写真・動画・現場記録' },
  { id: 'notice', label: '内容証明・通知書' },
  { id: 'medical-certificate', label: '診断書・医療記録' },
  { id: 'work-record', label: '勤怠・給与・業務記録' },
  { id: 'official-certificate', label: '公的証明書・登記・戸籍' },
  { id: 'memo-diary', label: 'メモ・日記・手記' },
  { id: 'other', label: 'その他資料' },
];

type SubAnchorKind = 'page' | 'time' | 'row' | 'heading' | 'version' | 'clause' | 'law-art';

function mapRecipeToD08(recipe: PresentationRecipe): NonDestructiveRecipe {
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
      id: `red-${idx + 1}`,
      pageNumber: r.page,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      reason: r.reason,
      basisLawIds: r.basisLawIds,
    })),
    highlights: recipe.highlights.map((h, idx) => ({
      id: `hl-${idx + 1}`,
      pageNumber: h.page,
      x: h.x,
      y: h.y,
      width: h.width,
      height: h.height,
      label: h.label,
    })),
    arrows: (recipe.arrows ?? []).map((a, idx) => ({
      id: a.id || `arr-${idx + 1}`,
      pageNumber: a.page,
      x1: a.x1,
      y1: a.y1,
      x2: a.x2,
      y2: a.y2,
      colorHex: a.colorHex,
      label: a.label,
    })),
    annotations: (recipe.annotations ?? []).map((n, idx) => ({
      id: n.id || `note-${idx + 1}`,
      pageNumber: n.page,
      x: n.x,
      y: n.y,
      text: n.text,
      colorHex: n.colorHex,
    })),
  };
}

const LAYOUT_MODE_DESCRIPTIONS: Readonly<Record<PresentationRecipe['layoutMode'], string>> = {
  'raw-a4-sequential': '原本ページを無加工A4連番でそのまま配置します（裁判提出の標準推奨）。',
  'a3-keep': '見開き契約書や図面をA3結合レイアウトとして保持します（印刷時はA3見開き／縮小設定）。',
  'a4-split': 'A3見開き等をA4単位へ自動分割し、枝番（第N号証の1, 2…）と連動して提出します。',
  'reference-stitch-with-warning':
    '複数スクリーンショット等を参考資料として連結配置します（証拠説明書へ加工理由の明記が必要）。',
};

const ALL_TEN_ID_CATEGORIES: readonly { readonly code: EntityPrefix; readonly label: string }[] = [
  { code: 'E', label: 'E- 原本証跡' },
  { code: 'DOC', label: 'DOC- 作成文書' },
  { code: 'MSG', label: 'MSG- チャット発言' },
  { code: 'AGR', label: 'AGR- 契約・合意' },
  { code: 'TX', label: 'TX- 金銭取引' },
  { code: 'EVT', label: 'EVT- 時系列出来事' },
  { code: 'CLM', label: 'CLM- 請求・計算' },
  { code: 'ACT', label: 'ACT- 人物・法人' },
  { code: 'LAW', label: 'LAW- 法令条文' },
  { code: 'DDL', label: 'DDL- 法的期限' },
];

const SUB_ANCHOR_PRESETS: readonly { readonly value: string; readonly label: string }[] = [
  { value: '', label: 'サブアンカーなし' },
  { value: '#p1', label: 'ページ (#p1)' },
  { value: '@00:00-00:30', label: '録音時刻 (@00:00-00:30)' },
  { value: '#row1', label: '通帳・表の行 (#row1)' },
  { value: '#見出し', label: '見出し (#見出し)' },
  { value: 'v1', label: '版番号 (v1)' },
  { value: '#clause1', label: '契約条項 (#clause1)' },
  { value: '#art1-p1', label: '法令条項 (#art1-p1)' },
];

const CHAT_TIMEZONE_OPTIONS: readonly { readonly offsetMinutes: number; readonly label: string }[] =
  [
    { offsetMinutes: 540, label: 'UTC+09:00 (JST / 日本標準時)' },
    { offsetMinutes: 0, label: 'UTC+00:00 (UTC / GMT)' },
    { offsetMinutes: 480, label: 'UTC+08:00 (CST / SGT / HKT)' },
    { offsetMinutes: 600, label: 'UTC+10:00 (AEST)' },
    { offsetMinutes: 60, label: 'UTC+01:00 (CET)' },
    { offsetMinutes: -300, label: 'UTC-05:00 (EST)' },
    { offsetMinutes: -480, label: 'UTC-08:00 (PST)' },
  ];

function deriveGoogleDocsPdfExportUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const match = rawUrl.match(
    /^https:\/\/docs\.google\.com\/(document|spreadsheets)\/d\/([a-zA-Z0-9_-]+)/,
  );
  if (!match) return null;
  return `https://docs.google.com/${match[1]}/d/${match[2]}/export?format=pdf`;
}

function renderInlineCitations(text: string, lineKey: string): React.ReactNode[] {
  const parts = text.split(/(\[[A-Z]+-[A-Za-z0-9_:@#-]+\])/g);
  const nodes: React.ReactNode[] = [];
  let partSeq = 0;
  for (const part of parts) {
    partSeq += 1;
    const partKey = `${lineKey}_seg${partSeq}_${part.slice(0, 12)}`;
    if (/^\[[A-Z]+-[A-Za-z0-9_:@#-]+\]$/.test(part)) {
      nodes.push(
        <code
          key={partKey}
          className="px-1 py-0.5 mx-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-brand dark:text-sky-300 font-mono text-[11px] border border-sky-200 dark:border-sky-800"
        >
          {part}
        </code>,
      );
    } else {
      nodes.push(<span key={partKey}>{part}</span>);
    }
  }
  return nodes;
}

const SafeMarkdownPreview: React.FC<{
  readonly content: string;
  readonly maskText: (raw: string) => string;
}> = ({ content, maskText }) => {
  const masked = maskText(content);
  const lines = masked.split('\n');
  const blocks: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let listItems: { readonly itemKey: string; readonly text: string }[] = [];
  let seq = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    seq += 1;
    const ulKey = `ul_${seq}`;
    const snapshot = listItems;
    blocks.push(
      <ul key={ulKey} className="list-disc pl-5 space-y-1 text-xs leading-relaxed">
        {snapshot.map((entry) => (
          <li key={entry.itemKey}>{renderInlineCitations(entry.text, entry.itemKey)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    seq += 1;
    const lineId = `blk_${seq}`;
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      flushList();
      if (inCodeBlock) {
        blocks.push(
          <pre
            key={`code_${lineId}`}
            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap"
          >
            {codeLines.join('\n')}
          </pre>,
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listItems.push({ itemKey: `li_${lineId}`, text: trimmed.slice(2) });
      continue;
    }
    flushList();
    if (!trimmed) continue;
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h3
          key={`h3_${lineId}`}
          className="text-xs font-bold text-slate-900 dark:text-slate-100 pt-1"
        >
          {renderInlineCitations(trimmed.slice(4), `h3_${lineId}`)}
        </h3>,
      );
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h2
          key={`h2_${lineId}`}
          className="text-sm font-bold text-brand dark:text-sky-300 pt-2 border-b border-slate-200 dark:border-slate-800 pb-0.5"
        >
          {renderInlineCitations(trimmed.slice(3), `h2_${lineId}`)}
        </h2>,
      );
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h1
          key={`h1_${lineId}`}
          className="text-base font-bold text-slate-950 dark:text-white pb-1"
        >
          {renderInlineCitations(trimmed.slice(2), `h1_${lineId}`)}
        </h1>,
      );
      continue;
    }
    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`bq_${lineId}`}
          className="pl-3 py-1 border-l-2 border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400"
        >
          {renderInlineCitations(trimmed.slice(2), `bq_${lineId}`)}
        </blockquote>,
      );
      continue;
    }
    blocks.push(
      <p key={`p_${lineId}`} className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
        {renderInlineCitations(rawLine, `p_${lineId}`)}
      </p>,
    );
  }

  flushList();
  if (inCodeBlock && codeLines.length > 0) {
    blocks.push(
      <pre
        key="code_tail"
        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap"
      >
        {codeLines.join('\n')}
      </pre>,
    );
  }

  return (
    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 space-y-2 max-h-[340px] overflow-y-auto">
      {blocks.length === 0 ? <p className="text-xs text-slate-400">（本文が空です）</p> : blocks}
    </div>
  );
};

const TRASH_ENTITY_KIND_LABELS: Readonly<Record<TrashableEntityKind, string>> = {
  evidence: '証跡原本 (E-)',
  document: '作成文書 (DOC-)',
  event: '時系列 (EVT-)',
  context: '背景事情 (CTX-)',
  actor: '人物・組織 (ACT-)',
  agreement: '契約・約定 (AGR-)',
  transaction: '金銭取引 (TX-)',
  claim: '主張・争点 (CLM-)',
  deadline: '法的期限 (DDL-)',
  law: '法令 (LAW-)',
};

const TRASH_ENTITY_KIND_ORDER: readonly TrashableEntityKind[] = [
  'evidence',
  'document',
  'event',
  'actor',
  'agreement',
  'transaction',
  'claim',
  'deadline',
  'law',
];

export interface EvidenceWorkspaceViewProps {
  readonly focusedEntityId?: string | null;
  readonly focusedSubTab?: WorkspaceSubTabId | null;
  readonly focusSeq?: number;
  readonly onJumpToGraph?: (refId: string) => void;
}

export const EvidenceWorkspaceView: React.FC<EvidenceWorkspaceViewProps> = ({
  focusedEntityId,
  focusedSubTab,
  focusSeq,
  onJumpToGraph,
}) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    mergedPseudonymRules,
    maskText,
    runTrackedTask,
    requestConfirmation,
    ingestEvidenceFile,
    updateEvidenceRecipe,
    addSubAnchorToEvidence,
    getDecryptedEvidenceBytes,
    toggleSoftDeleteEvidence,
    listCaseTrashItems,
    transitionEntityTrashState,
    createWorkingDoc,
    updateWorkingDocContent,
    rollbackWorkingDocVersion,
    importOfficeWorkingDoc,
    checkoutOfficeDoc,
    checkinOfficeDoc,
    captureGoogleDocPdfSnapshot,
    promoteDocToImmutableEvidence,
    importChatLog,
    linkChatSenderToActor,
    migrateAssetBidirectional,
    setCasePreferredStorageProvider,
    createDocumentFromGlobalTemplate,
    convertWorkingDocToGlobalTemplate,
    getCurrentEpochMs,
    getCurrentIso,
  } = useVault();

  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateSanitizePii, setTemplateSanitizePii] = useState(true);
  const [templateResidualWarnings, setTemplateResidualWarnings] = useState<
    readonly { readonly kind: string; readonly maskedPreview: string }[]
  >([]);

  const { openWindow } = useModelessWindows();
  const [subTab, setSubTab] = useState<'originals' | 'canvas' | 'chat' | 'trash'>('originals');
  const [evidenceInspectorTab, setEvidenceInspectorTab] = useState<
    'preview-redact' | 'ocr' | 'anchors-links' | 'manage'
  >('preview-redact');
  const [canvasCreateOpen, setCanvasCreateOpen] = useState(false);
  const [chatImportOpen, setChatImportOpen] = useState(false);
  const [trashFilterKind, setTrashFilterKind] = useState<'all' | TrashableEntityKind>('all');
  const [trashActionMsg, setTrashActionMsg] = useState<string | null>(null);

  // Module 1a: Immutable Evidence Ingestion
  const [ingestFormOpen, setIngestFormOpen] = useState(false);
  const [evFile, setEvFile] = useState<File | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<EvidenceRecord['category']>('contract');
  const [evGroupKey, setEvGroupKey] = useState('');
  const [evOcrText, setEvOcrText] = useState('');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);
  const [anchorType, setAnchorType] = useState<SubAnchorKind>('page');
  const [anchorRef, setAnchorRef] = useState('p1');
  const [anchorNote, setAnchorNote] = useState('');
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const [audioRangeStartSec, setAudioRangeStartSec] = useState<number | null>(null);
  const [audioRangeEndSec, setAudioRangeEndSec] = useState<number | null>(null);
  const [showTrash, setShowTrash] = useState(false);

  // Non-destructive redaction & highlight form (reason required) + 2-pane OCR & visual drag (CHK-E08 / REQ-038 / REQ-040)
  const [redPage, setRedPage] = useState(1);
  const [redX, setRedX] = useState(10);
  const [redY, setRedY] = useState(15);
  const [redW, setRedW] = useState(40);
  const [redH, setRedH] = useState(8);
  const [redReason, setRedReason] = useState('');
  const [redLegalBasisLawId, setRedLegalBasisLawId] = useState('');
  const [redLegalBasisText, setRedLegalBasisText] = useState('');
  const [hlLabel, setHlLabel] = useState('');
  const [arrowX1, setArrowX1] = useState(20);
  const [arrowY1, setArrowY1] = useState(20);
  const [arrowX2, setArrowX2] = useState(50);
  const [arrowY2, setArrowY2] = useState(35);
  const [arrowLabel, setArrowLabel] = useState('');
  const [noteX, setNoteX] = useState(25);
  const [noteY, setNoteY] = useState(25);
  const [noteText, setNoteText] = useState('');
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [previewViewMode, setPreviewViewMode] = useState<'processed' | 'original'>('processed');
  const [dragBox, setDragBox] = useState<{
    readonly startX: number;
    readonly startY: number;
    readonly curX: number;
    readonly curY: number;
  } | null>(null);
  const previewImgWrapRef = useRef<HTMLDivElement | null>(null);
  const [ocrBlocks, setOcrBlocks] = useState<
    readonly (OcrExtractedBlock & { readonly blockId: string })[]
  >([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrAiBusy, setOcrAiBusy] = useState(false);
  const [ocrAiInputMode, setOcrAiInputMode] = useState<
    'text-only' | 'image-and-text' | 'image-only'
  >('text-only');
  const [ocrAiUseRedactedImage, setOcrAiUseRedactedImage] = useState(true);
  const [ocrAiPseudonymize, setOcrAiPseudonymize] = useState(true);
  const [pendingOcrCloudSend, setPendingOcrCloudSend] = useState<{
    readonly destinationUrl: string;
    readonly model: string;
    readonly inputMode: 'text-only' | 'image-and-text' | 'image-only';
    readonly includesImage: boolean;
    readonly imageRedacted: boolean;
    readonly maskedPreview: string;
    readonly residualPiiWarnings: readonly string[];
    readonly pseudonymizeBeforeSend: boolean;
    readonly onApproved: () => Promise<void>;
  } | null>(null);
  const [ocrStatusMsg, setOcrStatusMsg] = useState<string | null>(null);
  const [editedOcrText, setEditedOcrText] = useState('');
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  // Decrypted preview + PDF page-by-page raster preview (REQ-038) + Live Leak Guard #3 shield state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewPdfPageCount, setPreviewPdfPageCount] = useState<number>(1);
  const [pdfPagePreviewUrl, setPdfPagePreviewUrl] = useState<string | null>(null);
  const [pdfPageRenderBusy, setPdfPageRenderBusy] = useState(false);
  const [pdfPageRenderErr, setPdfPageRenderErr] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [shieldTemporarilyRevealed, setShieldTemporarilyRevealed] = useState(false);

  // Module 1b: Google Canvas-style AI Collaborative Markdown Editor (CHK-E04 / E05 / E06)
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [externalDocUrl, setExternalDocUrl] = useState('');
  const [aiInstruction, setAiInstruction] = useState(
    '客観的な事実表現へ整え、感情的表現や憶測語を修正案として提案してください。',
  );
  const [aiPseudonymize, setAiPseudonymize] = useState(true);
  const [aiDraftProposal, setAiDraftProposal] = useState<string | null>(null);
  const [aiBaseSnapshot, setAiBaseSnapshot] = useState<string | null>(null);
  const [aiReviewText, setAiReviewText] = useState<string | null>(null);
  const [aiDiffHunks, setAiDiffHunks] = useState<readonly CanvasDiffHunk[]>([]);
  const [aiHunkDecisions, setAiHunkDecisions] = useState<
    Readonly<Record<string, 'accept' | 'reject'>>
  >({});
  const [canvasHistoryByDoc, setCanvasHistoryByDoc] = useState<
    Readonly<Record<string, readonly CanvasConversationTurn[]>>
  >({});
  const [aiBusy, setAiBusy] = useState(false);
  const [pendingCanvasCloudSend, setPendingCanvasCloudSend] = useState<{
    readonly destinationUrl: string;
    readonly model: string;
    readonly selectionOnly: boolean;
    readonly maskedPreview: string;
    readonly residualPiiWarnings: readonly string[];
    readonly pseudonymizeBeforeSend: boolean;
    readonly onApproved: () => Promise<void>;
  } | null>(null);
  const [versionSummary, setVersionSummary] = useState('');
  const [canvasViewMode, setCanvasViewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [paletteCategory, setPaletteCategory] = useState<EntityPrefix>('E');
  const [paletteSubAnchor, setPaletteSubAnchor] = useState('');
  const [selectedTextRange, setSelectedTextRange] = useState<{
    readonly start: number;
    readonly end: number;
    readonly text: string;
  } | null>(null);
  const canvasTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [officeCheckinSummary, setOfficeCheckinSummary] = useState('');
  const [docActionMsg, setDocActionMsg] = useState<string | null>(null);

  // Module 1c: Multi-Chat Incremental Diff (CHK-E09)
  const [chatPlatform, setChatPlatform] = useState<ChatPlatform>('line');
  const [chatThreadId, setChatThreadId] = useState('thread_main');
  const [chatTzOffset, setChatTzOffset] = useState<number>(540);
  const [chatRawText, setChatRawText] = useState('');
  const [lastChatDiff, setLastChatDiff] = useState<ChatDiffResult | null>(null);
  const [chatImportError, setChatImportError] = useState<string | null>(null);
  const [aliasLinkTarget, setAliasLinkTarget] = useState<Record<string, string>>({});
  const [aliasLinkMsg, setAliasLinkMsg] = useState<string | null>(null);

  const visibleEvidences = useMemo(
    () =>
      (activeCase?.evidences ?? []).filter((e) =>
        showTrash ? Boolean(e.softDeleted) : !e.softDeleted,
      ),
    [activeCase, showTrash],
  );

  const selectedEvidence = useMemo(
    () =>
      activeCase?.evidences.find((e) => e.id === selectedEvidenceId) ?? visibleEvidences[0] ?? null,
    [activeCase, selectedEvidenceId, visibleEvidences],
  );

  // Live Leak Guard #3: reset temporary reveal & OCR editor whenever livePseudonymMode or evidence changes
  const shieldResetKey = `${livePseudonymMode ? 'pseudo' : 'real'}:${selectedEvidence?.id ?? ''}`;
  useEffect(() => {
    if (!shieldResetKey) return;
    setShieldTemporarilyRevealed(false);
    setPreviewText(null);
    setPreviewBytes(null);
    setPreviewPdfPageCount(1);
    setPdfPageRenderErr(null);
    setRedPage(1);
    setAudioRangeStartSec(null);
    setAudioRangeEndSec(null);
    setAnchorError(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPdfPagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPreviewMime('');
    setOcrBlocks([]);
    setOcrStatusMsg(null);
    setDragBox(null);
    setEditedOcrText(selectedEvidence?.ocrText ?? '');
  }, [shieldResetKey, selectedEvidence?.ocrText]);

  // REQ-038: Render selected PDF page into a PNG for visual pointer-drag redaction/highlight editing
  useEffect(() => {
    if (!previewBytes || previewMime !== 'application/pdf') {
      return;
    }
    let cancelled = false;
    const clampedPage = Math.max(1, Math.min(previewPdfPageCount, redPage));
    setPdfPageRenderBusy(true);
    setPdfPageRenderErr(null);
    void defaultBrowserOcrAndPdfInspectAdapter
      .renderPdfPagePreview({
        pdfBytes: previewBytes,
        pageNumber: clampedPage,
        dpi: DEFAULT_PDF_PREVIEW_DPI,
      })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setPdfPageRenderErr(res.error.message);
          setPdfPagePreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          return;
        }
        const pngCopy = new Uint8Array(res.value.pngBytes.byteLength);
        pngCopy.set(res.value.pngBytes);
        const nextUrl = URL.createObjectURL(new Blob([pngCopy], { type: 'image/png' }));
        setPdfPagePreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      })
      .finally(() => {
        if (!cancelled) {
          setPdfPageRenderBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [previewBytes, previewMime, previewPdfPageCount, redPage]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (pdfPagePreviewUrl) URL.revokeObjectURL(pdfPagePreviewUrl);
    };
  }, [pdfPagePreviewUrl]);

  // Sync selection when jumping from Node Graph
  useEffect(() => {
    if (!focusedEntityId) return;
    if (focusedEntityId.startsWith('E-')) {
      setSubTab('originals');
      setSelectedEvidenceId(focusedEntityId);
    } else if (focusedEntityId.startsWith('DOC-')) {
      setSubTab('canvas');
      setSelectedDocId(focusedEntityId);
    } else if (focusedEntityId.startsWith('MSG-')) {
      setSubTab('chat');
    }
  }, [focusedEntityId]);

  const computeEvidenceBacklinks = useCallback(
    (targetId: string): { fromId: string; kind: string; summary: string }[] => {
      if (!activeCase) return [];
      const hits: { fromId: string; kind: string; summary: string }[] = [];
      const extractCanonicalBaseIds = (text: string): readonly string[] => {
        const matches = text.match(
          /\b(?:E|DOC|MSG|AGR|TX|EVT|CLM|ACT|LAW|DDL)-[A-Za-z0-9_-]+(?:[#@][^\s\]）)]+)?/g,
        );
        if (!matches) return [];
        const baseIds: string[] = [];
        for (const token of matches) {
          const parsed = unifiedIdAndBacklinkEngine.parseReference(token);
          if (parsed.ok) baseIds.push(parsed.value.baseId);
        }
        return baseIds;
      };
      for (const d of activeCase.documents) {
        if (extractCanonicalBaseIds(d.content).includes(targetId)) {
          hits.push({ fromId: d.id, kind: '作成文書', summary: d.title });
        }
      }
      for (const ev of activeCase.timelineEvents) {
        if (ev.softDeleted) continue;
        if (
          ev.linkedRefs.some((r) => r.startsWith(targetId)) ||
          extractCanonicalBaseIds(ev.description).includes(targetId)
        ) {
          hits.push({ fromId: ev.id, kind: '時系列出来事', summary: ev.title });
        }
      }
      for (const tx of activeCase.transactions) {
        if (tx.evidenceRef?.startsWith(targetId)) {
          hits.push({
            fromId: tx.id,
            kind: '金銭取引',
            summary: `¥${tx.amountYen.toLocaleString()} ${tx.memo ?? ''}`.trim(),
          });
        }
      }
      for (const edge of activeCase.graphEdges) {
        if (edge.basisRefs.some((r) => r.startsWith(targetId))) {
          hits.push({ fromId: edge.id, kind: '因果/組織関係線', summary: edge.label ?? edge.type });
        }
      }
      return hits;
    },
    [activeCase],
  );

  // Backlinks to selected evidence across documents, timeline events, transactions, and graph edges
  const selectedBacklinks = useMemo(
    () => (selectedEvidence ? computeEvidenceBacklinks(selectedEvidence.id) : []),
    [selectedEvidence, computeEvidenceBacklinks],
  );

  const selectedRecipeAudit = useMemo(() => {
    if (!selectedEvidence) return null;
    const summaryRes = redactionRecipeEngine.summarizeForEvidenceDescription(
      mapRecipeToD08(selectedEvidence.recipe),
    );
    return summaryRes.ok ? summaryRes.value : null;
  }, [selectedEvidence]);

  const activeDocuments = useMemo(
    () => (activeCase?.documents ?? []).filter((d) => !d.softDeleted),
    [activeCase?.documents],
  );

  const activeDoc = useMemo(() => {
    return activeDocuments.find((d) => d.id === selectedDocId) ?? activeDocuments[0] ?? null;
  }, [activeDocuments, selectedDocId]);

  const caseTrashItems = useMemo(() => listCaseTrashItems(), [listCaseTrashItems]);

  const filteredTrashItems = useMemo(
    () =>
      trashFilterKind === 'all'
        ? caseTrashItems
        : caseTrashItems.filter((item) => item.entityKind === trashFilterKind),
    [caseTrashItems, trashFilterKind],
  );

  const activeDocHistory = useMemo(
    () => (activeDoc ? (canvasHistoryByDoc[activeDoc.id] ?? []) : []),
    [activeDoc, canvasHistoryByDoc],
  );

  const visualDiffLines = useMemo(() => {
    if (aiBaseSnapshot === null || aiDiffHunks.length === 0) return [];
    const decisions: HunkDecision[] = Object.entries(aiHunkDecisions).map(([hunkId, action]) => ({
      hunkId,
      action,
    }));
    const res = markdownCanvasDiffEngine.buildVisualDiffLines(
      aiBaseSnapshot,
      aiDiffHunks,
      decisions,
    );
    if (!res.ok) return [];
    const addedCountByHunk = new Map<string, number>();
    return res.value.map((line) => {
      if (line.kind === 'context') {
        return { key: `ctx_${line.baseLineNumber}`, line };
      }
      if (line.kind === 'removed') {
        return { key: `rem_${line.hunkId}_${line.baseLineNumber}`, line };
      }
      const nextOrd = (addedCountByHunk.get(line.hunkId) ?? 0) + 1;
      addedCountByHunk.set(line.hunkId, nextOrd);
      return { key: `add_${line.hunkId}_${nextOrd}`, line };
    });
  }, [aiBaseSnapshot, aiDiffHunks, aiHunkDecisions]);

  // Direct focus routing from Cmd/Ctrl+K global search & quick-action drawer (REQ-034 / REQ-079 / REQ-080)
  useEffect(() => {
    if (!focusedEntityId && !focusedSubTab) return;
    const behavior: ScrollBehavior = focusSeq && focusSeq > 0 ? 'smooth' : 'auto';
    if (focusedSubTab === 'documents' || focusedEntityId?.startsWith('DOC-')) {
      setSubTab('canvas');
      if (focusedEntityId) setSelectedDocId(focusedEntityId);
    } else if (focusedSubTab === 'chats' || focusedEntityId?.startsWith('MSG-')) {
      setSubTab('chat');
    } else if (focusedSubTab === 'originals' || focusedEntityId?.startsWith('E-')) {
      setSubTab('originals');
      setShowTrash(false);
      if (focusedEntityId) setSelectedEvidenceId(focusedEntityId);
    }
    if (!focusedEntityId) return;
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-entity-id="${CSS.escape(focusedEntityId)}"]`);
      target?.scrollIntoView({ behavior, block: 'center' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusedEntityId, focusedSubTab, focusSeq]);

  const activeAiProfile = useMemo(
    () =>
      globalData.aiProfiles.find((p) => p.id === globalData.activeAiProfileId) ??
      globalData.aiProfiles[0],
    [globalData.aiProfiles, globalData.activeAiProfileId],
  );

  const hasUsableLlmProfile = Boolean(
    activeAiProfile && activeAiProfile.kind !== 'browser-local-rules',
  );

  const ocrAiGuard = useMemo(() => {
    const mime = selectedEvidence?.mimeType ?? '';
    const isImageOrPdfEvidence = mime.startsWith('image/') || mime === 'application/pdf';
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'byo-ai-ocr',
      hasRegisteredLlmProfile: hasUsableLlmProfile,
      sourceKind: ocrAiInputMode,
      draftTextLength: editedOcrText.trim().length,
      isImageOrPdfEvidence,
    });
    return res.ok ? res.value : null;
  }, [hasUsableLlmProfile, ocrAiInputMode, editedOcrText, selectedEvidence?.mimeType]);

  const canvasAiGuard = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'canvas-ai-diff',
      hasRegisteredLlmProfile: hasUsableLlmProfile,
      hasDocumentSelected: Boolean(activeDoc),
      instructionLength: aiInstruction.trim().length,
    });
    return res.ok ? res.value : null;
  }, [hasUsableLlmProfile, activeDoc, aiInstruction]);

  const allActorsForReconcile = useMemo(
    () => [
      ...globalData.actors.filter((a) => !a.softDeleted),
      ...(activeCase?.actors ?? []).filter((a) => !a.softDeleted),
    ],
    [globalData.actors, activeCase?.actors],
  );

  const unlinkedChatSenders = useMemo(() => {
    if (!activeCase) return [];
    const counts = new Map<string, number>();
    for (const msg of activeCase.messages) {
      if (msg.actorId) continue;
      counts.set(msg.senderRaw, (counts.get(msg.senderRaw) ?? 0) + 1);
    }
    const d11SuggestionMap = new Map<string, string | null>(
      (lastChatDiff?.aliasSuggestions ?? []).map((s) => [s.senderRawName, s.suggestedActorId]),
    );
    const items: {
      readonly senderRaw: string;
      readonly count: number;
      readonly suggestedActorId: string | null;
    }[] = [];
    for (const [senderRaw, count] of counts.entries()) {
      const fromD11 = d11SuggestionMap.get(senderRaw);
      let suggestedActorId: string | null = fromD11 ?? null;
      if (!suggestedActorId) {
        const normalized = senderRaw.trim().toLowerCase();
        const matched = allActorsForReconcile.find((actor) => {
          const candidates = [actor.realName, actor.aliasName, ...actor.chatAliases].map((s) =>
            s.trim().toLowerCase(),
          );
          return candidates.some(
            (c) => c.length > 0 && (c === normalized || normalized.includes(c)),
          );
        });
        suggestedActorId = matched?.id ?? null;
      }
      items.push({
        senderRaw,
        count,
        suggestedActorId,
      });
    }
    return items;
  }, [activeCase, allActorsForReconcile, lastChatDiff]);

  const citationPaletteIdsByType = useMemo<Record<EntityPrefix, readonly string[]>>(() => {
    if (!activeCase) {
      return {
        E: [],
        DOC: [],
        MSG: [],
        AGR: [],
        TX: [],
        EVT: [],
        CTX: [],
        CLM: [],
        ACT: [],
        LAW: [],
        DDL: [],
      };
    }
    return {
      E: activeCase.evidences.filter((e) => !e.softDeleted).map((e) => e.id),
      DOC: activeCase.documents.map((d) => d.id),
      MSG: activeCase.messages.slice(-20).map((m) => m.id),
      AGR: activeCase.agreements.map((a) => a.id),
      TX: activeCase.transactions.slice(-20).map((t) => t.id),
      EVT: activeCase.timelineEvents.filter((e) => !e.softDeleted).map((e) => e.id),
      CTX: (activeCase.contexts ?? []).filter((ctx) => !ctx.softDeleted).map((ctx) => ctx.id),
      CLM: (activeCase.claims ?? []).filter((c) => !c.softDeleted).map((c) => c.claimId),
      ACT: allActorsForReconcile.map((a) => a.id),
      LAW: [
        ...activeCase.lawRefs.map((l) => l.snapshot.lawRefId),
        ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
      ],
      DDL: activeCase.deadlines.map((d) => d.id),
    };
  }, [activeCase, allActorsForReconcile, globalData.lawBookmarks]);

  if (!activeCase) return null;

  const thumbnailShield = selectedEvidence
    ? liveLeakGuardPolicy.evaluateThumbnailShield({
        mimeType: selectedEvidence.mimeType,
        hasBurnedInRedactionPreview: selectedEvidence.recipe.redactions.length > 0,
      })
    : { mustBlur: false, reason: null };

  const shouldBlurPreview =
    livePseudonymMode && thumbnailShield.mustBlur && !shieldTemporarilyRevealed;

  const handleLoadDecryptedPreview = async (ev: EvidenceRecord) => {
    setPreviewBusy(true);
    try {
      const res = await runTrackedTask(`原本プレビュー復号 (${ev.id})`, async (setPct) => {
        setPct(35);
        const out = await getDecryptedEvidenceBytes(ev.id);
        setPct(90);
        return out;
      });
      if (!res.ok) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const { bytes, mimeType } = res.value;
      setPreviewBytes(bytes);
      setPreviewMime(mimeType);
      if (mimeType === 'application/pdf') {
        const inspectRes = await defaultBrowserOcrAndPdfInspectAdapter.inspectPdf(bytes);
        const pageCount = inspectRes.ok ? Math.max(1, inspectRes.value.pageCount) : 1;
        setPreviewPdfPageCount(pageCount);
        setRedPage((prev) => Math.max(1, Math.min(pageCount, prev)));
      } else {
        setPreviewPdfPageCount(1);
        setPdfPagePreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      }
      if (mimeType.startsWith('text/') || mimeType === 'application/json') {
        setPreviewUrl(null);
        setPreviewText(new TextDecoder().decode(bytes).slice(0, 6000));
      } else {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const url = URL.createObjectURL(new Blob([copy], { type: mimeType }));
        setPreviewText(null);
        setPreviewUrl(url);
      }
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evFile) return;
    const res = await ingestEvidenceFile({
      file: evFile,
      title: evTitle.trim() || evFile.name,
      category: evCategory,
      groupKey: evGroupKey.trim() || undefined,
      ocrText: evOcrText.trim() || undefined,
    });
    if (res.ok) {
      setEvFile(null);
      setEvTitle('');
      setEvGroupKey('');
      setEvOcrText('');
      setSelectedEvidenceId(res.value.evidence.id);
    }
  };

  const handleAddRedaction = async (ev: EvidenceRecord) => {
    setRecipeError(null);
    if (!redReason.trim()) {
      setRecipeError('黒塗り領域を追加するには「黒塗り理由」の入力が必須です（裁判実務保護）。');
      return;
    }
    const legalBasisList = [redLegalBasisLawId.trim(), redLegalBasisText.trim()].filter(
      (entry) => entry.length > 0,
    );
    const nextRecipe = {
      ...ev.recipe,
      redactions: [
        ...ev.recipe.redactions,
        {
          page: Math.max(1, redPage),
          x: Math.max(0, Math.min(0.95, redX / 100)),
          y: Math.max(0, Math.min(0.95, redY / 100)),
          width: Math.max(0.02, Math.min(1, redW / 100)),
          height: Math.max(0.02, Math.min(1, redH / 100)),
          reason: redReason.trim(),
          basisLawIds: legalBasisList.length > 0 ? legalBasisList : undefined,
        },
      ],
    };
    await updateEvidenceRecipe(ev.id, nextRecipe);
    setRedReason('');
    setRedLegalBasisLawId('');
    setRedLegalBasisText('');
  };

  const handleAddHighlight = async (ev: EvidenceRecord) => {
    setRecipeError(null);
    const nextRecipe = {
      ...ev.recipe,
      highlights: [
        ...ev.recipe.highlights,
        {
          page: Math.max(1, redPage),
          x: Math.max(0, Math.min(0.95, redX / 100)),
          y: Math.max(0, Math.min(0.95, redY / 100)),
          width: Math.max(0.02, Math.min(1, redW / 100)),
          height: Math.max(0.02, Math.min(1, redH / 100)),
          label: hlLabel.trim() || `重要箇所 ${ev.recipe.highlights.length + 1}`,
        },
      ],
    };
    await updateEvidenceRecipe(ev.id, nextRecipe);
    setHlLabel('');
  };

  const handleAddArrow = async (ev: EvidenceRecord) => {
    setRecipeError(null);
    const existingArrows = ev.recipe.arrows ?? [];
    const nextRecipe = {
      ...ev.recipe,
      arrows: [
        ...existingArrows,
        {
          id: `arr-${getCurrentEpochMs()}-${existingArrows.length + 1}`,
          page: Math.max(1, redPage),
          x1: Math.max(0, Math.min(1, arrowX1 / 100)),
          y1: Math.max(0, Math.min(1, arrowY1 / 100)),
          x2: Math.max(0, Math.min(1, arrowX2 / 100)),
          y2: Math.max(0, Math.min(1, arrowY2 / 100)),
          colorHex: FLOW_POLICY.resolveCanvasSvgThemeTokens(false).edgeStrokeByKind.contradicts,
          label: arrowLabel.trim() || undefined,
        },
      ],
    };
    await updateEvidenceRecipe(ev.id, nextRecipe);
    setArrowLabel('');
  };

  const handleAddAnnotation = async (ev: EvidenceRecord) => {
    setRecipeError(null);
    if (!noteText.trim()) {
      setRecipeError('テキスト注釈を追加するには注釈文を入力してください。');
      return;
    }
    const existingNotes = ev.recipe.annotations ?? [];
    const nextRecipe = {
      ...ev.recipe,
      annotations: [
        ...existingNotes,
        {
          id: `note-${getCurrentEpochMs()}-${existingNotes.length + 1}`,
          page: Math.max(1, redPage),
          x: Math.max(0, Math.min(0.95, noteX / 100)),
          y: Math.max(0, Math.min(0.95, noteY / 100)),
          text: noteText.trim(),
          colorHex: FLOW_POLICY.resolveCanvasSvgThemeTokens(false).edgeLabelText,
        },
      ],
    };
    await updateEvidenceRecipe(ev.id, nextRecipe);
    setNoteText('');
  };

  const handleAddAnchor = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnchorError(null);
    if (!selectedEvidence || !anchorRef.trim()) return;
    const spec = buildSubAnchorSpecFromInput(anchorType, anchorRef);
    if (!spec) {
      setAnchorError(
        'サブアンカーの形式が正しくありません（例: p2 / 01:24-01:55 / row15 / clause3 / v2 / art166-p1 / 見出し）。',
      );
      return;
    }
    const formattedRes = unifiedIdAndBacklinkEngine.formatReference({
      baseId: selectedEvidence.id,
      subAnchor: spec,
    });
    if (!formattedRes.ok) {
      setAnchorError(formattedRes.error.message);
      return;
    }
    await addSubAnchorToEvidence(selectedEvidence.id, {
      anchor: formattedRes.value.anchorOnly,
      summary: anchorNote.trim() || '参照箇所',
      excerpt: '',
      linkedRefs: [],
    });
    setAnchorNote('');
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocTitle.trim()) return;
    const isExternal = externalDocUrl.trim().length > 0;
    const created = await createWorkingDoc({
      title: newDocTitle.trim(),
      docKind: isExternal ? 'google-doc-link' : 'markdown',
      externalUrl: isExternal ? externalDocUrl.trim() : undefined,
      content: `# ${newDocTitle.trim()}\n\n`,
    });
    if (created) {
      setSelectedDocId(created.id);
      setNewDocTitle('');
      setExternalDocUrl('');
    }
  };

  const handleOfficePreviewImport = async (file: File) => {
    setDocActionMsg(null);
    const buf = await file.arrayBuffer();
    const res = await officePreviewAdapter.extractReadOnlyPreview(file.name, buf);
    if (!res.ok) {
      setDocActionMsg(res.error.message);
      return;
    }
    const created = await importOfficeWorkingDoc(file, res.value.textPreview);
    if (created.ok) {
      setSelectedDocId(created.value.id);
      setDocActionMsg(
        `${created.value.id} (${file.name}) を暗号化バイナリ＋抽出プレビュー付きで取り込みました（チェックアウト＆再暗号化チェックイン対応）。`,
      );
    } else {
      setDocActionMsg(created.error.message);
    }
  };

  const handleOfficeCheckinFile = async (docId: string, file: File) => {
    setDocActionMsg(null);
    const buf = await file.arrayBuffer();
    const previewRes = await officePreviewAdapter.extractReadOnlyPreview(file.name, buf);
    const previewTextOut = previewRes.ok ? previewRes.value.textPreview : '(バイナリ更新)';
    const res = await checkinOfficeDoc(
      docId,
      file,
      previewTextOut,
      officeCheckinSummary.trim() || `チェックイン (${file.name})`,
    );
    if (res.ok) {
      setOfficeCheckinSummary('');
      setDocActionMsg(
        res.value.changedFromPrevious
          ? `${docId} を再暗号化チェックインし、旧版を履歴保全しました。`
          : `${docId} をチェックインしました（前回版とバイナリ同一）。`,
      );
    } else {
      setDocActionMsg(res.error.message);
    }
  };

  const handleRunLocalOcr = async (ev: EvidenceRecord) => {
    setOcrBusy(true);
    setOcrStatusMsg(null);
    try {
      const res = await runTrackedTask(`ブラウザ内ローカルOCR (${ev.id})`, async (setPct) => {
        setPct(20);
        const dec = await getDecryptedEvidenceBytes(ev.id);
        if (!dec.ok) return dec;
        setPct(45);
        return defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
          dec.value.bytes,
          dec.value.mimeType,
          (pct) => setPct(45 + Math.round(pct * 0.5)),
        );
      });
      if (!res.ok) {
        setOcrStatusMsg(res.error.message);
        return;
      }
      setOcrBlocks(
        res.value.map((block, seqIdx) => ({
          ...block,
          blockId: `${ev.id}_p${block.pageNumber}_b${seqIdx + 1}`,
        })),
      );
      const mergedText = res.value.map((b) => b.text).join('\n');
      setEditedOcrText(mergedText);
      const lowCount = res.value.filter((b) => b.lowConfidence).length;
      setOcrStatusMsg(
        `ローカルOCR抽出完了（${res.value.length}ブロック / 低確信度・要目視確認 ${lowCount}件）。確認後「OCRテキストを保存」を押してください。`,
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const executeByoAiOcr = async (
    ev: EvidenceRecord,
    b08Profile: ByoAiProfile,
    maskedUserPrompt: string,
    tokenMap: Readonly<Record<string, string>>,
    inlineImage?: ByoAiInlineImageInput,
  ) => {
    setOcrAiBusy(true);
    setOcrStatusMsg(null);
    try {
      const res = await runTrackedTask(`BYO-AI OCR補正 (${ev.id})`, async (setPct) => {
        setPct(35);
        const out = await b08OcrAiClient.complete({
          profile: b08Profile,
          systemInstruction:
            'あなたは証跡資料のOCRテキストを客観的に補正・文字起こしする補助ツールです。誤字脱字・改行崩れを原本に沿って整え、推測で事実を創作しないでください。法的助言は行わず、読み取った文字のみを返してください。',
          maskedUserPrompt,
          inlineImage,
          temperature: 0.1,
        });
        setPct(90);
        return out;
      });
      if (!res.ok) {
        setOcrStatusMsg(`BYO-AI OCRエラー: ${res.error.message}`);
        return;
      }
      const restoredRes =
        Object.keys(tokenMap).length > 0
          ? pseudonymMappingEngine.restoreAiTokens(res.value.text, tokenMap)
          : { ok: true as const, value: res.value.text };
      const finalText = restoredRes.ok ? restoredRes.value : res.value.text;
      setEditedOcrText(finalText);
      setOcrStatusMsg(
        'BYO-AI OCR 補正結果をエディタへ反映しました。原本と目視照合のうえ「OCRテキストを暗号化保存」を押してください。',
      );
    } finally {
      setOcrAiBusy(false);
    }
  };

  const handleRunByoAiOcr = async (ev: EvidenceRecord) => {
    setOcrStatusMsg(null);
    if (!activeAiProfile) {
      setOcrStatusMsg(
        'BYO-AI プロファイルが未登録です。「設定」タブでローカルLLM（Ollama等）またはBYOクラウドAPIを登録してください。',
      );
      return;
    }
    const b08Profile = mapRegisteredProfileToB08(activeAiProfile);
    if (!b08Profile) {
      setOcrStatusMsg(
        '選択中のプロファイルはブラウザ簡易ルールです。「設定」タブでローカルLLMまたはBYOクラウドAPIへ切り替えて実行してください。',
      );
      return;
    }

    const baseOcrDraft = editedOcrText.trim() || ev.ocrText.trim();
    if (ocrAiInputMode === 'text-only' && !baseOcrDraft) {
      setOcrStatusMsg(
        'テキストのみの補正には、先に「ローカルOCR実行」またはテキスト入力を行ってください（画像送信モードも選択できます）。',
      );
      return;
    }

    let inlineImage: ByoAiInlineImageInput | undefined;
    let imageRedacted = false;

    if (ocrAiInputMode !== 'text-only') {
      setOcrAiBusy(true);
      try {
        const decrypted =
          previewBytes && previewMime === ev.mimeType
            ? { ok: true as const, value: { bytes: previewBytes, mimeType: previewMime } }
            : await getDecryptedEvidenceBytes(ev.id);
        if (!decrypted.ok) {
          setOcrStatusMsg(`原本復号エラー: ${decrypted.error.message}`);
          return;
        }
        const srcBytes = decrypted.value.bytes;
        const srcMime = decrypted.value.mimeType;
        if (!srcMime.startsWith('image/') && srcMime !== 'application/pdf') {
          setOcrStatusMsg(
            '画像・PDF以外のファイルでは画像送信モードを使用できません。「テキストのみ補正」を選択してください。',
          );
          return;
        }

        const d08 = mapRecipeToD08(ev.recipe);
        const pageRedactions = d08.redactions.filter((r) => r.pageNumber === redPage);
        const mustRasterize =
          srcMime === 'application/pdf' ||
          (ocrAiUseRedactedImage && pageRedactions.length > 0) ||
          (srcMime !== 'image/png' && srcMime !== 'image/jpeg' && srcMime !== 'image/webp');

        let imageBytesToSend = srcBytes;
        let imageMimeToSend: ByoAiInlineImageInput['mimeType'] = 'image/png';

        if (mustRasterize) {
          const rasterRes = await defaultBrowserOcrAndPdfInspectAdapter.rasterizePageWithRedactions(
            {
              sourceBytes: srcBytes,
              mimeType: srcMime,
              pageNumber: redPage,
              redactions: ocrAiUseRedactedImage ? pageRedactions : [],
              highlights: [],
              dpi: DEFAULT_PDF_PREVIEW_DPI,
            },
          );
          if (!rasterRes.ok) {
            setOcrStatusMsg(`送信用画像の生成に失敗しました: ${rasterRes.error.message}`);
            return;
          }
          imageBytesToSend = rasterRes.value.pngBytes;
          imageMimeToSend = 'image/png';
          imageRedacted = ocrAiUseRedactedImage && pageRedactions.length > 0;
        } else {
          imageMimeToSend = srcMime as ByoAiInlineImageInput['mimeType'];
          imageRedacted = false;
        }

        if (imageBytesToSend.byteLength > MAX_BYO_AI_INLINE_IMAGE_BYTES) {
          setOcrStatusMsg(
            `送信画像サイズが上限（2.5 MiB）を超えています（${Math.ceil(imageBytesToSend.byteLength / 1024)} KiB）。テキストのみ補正モードをご利用ください。`,
          );
          return;
        }

        inlineImage = {
          mimeType: imageMimeToSend,
          base64Data: base64Codec.encodeBase64(imageBytesToSend),
        };
      } finally {
        setOcrAiBusy(false);
      }
    }

    const rawPrompt =
      ocrAiInputMode === 'image-only'
        ? `添付された証跡ページ（p.${redPage}）の文字・日付・金額・項目名を正確に文字起こししてください。`
        : ocrAiInputMode === 'image-and-text'
          ? `添付された証跡ページ（p.${redPage}）の画像を参照しながら、以下のローカルOCR抽出テキストの誤認識を補正してください。\n\n【ローカルOCRテキスト】\n${baseOcrDraft}`
          : `以下のローカルOCR抽出テキストの誤字・改行崩れを客観的に補正してください。\n\n【ローカルOCRテキスト】\n${baseOcrDraft}`;

    const d19Rules = mapLegacyRulesToD19(mergedPseudonymRules);
    let maskedPrompt = rawPrompt;
    let tokenMap: Readonly<Record<string, string>> = {};
    let residualWarnings: readonly string[] = [];

    if (ocrAiPseudonymize) {
      const tokenRes = pseudonymMappingEngine.tokenizeForAiRoundTrip(rawPrompt, d19Rules);
      if (tokenRes.ok) {
        maskedPrompt = tokenRes.value.maskedPrompt;
        tokenMap = tokenRes.value.tokenToOriginalMap;
        residualWarnings = tokenRes.value.residualWarnings.map(
          (w) => `${w.kind}: ${w.maskedPreview}`,
        );
      }
    } else {
      residualWarnings = pseudonymMappingEngine
        .detectResidualPii(rawPrompt)
        .map((w) => `${w.kind}: ${w.maskedPreview}`);
    }

    if (activeAiProfile.kind === 'cloud-openai') {
      setPendingOcrCloudSend({
        destinationUrl: activeAiProfile.baseUrl,
        model: activeAiProfile.model,
        inputMode: ocrAiInputMode,
        includesImage: Boolean(inlineImage),
        imageRedacted,
        maskedPreview: maskedPrompt,
        residualPiiWarnings: residualWarnings,
        pseudonymizeBeforeSend: ocrAiPseudonymize,
        onApproved: () => executeByoAiOcr(ev, b08Profile, maskedPrompt, tokenMap, inlineImage),
      });
      return;
    }

    await executeByoAiOcr(ev, b08Profile, maskedPrompt, tokenMap, inlineImage);
  };

  const handleInsertCitationAtCursor = (refId: string) => {
    if (!activeDoc) return;
    const token = `[${refId}${paletteSubAnchor}]`;
    const textarea = canvasTextareaRef.current;
    if (!textarea) {
      void updateWorkingDocContent(activeDoc.id, `${activeDoc.content} ${token}`);
      return;
    }
    const start = textarea.selectionStart ?? activeDoc.content.length;
    const end = textarea.selectionEnd ?? start;
    const nextContent = `${activeDoc.content.slice(0, start)}${token}${activeDoc.content.slice(end)}`;
    void updateWorkingDocContent(activeDoc.id, nextContent);
  };

  const executeCanvasAi = async (selectionOnly: boolean) => {
    if (!activeDoc || !activeAiProfile) return;
    const targetText =
      selectionOnly && selectedTextRange && selectedTextRange.text.trim().length > 0
        ? selectedTextRange.text
        : activeDoc.content;
    const priorTurns = (canvasHistoryByDoc[activeDoc.id] ?? []).slice(-6);
    const historyBlock =
      priorTurns.length > 0
        ? `【これまでの対話履歴】\n${priorTurns
            .map((t) => `${t.role === 'user' ? '利用者' : 'AI'}: ${t.content}`)
            .join('\n')}\n\n`
        : '';
    const userPrompt = selectionOnly
      ? `${historyBlock}【選択範囲インライン改稿依頼】${aiInstruction}\n\n【選択範囲】\n${targetText}`
      : `${historyBlock}【依頼】${aiInstruction}\n\n【本文】\n${targetText}`;
    setAiBusy(true);
    try {
      const res = await runTrackedTask(
        selectionOnly
          ? 'BYO-AI 選択範囲インライン改稿提案を生成中'
          : 'BYO-AI 文書編集差分提案を生成中',
        async (setPct) => {
          setPct(35);
          const out = await defaultByoAiClient.runCompletion({
            profile: activeAiProfile,
            systemPrompt:
              'あなたは民事紛争の証拠整理を支援する編集アシスタントです。感情表現・憶測を排し、客観的な事実と証跡ID引用を重視した改善提案を行ってください。法的助言（弁護士法72条）は行わず一般整理に留めてください。',
            userPrompt,
            pseudonymizeBeforeSend: aiPseudonymize,
            pseudonymRules: mergedPseudonymRules,
          });
          setPct(90);
          return out;
        },
      );
      if (res.ok) {
        const nowIso = getCurrentIso();
        setCanvasHistoryByDoc((prev) => ({
          ...prev,
          [activeDoc.id]: [
            ...(prev[activeDoc.id] ?? []),
            {
              role: 'user',
              content: selectionOnly ? `[選択範囲] ${aiInstruction}` : aiInstruction,
              createdAtIso: nowIso,
            },
            {
              role: 'assistant',
              content: res.value.responseText.slice(0, 600),
              createdAtIso: nowIso,
            },
          ],
        }));
        setAiReviewText(res.value.responseText);
        let proposed: string;
        if (selectionOnly && selectedTextRange) {
          const replacement = res.value.responseText.trim();
          proposed = `${activeDoc.content.slice(0, selectedTextRange.start)}${replacement}${activeDoc.content.slice(selectedTextRange.end)}`;
        } else {
          proposed = `${activeDoc.content.trimEnd()}\n\n## AI整理メモ（反映可否をハンク単位で選択）\n${res.value.responseText
            .split('\n')
            .slice(0, 6)
            .map((line) => (line.trim() ? `- ${line.trim()}` : ''))
            .filter(Boolean)
            .join('\n')}\n`;
        }
        const computed = markdownCanvasDiffEngine.computeHunks(activeDoc.content, proposed);
        setAiBaseSnapshot(activeDoc.content);
        setAiDraftProposal(proposed);
        setAiDiffHunks(computed.ok ? computed.value : []);
        setAiHunkDecisions({});
      } else {
        setAiReviewText(`エラー: ${res.error.message}`);
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleRunCanvasAi = async (selectionOnly: boolean) => {
    if (!activeDoc || !activeAiProfile) return;
    const targetText =
      selectionOnly && selectedTextRange && selectedTextRange.text.trim().length > 0
        ? selectedTextRange.text
        : activeDoc.content;
    const rawUserPrompt = selectionOnly
      ? `【選択範囲インライン改稿依頼】${aiInstruction}\n\n【選択範囲】\n${targetText}`
      : `【依頼】${aiInstruction}\n\n【本文】\n${targetText}`;

    if (activeAiProfile.kind === 'cloud-openai') {
      const d19Rules: readonly D19PseudonymRule[] = mergedPseudonymRules.map(
        (r: LegacyPseudonymRule) => ({
          id: r.id,
          sourceText: r.realValue,
          replacementText: r.aliasValue,
          category: r.category === 'bank' ? 'bank-account' : 'other',
          scope: r.scope,
        }),
      );
      const applied = aiPseudonymize
        ? pseudonymMappingEngine.applyPseudonyms(rawUserPrompt, d19Rules)
        : null;
      const previewResult = applied?.ok
        ? {
            outputText: applied.value.outputText,
            residualPiiWarnings: applied.value.residualWarnings.map(
              (w) => `${w.kind}: ${w.maskedPreview}`,
            ),
          }
        : {
            outputText: rawUserPrompt,
            residualPiiWarnings: pseudonymMappingEngine
              .detectResidualPii(rawUserPrompt)
              .map((w) => `${w.kind}: ${w.maskedPreview}`),
          };
      setPendingCanvasCloudSend({
        destinationUrl: activeAiProfile.baseUrl,
        model: activeAiProfile.model,
        selectionOnly,
        maskedPreview: previewResult.outputText,
        residualPiiWarnings: previewResult.residualPiiWarnings,
        pseudonymizeBeforeSend: aiPseudonymize,
        onApproved: () => executeCanvasAi(selectionOnly),
      });
      return;
    }

    await executeCanvasAi(selectionOnly);
  };

  const handleToggleHunkDecision = (hunkId: string, action: 'accept' | 'reject') => {
    setAiHunkDecisions((prev) => ({
      ...prev,
      [hunkId]: action,
    }));
  };

  const handleCommitCanvasHunks = async () => {
    if (!activeDoc || aiBaseSnapshot === null || aiDiffHunks.length === 0) return;
    const decisions: HunkDecision[] = aiDiffHunks.map((h) => ({
      hunkId: h.hunkId,
      action: aiHunkDecisions[h.hunkId] ?? 'reject',
    }));
    const acceptedCount = decisions.filter((d) => d.action === 'accept').length;
    if (acceptedCount === 0) {
      setDocActionMsg(
        '採用に選択されたブロックがありません。採用したい差分ブロックを選択してください。',
      );
      return;
    }
    const applied = markdownCanvasDiffEngine.applyHunkDecisions(
      aiBaseSnapshot,
      aiDiffHunks,
      decisions,
    );
    if (!applied.ok) {
      setDocActionMsg(applied.error.message);
      return;
    }
    await updateWorkingDocContent(
      activeDoc.id,
      applied.value,
      `AI提案差分 ${acceptedCount}/${aiDiffHunks.length} ブロックを採用`,
    );
    setDocActionMsg(
      `AI差分 ${acceptedCount} ブロックを本文へ反映し、新しい版として非破壊保存しました。`,
    );
    setAiDiffHunks([]);
    setAiHunkDecisions({});
    setAiBaseSnapshot(null);
    setAiDraftProposal(null);
  };

  const handleChatImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatRawText.trim()) return;
    setChatImportError(null);
    const res = await importChatLog(
      chatRawText,
      chatPlatform,
      chatThreadId.trim() || 'thread_main',
      chatTzOffset,
    );
    if (res.ok) {
      setLastChatDiff(res.value);
      setChatRawText('');
    } else {
      setChatImportError(res.error.message);
    }
  };

  const handlePointerRectUpdate = (
    e: React.PointerEvent<HTMLDivElement>,
    phase: 'down' | 'move' | 'up',
  ) => {
    if (shouldBlurPreview) return;
    const el = previewImgWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const pctX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const pctY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    if (phase === 'down') {
      setDragBox({ startX: pctX, startY: pctY, curX: pctX, curY: pctY });
      return;
    }
    if (!dragBox) return;
    const updated = { ...dragBox, curX: pctX, curY: pctY };
    if (phase === 'move') {
      setDragBox(updated);
      return;
    }
    const left = Math.round(Math.min(updated.startX, updated.curX));
    const top = Math.round(Math.min(updated.startY, updated.curY));
    const width = Math.max(2, Math.round(Math.abs(updated.curX - updated.startX)));
    const height = Math.max(2, Math.round(Math.abs(updated.curY - updated.startY)));
    setRedX(Math.min(95, left));
    setRedY(Math.min(95, top));
    setRedW(Math.min(100, width));
    setRedH(Math.min(100, height));
    setDragBox(null);
  };

  const showIngestPanel = ingestFormOpen || visibleEvidences.length === 0;
  const showCanvasCreateBar = canvasCreateOpen || activeDocuments.length === 0;
  const showChatImportCol = chatImportOpen || activeCase.messages.length === 0;

  return (
    <div className="@container space-y-5">
      {/* Sub-navigation tabs (D-33 Rev.5: Segmented Track) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div
          role="tablist"
          aria-label="証跡・文書・チャット切替"
          className={`${BUTTON_GROUP_TRACK.navSegment} overflow-x-auto`}
        >
          {(
            [
              {
                id: 'originals',
                label: `原本証跡 (${activeCase.evidences.filter((e) => !e.softDeleted).length})`,
              },
              { id: 'canvas', label: `作成文書・AI Canvas (${activeDocuments.length})` },
              { id: 'chat', label: `チャット差分取込 (${activeCase.messages.length})` },
              { id: 'trash', label: `ゴミ箱・全9種 (${caseTrashItems.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => setSubTab(t.id)}
              className={BUTTON_ROLE_CLASS.navSegmentItem(subTab === t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          原本 <code className="font-mono">E-</code> は不変・ハッシュ保全 · 作成中{' '}
          <code className="font-mono">DOC-</code> は1クリックで昇格可能
        </div>
      </div>

      {/* TAB 1: IMMUTABLE ORIGINALS (E-...) */}
      {subTab === 'originals' && (
        <div className="grid grid-cols-1 @[840px]:grid-cols-12 gap-5 items-start">
          {/* Upload Form (progressive disclosure: auto-shown when empty or toggled) */}
          {showIngestPanel && (
            <form
              onSubmit={handleIngestSubmit}
              className="@[840px]:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-sm font-bold">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>原本証跡を不変登録（SHA-256 / SHA-512 二重保全）</span>
                </div>
                {visibleEvidences.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIngestFormOpen(false)}
                    aria-label="登録フォームを閉じる"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="ev-file" className="block text-xs font-medium">
                  ファイル選択（PDF・画像・音声・動画・メール等）
                </label>
                <input
                  id="ev-file"
                  type="file"
                  required
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setEvFile(f);
                    if (f && !evTitle) setEvTitle(f.name.replace(/\.[^.]+$/, ''));
                  }}
                  className="block w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ev-title" className="block text-xs font-medium">
                    証跡タイトル（中立的名称）
                  </label>
                  <input
                    id="ev-title"
                    type="text"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="例：令和8年4月10日 契約書PDF"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ev-cat" className="block text-xs font-medium">
                    分類
                  </label>
                  <select
                    id="ev-cat"
                    value={evCategory}
                    onChange={(e) =>
                      setEvCategory(parseOneOf(e.target.value, EVIDENCE_CATEGORY_OPTIONS, 'unset'))
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {EVIDENCE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="ev-group" className="block text-xs font-medium">
                  枝番グループ名（任意：同一グループは自動で「第1号証の1, 2」採番）
                </label>
                <input
                  id="ev-group"
                  type="text"
                  value={evGroupKey}
                  onChange={(e) => setEvGroupKey(e.target.value)}
                  placeholder="例：LINEスクリーンショット一式"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ev-ocr" className="block text-xs font-medium">
                  OCRテキスト・文字起こし・客観メモ（横断検索対象）
                </label>
                <textarea
                  id="ev-ocr"
                  rows={3}
                  value={evOcrText}
                  onChange={(e) => setEvOcrText(e.target.value)}
                  placeholder="重要な日付・金額・記載内容を客観的に転記..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              {/* Per-case preferred storage override (REQ-024) — tucked into details */}
              <details className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <summary className="cursor-pointer text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  保存先詳細設定（この事案の優先クラウド上書き）
                </summary>
                <div className="pt-2 space-y-1">
                  <label htmlFor="case-preferred-storage" className="block text-[11px] font-medium">
                    優先クラウド保存先（残量不足時は自動フェイルオーバー）
                  </label>
                  <select
                    id="case-preferred-storage"
                    value={activeCase.preferredStorageProvider ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      void setCasePreferredStorageProvider(
                        activeCase.id,
                        val ? (val as EvidenceRecord['storageProvider']) : null,
                      );
                    }}
                    className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">既定（全体設定の優先順位に従う）</option>
                    {BYO_STORAGE_PRIORITY_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </details>

              <button
                type="submit"
                disabled={!evFile}
                className="w-full min-h-[44px] rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50"
              >
                暗号化して原本保全する
              </button>
            </form>
          )}

          {/* Evidence List & Non-Destructive Recipe Inspector */}
          <div
            className={`${showIngestPanel ? '@[840px]:col-span-7' : '@[840px]:col-span-12'} space-y-4`}
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">登録済み原本証跡（{visibleEvidences.length}件）</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openWindow({
                        dedupeKey: 'evidence-quick-ingest:workspace',
                        kind: 'evidence-quick-ingest',
                        title: '原本証跡をクイック登録',
                      })
                    }
                    className="min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-brand-hover"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>+ クイック登録</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIngestFormOpen((prev) => !prev)}
                    className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>{showIngestPanel ? '詳細フォームを閉じる' : '詳細フォームで追加'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('trash')}
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    統合ゴミ箱 ({caseTrashItems.length})
                  </button>
                </div>
              </div>
              {visibleEvidences.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {showTrash
                    ? 'ゴミ箱は空です。'
                    : 'まだ原本証跡がありません。左のフォームから最初のファイルを追加してください。'}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {visibleEvidences.map((ev) => {
                    const active = selectedEvidence?.id === ev.id;
                    const isFocused = focusedEntityId === ev.id;
                    return (
                      <div
                        key={ev.id}
                        data-entity-id={ev.id}
                        className={`p-3.5 flex items-start justify-between gap-2 transition-colors ${
                          isFocused
                            ? 'ring-2 ring-inset ring-brand bg-sky-50 dark:bg-sky-950/50'
                            : active
                              ? 'bg-sky-50/60 dark:bg-sky-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedEvidenceId(ev.id)}
                          className="min-h-[44px] min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-xs font-semibold flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <HumanFirstEntityTitle
                              title={maskText(ev.title)}
                              kindLabel="原本証跡"
                              entityId={ev.id}
                              displayMode="inline"
                              showSubtleId={true}
                            />
                            {ev.isPasswordProtectedPdf && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-0.5">
                                <ShieldAlert className="w-3.5 h-3.5" /> パスワード保護PDF
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-1 flex flex-wrap gap-x-2">
                            <span>
                              {livePseudonymMode
                                ? `保護対象ファイル (${ev.mimeType})`
                                : ev.fileName}
                            </span>
                            <span>·</span>
                            <span>{(ev.sizeBytes / 1024).toFixed(1)} KB</span>
                            <span>·</span>
                            <span>SHA-256: {ev.hashes.sha256.slice(0, 14)}…</span>
                            {ev.groupKey && (
                              <>
                                <span>·</span>
                                <span>枝番群: {maskText(ev.groupKey)}</span>
                              </>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const backlinks = computeEvidenceBacklinks(ev.id);
                            const graphRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph(
                              backlinks.map((bl) => ({
                                sourceId: bl.fromId,
                                sourceKind: bl.fromId.startsWith('DOC-')
                                  ? 'document'
                                  : bl.fromId.startsWith('EVT-')
                                    ? 'event'
                                    : bl.fromId.startsWith('TX-')
                                      ? 'transaction'
                                      : 'evidence',
                                relationLabel: bl.kind,
                                targetRefs: [ev.id],
                              })),
                            );
                            const impactRes = graphRes.ok
                              ? unifiedIdAndBacklinkEngine.evaluateSoftDeleteImpact(
                                  ev.id,
                                  graphRes.value,
                                )
                              : null;
                            const impactedCount = impactRes?.ok
                              ? impactRes.value.impactedCount
                              : backlinks.length;
                            const impactDescription = ev.softDeleted
                              ? 'ゴミ箱から通常一覧へ復元し、号証採番・提出対象へ戻します。'
                              : impactedCount > 0
                                ? `⚠ 参照影響警告: この原本は ${impactedCount} 件の記録（${backlinks
                                    .slice(0, 6)
                                    .map((bl) => `${bl.fromId}[${bl.kind}]`)
                                    .join('、')}${
                                    backlinks.length > 6 ? ' ほか' : ''
                                  }）から参照されています。論理削除（ゴミ箱移動）しても原本ハッシュと暗号化データは保持され、いつでも復元できます。`
                                : '他の文書・時系列・取引・関係線からの参照はありません。原本ハッシュと暗号化データは保持され、後から復元できます。';
                            requestConfirmation({
                              title: ev.softDeleted
                                ? `${ev.id} をゴミ箱から復元しますか？`
                                : `${ev.id} をゴミ箱へ移動しますか？`,
                              description: impactDescription,
                              confirmLabel: ev.softDeleted ? '復元する' : 'ゴミ箱へ移動',
                              tone: ev.softDeleted ? 'primary' : 'danger',
                              onConfirm: () => toggleSoftDeleteEvidence(ev.id, !ev.softDeleted),
                            });
                          }}
                          className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-red-600 shrink-0"
                          aria-label="削除または復元"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Evidence Tabbed Inspector: Preview/Redact, OCR/AI, Anchors/Backlinks, Management */}
            {selectedEvidence && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-brand dark:text-sky-300">
                        {selectedEvidence.id}
                      </span>
                      <span className="truncate">{maskText(selectedEvidence.title)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      黒塗り {selectedEvidence.recipe.redactions.length}件 · 赤枠{' '}
                      {selectedEvidence.recipe.highlights.length}件 · アンカー{' '}
                      {selectedEvidence.subAnchors.length}件 · 参照 {selectedBacklinks.length}件
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={previewBusy}
                      onClick={() => {
                        if (
                          evidenceInspectorTab !== 'preview-redact' &&
                          evidenceInspectorTab !== 'ocr'
                        ) {
                          setEvidenceInspectorTab('preview-redact');
                        }
                        void handleLoadDecryptedPreview(selectedEvidence);
                      }}
                      className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover disabled:opacity-50"
                    >
                      {previewBusy ? '復号中...' : '原本を復号プレビュー'}
                    </button>
                    {onJumpToGraph && (
                      <button
                        type="button"
                        onClick={() => onJumpToGraph(selectedEvidence.id)}
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-brand dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        <GitBranch className="w-3.5 h-3.5" /> グラフ表示
                      </button>
                    )}
                  </div>
                </div>

                {/* Inspector Tool Tabs (1 focused task at a time) */}
                <div
                  role="tablist"
                  aria-label="原本証跡インスペクタ操作タブ"
                  className={BUTTON_GROUP_TRACK.navSegment}
                >
                  {(
                    [
                      {
                        id: 'preview-redact',
                        label: `プレビュー・黒塗り (${selectedEvidence.recipe.redactions.length + selectedEvidence.recipe.highlights.length})`,
                      },
                      { id: 'ocr', label: 'OCR・AI補正（2画面）' },
                      {
                        id: 'anchors-links',
                        label: `アンカー・参照 (${selectedEvidence.subAnchors.length + selectedBacklinks.length})`,
                      },
                      { id: 'manage', label: '管理・GLK移設' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={evidenceInspectorTab === tab.id}
                      onClick={() => setEvidenceInspectorTab(tab.id)}
                      className={BUTTON_ROLE_CLASS.navSegmentItem(evidenceInspectorTab === tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {migrationNotice && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs">
                    {migrationNotice}
                  </div>
                )}

                {/* Preview Pane (Shared between Preview/Redact and 2-Pane OCR) */}
                {(evidenceInspectorTab === 'preview-redact' || evidenceInspectorTab === 'ocr') && (
                  <div className="grid grid-cols-1 @[900px]:grid-cols-12 gap-3.5 items-start">
                    {/* Left Pane: Original ⇄ Processed Preview + Pointer-Drag Redaction Box */}
                    <div
                      className={`${evidenceInspectorTab === 'ocr' ? '@[900px]:col-span-7' : '@[900px]:col-span-12'} space-y-2`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setPreviewViewMode('processed')}
                            className={`min-h-[44px] px-2.5 font-semibold ${
                              previewViewMode === 'processed'
                                ? 'bg-brand text-white'
                                : 'bg-white dark:bg-slate-900'
                            }`}
                          >
                            提出用加工プレビュー
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewViewMode('original')}
                            className={`min-h-[44px] px-2.5 font-semibold ${
                              previewViewMode === 'original'
                                ? 'bg-brand text-white'
                                : 'bg-white dark:bg-slate-900'
                            }`}
                          >
                            原本そのまま表示
                          </button>
                        </div>
                        <span className="text-slate-500">
                          画像・PDF上をドラッグすると黒塗り／赤枠座標へ即反映
                        </span>
                      </div>

                      {previewUrl || previewText ? (
                        <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden">
                          {previewMime === 'application/pdf' && (
                            <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={redPage <= 1 || pdfPageRenderBusy}
                                  onClick={() => setRedPage((p) => Math.max(1, p - 1))}
                                  className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                                >
                                  ◀ 前頁
                                </button>
                                <span className="font-mono px-1.5">
                                  p.{redPage} / {previewPdfPageCount}
                                </span>
                                <button
                                  type="button"
                                  disabled={redPage >= previewPdfPageCount || pdfPageRenderBusy}
                                  onClick={() =>
                                    setRedPage((p) => Math.min(previewPdfPageCount, p + 1))
                                  }
                                  className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                                >
                                  次頁 ▶
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setAnchorType('page');
                                  setAnchorRef(`p${redPage}`);
                                  setAnchorError(null);
                                }}
                                className="min-h-[44px] px-2.5 rounded border border-sky-300 dark:border-sky-800 text-brand dark:text-sky-300 font-medium"
                              >
                                現在頁をアンカーへ (#p{redPage})
                              </button>
                            </div>
                          )}

                          {((previewUrl && previewMime.startsWith('image/')) ||
                            (previewMime === 'application/pdf' && pdfPagePreviewUrl)) && (
                            <div
                              ref={previewImgWrapRef}
                              onPointerDown={(e) => handlePointerRectUpdate(e, 'down')}
                              onPointerMove={(e) => handlePointerRectUpdate(e, 'move')}
                              onPointerUp={(e) => handlePointerRectUpdate(e, 'up')}
                              className="relative inline-block w-full select-none touch-none cursor-crosshair"
                            >
                              <img
                                src={
                                  previewMime === 'application/pdf'
                                    ? (pdfPagePreviewUrl ?? '')
                                    : (previewUrl ?? '')
                                }
                                alt={`${maskText(selectedEvidence.title)} p.${redPage}`}
                                draggable={false}
                                className={`w-full max-h-96 object-contain transition-all ${shouldBlurPreview ? 'blur-2xl scale-105 select-none' : ''}`}
                              />
                              {!shouldBlurPreview &&
                                previewViewMode === 'processed' &&
                                selectedEvidence.recipe.redactions
                                  .filter((r) => r.page === redPage)
                                  .map((r) => (
                                    <div
                                      key={`red-${r.page}-${r.x}-${r.y}-${r.width}-${r.height}-${r.reason}`}
                                      title={r.reason}
                                      style={{
                                        left: `${r.x * 100}%`,
                                        top: `${r.y * 100}%`,
                                        width: `${r.width * 100}%`,
                                        height: `${r.height * 100}%`,
                                      }}
                                      className="absolute bg-black/95 border border-white/40 pointer-events-none"
                                    />
                                  ))}
                              {!shouldBlurPreview &&
                                previewViewMode === 'processed' &&
                                selectedEvidence.recipe.highlights
                                  .filter((h) => h.page === redPage)
                                  .map((h) => (
                                    <div
                                      key={`hl-${h.page}-${h.x}-${h.y}-${h.width}-${h.height}-${h.label}`}
                                      title={h.label}
                                      style={{
                                        left: `${h.x * 100}%`,
                                        top: `${h.y * 100}%`,
                                        width: `${h.width * 100}%`,
                                        height: `${h.height * 100}%`,
                                      }}
                                      className="absolute border-2 border-red-600 pointer-events-none"
                                    />
                                  ))}
                              {!shouldBlurPreview && dragBox && (
                                <div
                                  style={{
                                    left: `${Math.min(dragBox.startX, dragBox.curX)}%`,
                                    top: `${Math.min(dragBox.startY, dragBox.curY)}%`,
                                    width: `${Math.abs(dragBox.curX - dragBox.startX)}%`,
                                    height: `${Math.abs(dragBox.curY - dragBox.startY)}%`,
                                  }}
                                  className="absolute border-2 border-dashed border-sky-500 bg-sky-400/20 pointer-events-none"
                                />
                              )}
                            </div>
                          )}
                          {previewMime === 'application/pdf' &&
                            !pdfPagePreviewUrl &&
                            pdfPageRenderBusy && (
                              <div className="p-8 text-center text-xs text-slate-500">
                                PDF p.{redPage} をラスタライズ描画中...
                              </div>
                            )}
                          {previewUrl &&
                            previewMime === 'application/pdf' &&
                            !pdfPagePreviewUrl &&
                            !pdfPageRenderBusy && (
                              <div className="space-y-1">
                                {pdfPageRenderErr && (
                                  <div className="px-3 py-1.5 text-[11px] bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">
                                    PDFページ画像化に失敗したため標準ビューアで表示中（
                                    {pdfPageRenderErr}）
                                  </div>
                                )}
                                <iframe
                                  title={`PDFプレビュー ${selectedEvidence.id}`}
                                  src={previewUrl}
                                  className={`w-full h-72 ${shouldBlurPreview ? 'blur-xl pointer-events-none' : ''}`}
                                />
                              </div>
                            )}
                          {previewUrl && previewMime.startsWith('audio/') && (
                            <div className="p-4 space-y-2.5">
                              <audio
                                ref={audioPreviewRef}
                                controls
                                src={previewUrl}
                                className="w-full"
                              >
                                <track kind="captions" />
                              </audio>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sec = Math.floor(
                                      audioPreviewRef.current?.currentTime ?? 0,
                                    );
                                    setAudioRangeStartSec(sec);
                                    setAnchorType('time');
                                    const endSec =
                                      audioRangeEndSec !== null && audioRangeEndSec > sec
                                        ? audioRangeEndSec
                                        : sec + DEFAULT_AUDIO_RANGE_WINDOW_SEC;
                                    setAnchorRef(
                                      `${formatSecondsToMmSs(sec)}-${formatSecondsToMmSs(endSec)}`,
                                    );
                                    setAnchorError(null);
                                  }}
                                  className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  開始時刻を取得
                                  {audioRangeStartSec !== null
                                    ? ` (${formatSecondsToMmSs(audioRangeStartSec)})`
                                    : ''}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sec = Math.floor(
                                      audioPreviewRef.current?.currentTime ?? 0,
                                    );
                                    const startSec =
                                      audioRangeStartSec !== null && audioRangeStartSec < sec
                                        ? audioRangeStartSec
                                        : Math.max(0, sec - DEFAULT_AUDIO_RANGE_WINDOW_SEC);
                                    setAudioRangeStartSec(startSec);
                                    setAudioRangeEndSec(sec);
                                    setAnchorType('time');
                                    setAnchorRef(
                                      `${formatSecondsToMmSs(startSec)}-${formatSecondsToMmSs(Math.max(startSec + 1, sec))}`,
                                    );
                                    setAnchorError(null);
                                  }}
                                  className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  終了時刻を取得して区間反映
                                  {audioRangeEndSec !== null
                                    ? ` (${formatSecondsToMmSs(audioRangeEndSec)})`
                                    : ''}
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                再生時刻から開始・終了を取得すると、下のサブアンカー（@mm:ss-mm:ss）へ自動入力されます。
                              </p>
                            </div>
                          )}
                          {previewText && (
                            <pre className="p-3 text-xs font-mono whitespace-pre-wrap max-h-60 overflow-y-auto">
                              {maskText(previewText)}
                            </pre>
                          )}

                          {/* Live Leak Guard #3 Overlay */}
                          {shouldBlurPreview && (
                            <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center text-white space-y-2.5">
                              <EyeOff className="w-6 h-6 text-amber-300" />
                              <div className="text-xs font-bold">
                                未黒塗りプレビュー保護中（漏洩ガード #3）
                              </div>
                              <p className="text-[11px] text-slate-200 max-w-sm">
                                {thumbnailShield.reason ??
                                  'ライブ仮名モード中は未黒塗りの画像・PDFを自動遮蔽しています。'}
                              </p>
                              <button
                                type="button"
                                onClick={() => setShieldTemporarilyRevealed(true)}
                                className="min-h-[44px] px-4 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                              >
                                <Eye className="w-4 h-4" /> 一時的に遮蔽を解除して確認
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 space-y-2">
                          <p>「原本を復号プレビュー」を押すと左ペインに復号原本を表示します。</p>
                          <p className="text-[11px]">
                            画像・PDFともにページ切替＆ドラッグで黒塗り／赤枠座標を指定できます。
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Right Pane: Local Browser OCR + BYO-AI OCR Review Editor (REQ-039 / REQ-040) */}
                    {evidenceInspectorTab === 'ocr' && (
                      <div className="@[900px]:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 text-xs bg-slate-50/50 dark:bg-slate-950/60">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold flex items-center gap-1.5">
                            <ScanText className="w-4 h-4 text-brand dark:text-sky-400" />
                            <span>OCR 抽出 ＆ BYO-AI 補正エディタ</span>
                          </span>
                          <button
                            type="button"
                            disabled={ocrBusy || ocrAiBusy}
                            onClick={() => void handleRunLocalOcr(selectedEvidence)}
                            className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold disabled:opacity-50"
                          >
                            {ocrBusy ? 'ローカルOCR中...' : 'ローカルOCR実行'}
                          </button>
                        </div>

                        {/* BYO-AI OCR Controls */}
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[11px] flex items-center gap-1">
                              <Sparkles className="w-3.5 h-3.5 text-brand dark:text-sky-400" />
                              <span>
                                BYO-AI OCR 補正（{activeAiProfile?.label ?? 'プロファイル未設定'}）
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={
                                ocrBusy || ocrAiBusy || Boolean(ocrAiGuard && !ocrAiGuard.allowed)
                              }
                              title={
                                ocrAiGuard && !ocrAiGuard.allowed ? ocrAiGuard.reason : undefined
                              }
                              onClick={() => void handleRunByoAiOcr(selectedEvidence)}
                              className="min-h-[44px] px-2.5 rounded-lg border border-brand dark:border-sky-500 text-brand dark:text-sky-300 font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {ocrAiBusy ? 'BYO-AI処理中...' : 'BYO-AIで補正実行'}
                            </button>
                          </div>
                          {ocrAiGuard && !ocrAiGuard.allowed && (
                            <div className="p-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-100">
                              {ocrAiGuard.reason}
                            </div>
                          )}
                          <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                            <select
                              aria-label="BYO-AI OCR入力モード"
                              value={ocrAiInputMode}
                              onChange={(e) =>
                                setOcrAiInputMode(
                                  parseOneOf(
                                    e.target.value,
                                    TEXT_IMAGE_DISPLAY_MODE_OPTIONS,
                                    'image-and-text',
                                  ),
                                )
                              }
                              className="w-full min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              {OCR_PDF_MODE_CATALOG.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={ocrAiPseudonymize}
                                  onChange={(e) => setOcrAiPseudonymize(e.target.checked)}
                                />
                                <span>送信前に仮名化トークン置換・往復復元</span>
                              </label>
                              {ocrAiInputMode !== 'text-only' && (
                                <label className="flex items-center gap-1.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={ocrAiUseRedactedImage}
                                    onChange={(e) => setOcrAiUseRedactedImage(e.target.checked)}
                                  />
                                  <span>黒塗り焼込済み画像を送信</span>
                                </label>
                              )}
                            </div>
                          </div>
                        </div>

                        {ocrStatusMsg && (
                          <div className="p-2 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px]">
                            {ocrStatusMsg}
                          </div>
                        )}
                        {ocrBlocks.length > 0 && (
                          <div className="space-y-1.5 max-h-36 overflow-y-auto">
                            {ocrBlocks.map((blk) => (
                              <div
                                key={blk.blockId}
                                className={`p-2 rounded border text-[11px] ${
                                  blk.lowConfidence
                                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                                }`}
                              >
                                <div className="flex items-center justify-between font-mono text-[10px]">
                                  <span>
                                    p{blk.pageNumber} · 確信度 {Math.round(blk.confidence * 100)}%
                                  </span>
                                  {blk.lowConfidence && (
                                    <span className="font-bold text-amber-800 dark:text-amber-300">
                                      ⚠ 低確信度（要目視確認）
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 whitespace-pre-wrap">{maskText(blk.text)}</p>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="space-y-1">
                          <label
                            htmlFor="ocr-edit-box"
                            className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            抽出・確認済み OCR テキスト（横断検索・透明PDFテキスト層へ反映）
                          </label>
                          <textarea
                            id="ocr-edit-box"
                            rows={5}
                            value={editedOcrText}
                            onChange={(e) => setEditedOcrText(e.target.value)}
                            placeholder="ローカルOCR・BYO-AIの抽出結果または目視確認済みテキストを編集..."
                            className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateEvidenceRecipe(
                              selectedEvidence.id,
                              selectedEvidence.recipe,
                              editedOcrText,
                            );
                            setOcrStatusMsg('確認済みOCRテキストを暗号化保存しました。');
                          }}
                          className="w-full min-h-[44px] rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/40"
                        >
                          OCRテキストを暗号化保存
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Real Non-Destructive Redaction / Highlight Editor + EXIF Strip Toggle */}
                {evidenceInspectorTab === 'preview-redact' && (
                  <div className="space-y-2.5 text-xs">
                    {recipeError && (
                      <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-red-800 dark:text-red-200">
                        {recipeError}
                      </div>
                    )}
                    <div className="grid grid-cols-2 @[440px]:grid-cols-5 gap-2">
                      <div>
                        <label htmlFor="red-page" className="block text-[10px] text-slate-500">
                          ページ
                        </label>
                        <input
                          id="red-page"
                          type="number"
                          min={1}
                          value={redPage}
                          onChange={(e) => setRedPage(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="red-x" className="block text-[10px] text-slate-500">
                          X (%)
                        </label>
                        <input
                          id="red-x"
                          type="number"
                          min={0}
                          max={95}
                          value={redX}
                          onChange={(e) => setRedX(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="red-y" className="block text-[10px] text-slate-500">
                          Y (%)
                        </label>
                        <input
                          id="red-y"
                          type="number"
                          min={0}
                          max={95}
                          value={redY}
                          onChange={(e) => setRedY(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="red-w" className="block text-[10px] text-slate-500">
                          幅 (%)
                        </label>
                        <input
                          id="red-w"
                          type="number"
                          min={2}
                          max={100}
                          value={redW}
                          onChange={(e) => setRedW(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="red-h" className="block text-[10px] text-slate-500">
                          高さ (%)
                        </label>
                        <input
                          id="red-h"
                          type="number"
                          min={2}
                          max={100}
                          value={redH}
                          onChange={(e) => setRedH(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 @[520px]:grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={redReason}
                            onChange={(e) => setRedReason(e.target.value)}
                            placeholder="黒塗り理由（必須：例 第三者口座番号）"
                            className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddRedaction(selectedEvidence)}
                            className="min-h-[44px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold whitespace-nowrap"
                          >
                            + 黒塗り
                          </button>
                        </div>
                        <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-1.5">
                          <select
                            aria-label="黒塗り根拠法令（保存済み法令から選択）"
                            value={redLegalBasisLawId}
                            onChange={(e) => setRedLegalBasisLawId(e.target.value)}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                          >
                            <option value="">根拠法令を選択（任意）</option>
                            {[...globalData.lawBookmarks, ...activeCase.lawRefs]
                              .filter((l) => !l.softDeleted)
                              .map((l) => (
                                <option key={l.snapshot.lawRefId} value={l.snapshot.lawRefId}>
                                  {l.snapshot.lawRefId}: {l.snapshot.lawTitle}
                                </option>
                              ))}
                          </select>
                          <input
                            type="text"
                            aria-label="黒塗り根拠法令（自由入力）"
                            value={redLegalBasisText}
                            onChange={(e) => setRedLegalBasisText(e.target.value)}
                            placeholder="根拠法令メモ（例：民訴法92条・個人情報保護法）"
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                          />
                        </div>
                      </div>
                      <div className="flex gap-1.5 items-start">
                        <input
                          type="text"
                          value={hlLabel}
                          onChange={(e) => setHlLabel(e.target.value)}
                          placeholder="赤枠ラベル（例：返済期日記載欄）"
                          className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddHighlight(selectedEvidence)}
                          className="min-h-[44px] px-3 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold whitespace-nowrap"
                        >
                          + 赤枠
                        </button>
                      </div>
                    </div>

                    {/* Arrow & Text Annotation Overlays (burned into submission PDF) */}
                    <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          矢印注記（始点 → 終点 %）
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          <input
                            type="number"
                            aria-label="矢印始点X(%)"
                            min={0}
                            max={100}
                            value={arrowX1}
                            onChange={(e) => setArrowX1(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            aria-label="矢印始点Y(%)"
                            min={0}
                            max={100}
                            value={arrowY1}
                            onChange={(e) => setArrowY1(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            aria-label="矢印終点X(%)"
                            min={0}
                            max={100}
                            value={arrowX2}
                            onChange={(e) => setArrowX2(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            aria-label="矢印終点Y(%)"
                            min={0}
                            max={100}
                            value={arrowY2}
                            onChange={(e) => setArrowY2(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={arrowLabel}
                            onChange={(e) => setArrowLabel(e.target.value)}
                            placeholder="矢印ラベル（任意：例 署名欄）"
                            className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddArrow(selectedEvidence)}
                            className="min-h-[44px] px-3 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold whitespace-nowrap text-[11px]"
                          >
                            + 矢印
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          テキスト注釈（位置 X / Y %）
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            aria-label="注釈位置X(%)"
                            min={0}
                            max={95}
                            value={noteX}
                            onChange={(e) => setNoteX(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            aria-label="注釈位置Y(%)"
                            min={0}
                            max={95}
                            value={noteY}
                            onChange={(e) => setNoteY(Number(e.target.value))}
                            className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                          />
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder="注釈テキスト（例：契約成立日の記載）"
                            className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAddAnnotation(selectedEvidence)}
                            className="min-h-[44px] px-3 rounded-lg border border-brand dark:border-sky-700 text-brand dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/30 font-semibold whitespace-nowrap text-[11px]"
                          >
                            + 注釈
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2 items-center">
                      <select
                        aria-label="A4出力レイアウト"
                        value={selectedEvidence.recipe.layoutMode}
                        onChange={(e) =>
                          void updateEvidenceRecipe(selectedEvidence.id, {
                            ...selectedEvidence.recipe,
                            layoutMode: parseOneOf(
                              e.target.value,
                              EVIDENCE_LAYOUT_OPTIONS,
                              'raw-a4-sequential',
                            ),
                          })
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {SPREAD_LAYOUT_MODE_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center gap-2 min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedEvidence.recipe.stripExifOnExport}
                          onChange={(e) =>
                            void updateEvidenceRecipe(selectedEvidence.id, {
                              ...selectedEvidence.recipe,
                              stripExifOnExport: e.target.checked,
                            })
                          }
                        />
                        <span>提出PDF書き出し時にEXIF・GPSメタデータを削除する</span>
                      </label>
                    </div>

                    {/* Non-Destructive Recipe Layout & Evidence Description Summary */}
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        加工レイアウト適用方針：
                        {LAYOUT_MODE_DESCRIPTIONS[selectedEvidence.recipe.layoutMode]}
                      </div>
                      {selectedRecipeAudit && (
                        <div className="text-slate-600 dark:text-slate-400">
                          証拠説明書自動要約：{maskText(selectedRecipeAudit.summaryText)}
                        </div>
                      )}
                      {selectedRecipeAudit && selectedRecipeAudit.warnings.length > 0 && (
                        <div className="text-amber-800 dark:text-amber-300 font-medium">
                          {selectedRecipeAudit.warnings.map((w) => (
                            <div key={w}>⚠ {w}</div>
                          ))}
                        </div>
                      )}
                    </div>

                    {(selectedEvidence.recipe.redactions.length > 0 ||
                      selectedEvidence.recipe.highlights.length > 0 ||
                      (selectedEvidence.recipe.arrows?.length ?? 0) > 0 ||
                      (selectedEvidence.recipe.annotations?.length ?? 0) > 0) && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
                        {selectedEvidence.recipe.redactions.map((r, idx) => (
                          <div
                            key={`r-${r.page}-${r.x}-${r.y}-${r.width}-${r.height}-${r.reason}`}
                            className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-mono">
                              [黒塗り p{r.page}] ({Math.round(r.x * 100)}%,{Math.round(r.y * 100)}%)
                              — {maskText(r.reason)}
                              {r.basisLawIds && r.basisLawIds.length > 0 && (
                                <span className="ml-1.5 text-indigo-700 dark:text-indigo-300">
                                  [根拠法令: {r.basisLawIds.join(' / ')}]
                                </span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateEvidenceRecipe(selectedEvidence.id, {
                                  ...selectedEvidence.recipe,
                                  redactions: selectedEvidence.recipe.redactions.filter(
                                    (_, i) => i !== idx,
                                  ),
                                })
                              }
                              className="min-h-[44px] px-2 text-red-600 hover:underline shrink-0"
                            >
                              削除
                            </button>
                          </div>
                        ))}
                        {selectedEvidence.recipe.highlights.map((h, idx) => (
                          <div
                            key={`h-${h.page}-${h.x}-${h.y}-${h.width}-${h.height}-${h.label}`}
                            className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-mono text-red-700 dark:text-red-300">
                              [赤枠 p{h.page}] ({Math.round(h.x * 100)}%,{Math.round(h.y * 100)}%) —{' '}
                              {maskText(h.label)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateEvidenceRecipe(selectedEvidence.id, {
                                  ...selectedEvidence.recipe,
                                  highlights: selectedEvidence.recipe.highlights.filter(
                                    (_, i) => i !== idx,
                                  ),
                                })
                              }
                              className="min-h-[44px] px-2 text-slate-500 hover:underline shrink-0"
                            >
                              削除
                            </button>
                          </div>
                        ))}
                        {(selectedEvidence.recipe.arrows ?? []).map((a, idx) => (
                          <div
                            key={a.id}
                            className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-mono text-rose-700 dark:text-rose-300">
                              [矢印 p{a.page}] ({Math.round(a.x1 * 100)}%,{Math.round(a.y1 * 100)}%)
                              → ({Math.round(a.x2 * 100)}%,{Math.round(a.y2 * 100)}%)
                              {a.label ? ` — ${maskText(a.label)}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateEvidenceRecipe(selectedEvidence.id, {
                                  ...selectedEvidence.recipe,
                                  arrows: (selectedEvidence.recipe.arrows ?? []).filter(
                                    (_, i) => i !== idx,
                                  ),
                                })
                              }
                              className="min-h-[44px] px-2 text-slate-500 hover:underline shrink-0"
                            >
                              削除
                            </button>
                          </div>
                        ))}
                        {(selectedEvidence.recipe.annotations ?? []).map((n, idx) => (
                          <div
                            key={n.id}
                            className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-mono text-brand dark:text-sky-300">
                              [注釈 p{n.page}] ({Math.round(n.x * 100)}%,{Math.round(n.y * 100)}%) —{' '}
                              {maskText(n.text)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateEvidenceRecipe(selectedEvidence.id, {
                                  ...selectedEvidence.recipe,
                                  annotations: (selectedEvidence.recipe.annotations ?? []).filter(
                                    (_, i) => i !== idx,
                                  ),
                                })
                              }
                              className="min-h-[44px] px-2 text-slate-500 hover:underline shrink-0"
                            >
                              削除
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* All 7 Sub-Anchors (#pN / @mm:ss-mm:ss / #rowN / #heading / vN / #clauseN / #artN-pM) */}
                {evidenceInspectorTab === 'anchors-links' && (
                  <>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          サブアンカー登録（形式検証済）
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedEvidence.mimeType === 'application/pdf' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnchorType('page');
                                setAnchorRef(`p${redPage}`);
                                setAnchorError(null);
                              }}
                              className="min-h-[44px] px-3 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              #p{redPage}
                            </button>
                          )}
                          {selectedEvidence.category === 'bank-passbook' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnchorType('row');
                                setAnchorRef('row1');
                                setAnchorError(null);
                              }}
                              className="min-h-[44px] px-3 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              通帳行 #row1
                            </button>
                          )}
                          {selectedEvidence.category === 'contract' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnchorType('clause');
                                setAnchorRef('clause1');
                                setAnchorError(null);
                              }}
                              className="min-h-[44px] px-3 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              条項 #clause1
                            </button>
                          )}
                        </div>
                      </div>
                      {anchorError && (
                        <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-[11px] text-red-800 dark:text-red-200">
                          {anchorError}
                        </div>
                      )}
                      <form
                        onSubmit={handleAddAnchor}
                        className="grid grid-cols-1 @[580px]:grid-cols-12 gap-2"
                      >
                        <select
                          aria-label="アンカー種別"
                          value={anchorType}
                          onChange={(e) => {
                            setAnchorType(
                              parseOneOf(e.target.value, SUB_ANCHOR_KIND_OPTIONS, 'page'),
                            );
                            setAnchorError(null);
                          }}
                          className="@[580px]:col-span-3 min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          {PINPOINT_LOCATOR_KIND_CATALOG.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={anchorRef}
                          onChange={(e) => setAnchorRef(e.target.value)}
                          placeholder="例: p2 / 01:24-01:55 / row15 / clause3 / v2"
                          className="@[580px]:col-span-3 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                        />
                        <input
                          type="text"
                          value={anchorNote}
                          onChange={(e) => setAnchorNote(e.target.value)}
                          placeholder="参照メモ（例：支払期日の合意発言）"
                          className="@[580px]:col-span-4 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        />
                        <button
                          type="submit"
                          className="@[580px]:col-span-2 min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-medium flex items-center justify-center gap-1"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>追加</span>
                        </button>
                      </form>
                    </div>

                    {selectedEvidence.subAnchors.length > 0 && (
                      <div className="space-y-1.5 text-xs">
                        {selectedEvidence.subAnchors.map((sa) => (
                          <div
                            key={sa.id}
                            className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                          >
                            <span className="font-mono text-brand dark:text-sky-300">
                              {selectedEvidence.id}
                              {sa.anchor}
                            </span>
                            <span className="text-slate-600 dark:text-slate-400 truncate">
                              {maskText(sa.summary)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Unified Backlink Inspector Panel (All 10 ID kinds) */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                      <BacklinkInspectorPanel
                        activeCase={activeCase}
                        targetEntityId={selectedEvidence.id}
                        maskText={maskText}
                        onJumpToEntity={onJumpToGraph}
                      />
                    </div>
                  </>
                )}

                {/* Tab 4: Management, Integrity Hash Info & GLK Bidirectional Migration */}
                {evidenceInspectorTab === 'manage' && (
                  <div className="space-y-3 text-xs pt-1">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 font-mono text-[11px] tabular-nums">
                      <div>
                        ファイル名:{' '}
                        {livePseudonymMode
                          ? `保護対象ファイル (${selectedEvidence.mimeType})`
                          : selectedEvidence.fileName}
                      </div>
                      <div>
                        サイズ: {(selectedEvidence.sizeBytes / 1024).toFixed(1)} KB · 種別:{' '}
                        {selectedEvidence.mimeType}
                      </div>
                      <div className="break-all">SHA-256: {selectedEvidence.hashes.sha256}</div>
                      <div className="break-all">SHA-512: {selectedEvidence.hashes.sha512}</div>
                    </div>
                    {!selectedEvidence.softDeleted && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirmation({
                              title: `原本 ${selectedEvidence.id} を共通マスタ（GLK）へ移設しますか？`,
                              description:
                                'Case Key → GLK へ2フェーズ再暗号化して共通基礎証跡へ昇格します。原本を維持したままコピーしたい場合はキャンセル後にコピーをご利用ください。',
                              confirmLabel: 'GLKへ移設する',
                              onConfirm: async () => {
                                const res = await migrateAssetBidirectional({
                                  assetKind: 'evidence',
                                  direction: 'case-to-global',
                                  assetId: selectedEvidence.id,
                                  mode: 'move',
                                });
                                setMigrationNotice(
                                  res.ok
                                    ? `${selectedEvidence.id} を共通マスタ（GLK）へ移設しました（${res.value.targetAssetId}）。`
                                    : res.error.message,
                                );
                              },
                            })
                          }
                          className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" /> 共通(GLK)へ移設
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await migrateAssetBidirectional({
                              assetKind: 'evidence',
                              direction: 'case-to-global',
                              assetId: selectedEvidence.id,
                              mode: 'independent-copy',
                            });
                            setMigrationNotice(
                              res.ok
                                ? `${selectedEvidence.id} を共通マスタ（GLK）へ独立コピーしました（${res.value.targetAssetId}）。`
                                : res.error.message,
                            );
                          }}
                          className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          GLKへ独立コピー
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GOOGLE CANVAS-STYLE AI COLLABORATIVE MARKDOWN EDITOR & OFFICE PREVIEW */}
      {subTab === 'canvas' && (
        <div className="space-y-4">
          {/* Primary Document Selector & Quick Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-2 overflow-x-auto min-w-0 flex-1">
              {activeDocuments.length === 0 ? (
                <span className="text-xs text-slate-500 px-1">
                  まだ作成文書（DOC-）がありません。新規作成または雛形から開始してください。
                </span>
              ) : (
                activeDocuments.map((doc) => (
                  <button
                    key={doc.id}
                    data-entity-id={doc.id}
                    type="button"
                    onClick={() => {
                      setSelectedDocId(doc.id);
                      setAiDiffHunks([]);
                      setAiHunkDecisions({});
                      setAiBaseSnapshot(null);
                      setAiDraftProposal(null);
                      setAiReviewText(null);
                    }}
                    className={`min-h-[44px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                      activeDoc?.id === doc.id
                        ? 'border-brand bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/40 text-brand dark:text-sky-200'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <HumanFirstEntityTitle
                      title={maskText(doc.title)}
                      kindLabel="文書"
                      entityId={doc.id}
                      displayMode="compact"
                      showSubtleId={false}
                    />
                  </button>
                ))
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  openWindow({
                    dedupeKey: 'doc-quick-create:canvas',
                    kind: 'doc-quick-create',
                    title: '新規作成文書（DOC-）を作成',
                  })
                }
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-brand-hover"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>+ クイック文書作成</span>
              </button>
              <button
                type="button"
                onClick={() => setCanvasCreateOpen((prev) => !prev)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {showCanvasCreateBar ? '作成・取込バーを閉じる' : '雛形・Office取込・URL連携'}
              </button>
            </div>
          </div>

          {/* Collapsible Document Bar & Creation / Office Import / Template Picker (D-33 Progressive Disclosure) */}
          {showCanvasCreateBar && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 @[840px]:grid-cols-12 gap-3 items-end">
              <form
                onSubmit={handleCreateDoc}
                className="@[840px]:col-span-8 grid grid-cols-1 @[580px]:grid-cols-12 gap-2"
              >
                <div className="@[580px]:col-span-5">
                  <label
                    htmlFor="new-doc-title"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    新規作成文書（DOC-）
                  </label>
                  <input
                    id="new-doc-title"
                    type="text"
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                    placeholder="例：事実経緯書ドラフト / 通知書案"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="@[580px]:col-span-4">
                  <label
                    htmlFor="ext-doc-url"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Google Docs/Sheets URL（任意）
                  </label>
                  <input
                    id="ext-doc-url"
                    type="url"
                    value={externalDocUrl}
                    onChange={(e) => setExternalDocUrl(e.target.value)}
                    placeholder="https://docs.google.com/..."
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="@[580px]:col-span-3 flex items-end">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>文書作成</span>
                  </button>
                </div>
              </form>

              <div className="@[840px]:col-span-4">
                <span className="block text-[11px] font-medium text-slate-500 mb-1">
                  Word (.docx) / Excel (.xlsx) 読取専用プレビュー取込
                </span>
                <label className="min-h-[44px] px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-center gap-2 text-xs cursor-pointer">
                  <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                  <span>.docx / .xlsx を選択してプレビュー抽出</span>
                  <input
                    type="file"
                    accept=".docx,.xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleOfficePreviewImport(f);
                    }}
                  />
                </label>
              </div>

              {/* Create Working Doc from Global Template (TPL- -> DOC-, REQ-021) */}
              {(globalData.templates ?? []).filter((t) => t.kind === 'document-template').length >
                0 && (
                <div className="@[840px]:col-span-12 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="apply-global-tpl"
                    className="text-[11px] font-medium text-slate-600 dark:text-slate-400 shrink-0"
                  >
                    共通テンプレート（TPL-）から作成:
                  </label>
                  <select
                    id="apply-global-tpl"
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="flex-1 min-w-[200px] min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">テンプレートを選択...</option>
                    {(globalData.templates ?? [])
                      .filter((t) => t.kind === 'document-template')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.id} · {t.title}（{t.category}）
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedTemplateId}
                    onClick={async () => {
                      if (!selectedTemplateId) return;
                      const res = await createDocumentFromGlobalTemplate({
                        templateId: selectedTemplateId,
                        titleOverride: newDocTitle.trim() || undefined,
                      });
                      if (res.ok) {
                        setSelectedDocId(res.value.id);
                        setNewDocTitle('');
                        setCanvasCreateOpen(false);
                        setDocActionMsg(
                          `共通テンプレート ${selectedTemplateId} から ${res.value.id} を作成しました。`,
                        );
                      } else {
                        setDocActionMsg(res.error.message);
                      }
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-brand dark:border-sky-500 text-brand dark:text-sky-300 text-xs font-semibold disabled:opacity-40"
                  >
                    テンプレートから作成
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2-Pane Canvas Editor (Left: Markdown Editor + ID Citation, Right: BYO-AI Hunk Diff Review) */}
          {activeDoc && (
            <div className="grid grid-cols-1 @[840px]:grid-cols-12 gap-4 items-start">
              <div className="@[840px]:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold flex items-center gap-2">
                    <span className="font-mono text-brand dark:text-sky-300">{activeDoc.id}</span>
                    <span>{maskText(activeDoc.title)}</span>
                    <span className="text-slate-400 font-mono">v{activeDoc.versions.length}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirmation({
                          title: `${activeDoc.id} を不変原本（E-）へ昇格しますか？`,
                          description:
                            '現時点の本文スナップショットに SHA-256 / SHA-512 ハッシュを付与し、改ざん不可の提出用原本（E-）として登録します。元の DOC- は引き続き編集可能です。',
                          confirmLabel: '原本（E-）へ昇格',
                          onConfirm: async () => {
                            await promoteDocToImmutableEvidence(activeDoc.id);
                          },
                        })
                      }
                      className="min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>原本 E- へ昇格</span>
                    </button>
                  </div>
                </div>

                {/* Secondary Document Management Actions (Progressive Disclosure) */}
                <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-2.5 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300 select-none">
                    移設・雛形化・ゴミ箱（GLK移設 / TPL雛形化 / 論理削除）
                  </summary>
                  <div className="mt-2.5 space-y-2.5">
                    {activeDoc.docKind === 'markdown' && (
                      <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={templateSanitizePii}
                          onChange={(e) => setTemplateSanitizePii(e.target.checked)}
                        />
                        <span>
                          共通テンプレート化時に仮名ルールを自動適用して固有名詞を除去する
                        </span>
                      </label>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirmation({
                            title: `文書 ${activeDoc.id} を共通マスタ（GLK）へ移設しますか？`,
                            description:
                              'Case Key → GLK へ2フェーズ再暗号化して共通基礎文書へ移設します。',
                            confirmLabel: 'GLKへ移設',
                            onConfirm: async () => {
                              const res = await migrateAssetBidirectional({
                                assetKind: 'document',
                                direction: 'case-to-global',
                                assetId: activeDoc.id,
                                mode: 'move',
                              });
                              setDocActionMsg(
                                res.ok
                                  ? `${activeDoc.id} を共通マスタ（GLK）へ移設しました（${res.value.targetAssetId}）。`
                                  : res.error.message,
                              );
                            },
                          })
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs inline-flex items-center gap-1"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" /> 共通(GLK)へ移設
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await migrateAssetBidirectional({
                            assetKind: 'document',
                            direction: 'case-to-global',
                            assetId: activeDoc.id,
                            mode: 'independent-copy',
                          });
                          setDocActionMsg(
                            res.ok
                              ? `${activeDoc.id} を共通マスタ（GLK）へ独立コピーしました（${res.value.targetAssetId}）。`
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        GLKへコピー
                      </button>
                      {activeDoc.docKind === 'markdown' && (
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirmation({
                              title: `文書 ${activeDoc.id} を共通テンプレート（TPL-）へ雛形化しますか？`,
                              description: templateSanitizePii
                                ? '登録済み仮名ルールをタイトルと本文に自動適用し、残存PIIを検査した上で GLK 共通テンプレートとして保存します。'
                                : '仮名化を適用せず本文をそのまま GLK 共通テンプレートとして保存します（残存PII検査は実行されます）。',
                              confirmLabel: 'TPL- として保存',
                              onConfirm: async () => {
                                const res = await convertWorkingDocToGlobalTemplate({
                                  docId: activeDoc.id,
                                  sanitizeWithPseudonyms: templateSanitizePii,
                                });
                                if (res.ok) {
                                  setTemplateResidualWarnings(res.value.residualPiiWarnings);
                                  setDocActionMsg(
                                    `文書 ${activeDoc.id} を共通テンプレート ${res.value.template.id} へ雛形化しました。`,
                                  );
                                } else {
                                  setDocActionMsg(res.error.message);
                                }
                              },
                            })
                          }
                          className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        >
                          共通テンプレート(TPL-)へ雛形化
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirmation({
                            title: `文書 ${activeDoc.id} をゴミ箱へ移動しますか？`,
                            description:
                              '論理削除としてゴミ箱へ移動します。過去版履歴は保持され、いつでも「ゴミ箱」タブから復元できます。',
                            confirmLabel: 'ゴミ箱へ移動',
                            onConfirm: async () => {
                              await transitionEntityTrashState({
                                entityKind: 'document',
                                entityId: activeDoc.id,
                                action: 'move-to-trash',
                              });
                            },
                          })
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> ゴミ箱へ
                      </button>
                    </div>
                  </div>
                </details>

                {docActionMsg && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs">
                    {docActionMsg}
                  </div>
                )}

                {templateResidualWarnings.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 space-y-1">
                    <div className="font-semibold">
                      雛形化後の残存PII警告（{templateResidualWarnings.length}件）：
                    </div>
                    <div className="font-mono text-[11px]">
                      {templateResidualWarnings
                        .slice(0, 5)
                        .map((w) => `${w.kind}: ${w.maskedPreview}`)
                        .join(' / ')}
                    </div>
                  </div>
                )}

                {/* CHK-E05: Word (.docx) / Excel (.xlsx) Checkout & Re-encrypt Checkin Panel */}
                {activeDoc.docKind === 'office-checkout' && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <FileSpreadsheet className="w-4 h-4 text-brand dark:text-sky-400" />
                        <span>
                          Office ファイル管理 ({activeDoc.officeFileName ?? activeDoc.title})
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        状態:{' '}
                        {activeDoc.officeCheckedOutAtIso
                          ? `チェックアウト中 (${activeDoc.officeCheckedOutAtIso.slice(0, 16).replace('T', ' ')})`
                          : '金庫内暗号化保管中'}
                      </span>
                    </div>
                    {activeDoc.officeFileHash && (
                      <div className="font-mono text-[10px] text-slate-500">
                        現在版 SHA-256: {activeDoc.officeFileHash.sha256.slice(0, 20)}…
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          setDocActionMsg(null);
                          const res = await checkoutOfficeDoc(activeDoc.id);
                          setDocActionMsg(
                            res.ok
                              ? `${activeDoc.id} を復号チェックアウトしました。Word / Excel で編集後、下のボタンから再暗号化チェックインしてください。`
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> チェックアウト（復号ダウンロード）
                      </button>
                      <input
                        type="text"
                        value={officeCheckinSummary}
                        onChange={(e) => setOfficeCheckinSummary(e.target.value)}
                        placeholder="チェックイン改訂メモ（例：第3条を修正）"
                        className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <label className="min-h-[44px] px-3 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-sky-50 dark:hover:bg-sky-950/40">
                        <Upload className="w-3.5 h-3.5" />
                        <span>再暗号化チェックイン（旧版保全）</span>
                        <input
                          type="file"
                          accept=".docx,.xlsx,.xls"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleOfficeCheckinFile(activeDoc.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* CHK-E06: Google Docs / Sheets Link & PDF Snapshot Preservation Panel */}
                {activeDoc.docKind === 'google-doc-link' && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        Google Docs / Sheets 連携 ＆ PDF スナップショット原本保全（E-）
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeDoc.externalUrl && (
                          <a
                            href={activeDoc.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 font-medium"
                          >
                            <span>Docs/Sheets を開く</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {deriveGoogleDocsPdfExportUrl(activeDoc.externalUrl) && (
                          <a
                            href={deriveGoogleDocsPdfExportUrl(activeDoc.externalUrl) ?? '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 inline-flex items-center gap-1 font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" /> PDF書き出しリンク
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                        <FileCheck2 className="w-4 h-4" />
                        <span>書き出した PDF を不変原本（E-）としてスナップショット保全</span>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const res = await captureGoogleDocPdfSnapshot(activeDoc.id, f);
                            setDocActionMsg(
                              res.ok
                                ? `PDF スナップショットを不変原本 ${res.value.id} として保全しました（SHA-256 / SHA-512 付与）。`
                                : res.error.message,
                            );
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {(activeDoc.snapshotEvidenceIds ?? []).length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500">保全済みPDFスナップショット:</span>
                        {(activeDoc.snapshotEvidenceIds ?? []).map((evId) => (
                          <button
                            key={evId}
                            type="button"
                            onClick={() => {
                              setSubTab('originals');
                              setSelectedEvidenceId(evId);
                            }}
                            className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 font-mono text-brand dark:text-sky-300 hover:underline"
                          >
                            {evId}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* CHK-E04: All 10 Unified IDs + 7 Sub-Anchors Citation Insertion Palette */}
                <div className="space-y-2 text-[11px] bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">
                      全11種ID・7種サブアンカー挿入:
                    </span>
                    <select
                      aria-label="挿入ID種別"
                      value={paletteCategory}
                      onChange={(e) =>
                        setPaletteCategory(parseOneOf(e.target.value, ENTITY_PREFIX_OPTIONS, 'E'))
                      }
                      className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {ALL_TEN_ID_CATEGORIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label} ({citationPaletteIdsByType[c.code].length})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="付与するサブアンカー"
                      value={paletteSubAnchor}
                      onChange={(e) => setPaletteSubAnchor(e.target.value)}
                      className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    >
                      {SUB_ANCHOR_PRESETS.map((sa) => (
                        <option key={sa.label} value={sa.value}>
                          {sa.label}
                        </option>
                      ))}
                    </select>
                    <div className="ml-auto inline-flex rounded border border-slate-300 dark:border-slate-700 overflow-hidden">
                      {(
                        [
                          { id: 'edit', label: '編集' },
                          { id: 'split', label: '2画面' },
                          { id: 'preview', label: 'プレビュー' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setCanvasViewMode(m.id)}
                          className={`min-h-[44px] px-2.5 font-medium ${
                            canvasViewMode === m.id
                              ? 'bg-brand text-white'
                              : 'bg-white dark:bg-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {citationPaletteIdsByType[paletteCategory].length === 0 ? (
                      <span className="text-slate-400">
                        該当種別の登録IDはまだありません（例: [{paletteCategory}-001
                        {paletteSubAnchor}] を手動入力できます）
                      </span>
                    ) : (
                      citationPaletteIdsByType[paletteCategory].slice(0, 10).map((refId) => (
                        <button
                          key={refId}
                          type="button"
                          onClick={() => handleInsertCitationAtCursor(refId)}
                          className="min-h-[44px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono hover:border-brand"
                        >
                          +[{refId}
                          {paletteSubAnchor}]
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {/* Editor / Split Real-time Safe Markdown Preview */}
                <div
                  className={
                    canvasViewMode === 'split' ? 'grid grid-cols-1 @[680px]:grid-cols-2 gap-3' : ''
                  }
                >
                  {canvasViewMode !== 'preview' && (
                    <textarea
                      ref={canvasTextareaRef}
                      aria-label="Markdown本文エディタ"
                      rows={14}
                      value={activeDoc.content}
                      onChange={(e) => void updateWorkingDocContent(activeDoc.id, e.target.value)}
                      onSelect={(e) => {
                        const t = e.currentTarget;
                        if (t.selectionEnd > t.selectionStart) {
                          setSelectedTextRange({
                            start: t.selectionStart,
                            end: t.selectionEnd,
                            text: t.value.slice(t.selectionStart, t.selectionEnd),
                          });
                        } else {
                          setSelectedTextRange(null);
                        }
                      }}
                      className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs leading-relaxed"
                    />
                  )}
                  {canvasViewMode !== 'edit' && (
                    <SafeMarkdownPreview content={activeDoc.content} maskText={maskText} />
                  )}
                </div>

                {/* Version Snapshot Bar */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={versionSummary}
                    onChange={(e) => setVersionSummary(e.target.value)}
                    placeholder="版保存メモ（例：証拠ID引用を追加）"
                    className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updateWorkingDocContent(
                        activeDoc.id,
                        activeDoc.content,
                        versionSummary.trim() || 'スナップショット保存',
                      );
                      setVersionSummary('');
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    版を保存
                  </button>
                </div>

                {/* Version History & Non-Destructive Rollback (D-09) */}
                {activeDoc.versions.length > 0 && (
                  <details className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <summary className="cursor-pointer font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <History className="w-3.5 h-3.5" />
                      <span>過去版履歴・非破壊巻き戻し（全 {activeDoc.versions.length}版）</span>
                    </summary>
                    <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                      {[...activeDoc.versions].reverse().map((v) => (
                        <div
                          key={`${activeDoc.id}_v${v.version}_${v.savedAtIso}`}
                          className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-brand dark:text-sky-300">
                              v{v.version}
                            </span>{' '}
                            · {v.savedAtIso.slice(0, 16).replace('T', ' ')} ·{' '}
                            <span>{maskText(v.summary)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirmation({
                                title: `${activeDoc.id} を v${v.version} の内容へ非破壊巻き戻ししますか？`,
                                description:
                                  '過去の版履歴は削除されず、v' +
                                  v.version +
                                  ' の内容を新しい最新版として安全に復元します。',
                                confirmLabel: `v${v.version} へ巻き戻す`,
                                onConfirm: async () => {
                                  const res = await rollbackWorkingDocVersion(
                                    activeDoc.id,
                                    v.version,
                                  );
                                  setDocActionMsg(
                                    res.ok
                                      ? `${activeDoc.id} を v${v.version} から非破壊復元しました。`
                                      : res.error.message,
                                  );
                                },
                              })
                            }
                            className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            この版へ巻き戻し
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>

              {/* Right Pane: AI Collaborative Canvas Review, Selection Inline Edit & Hunk Diff */}
              <div className="@[840px]:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Sparkles className="w-4 h-4 text-brand dark:text-sky-400" />
                    <span>Canvas AI 協働編集・選択範囲インライン改稿</span>
                  </div>
                  <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                    {activeAiProfile?.label}
                  </span>
                </div>

                {selectedTextRange && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px] space-y-1.5">
                    <div className="font-semibold text-brand dark:text-sky-300">
                      選択範囲（{selectedTextRange.text.length}文字）をインライン改稿対象に指定中
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-400 truncate">
                      「{maskText(selectedTextRange.text.slice(0, 80))}」
                    </div>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={aiInstruction}
                  onChange={(e) => setAiInstruction(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiPseudonymize}
                      onChange={(e) => setAiPseudonymize(e.target.checked)}
                    />
                    <span>送信前に自動仮名化（推奨）</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTextRange && (
                      <button
                        type="button"
                        disabled={aiBusy || Boolean(canvasAiGuard && !canvasAiGuard.allowed)}
                        onClick={() => void handleRunCanvasAi(true)}
                        className="min-h-[44px] px-3 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        選択範囲のみインライン改稿
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={aiBusy || Boolean(canvasAiGuard && !canvasAiGuard.allowed)}
                      title={
                        canvasAiGuard && !canvasAiGuard.allowed ? canvasAiGuard.reason : undefined
                      }
                      onClick={() => void handleRunCanvasAi(false)}
                      className="min-h-[44px] px-4 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {aiBusy ? '解析中...' : '全文AI差分提案を実行'}
                    </button>
                  </div>
                </div>
                {canvasAiGuard && !canvasAiGuard.allowed && (
                  <div className="p-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-100">
                    {canvasAiGuard.reason}
                  </div>
                )}

                {/* Multi-Turn Canvas Conversation History (REQ-042) */}
                {activeDocHistory.length > 0 && (
                  <div className="space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-950/60">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      <span>
                        AI 対話履歴（{activeDocHistory.length}ターン・次回送信へ自動引き継ぎ）
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCanvasHistoryByDoc((prev) => ({
                            ...prev,
                            [activeDoc.id]: [],
                          }))
                        }
                        className="min-h-[44px] px-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
                      >
                        履歴クリア
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1.5 text-[11px]">
                      {activeDocHistory.map((turn) => (
                        <div
                          key={`${turn.role}_${turn.createdAtIso}_${turn.content.slice(0, 24)}`}
                          className={`p-2 rounded border ${
                            turn.role === 'user'
                              ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                              : 'bg-sky-50/60 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900'
                          }`}
                        >
                          <div className="font-mono text-[10px] text-slate-500 mb-0.5">
                            {turn.role === 'user' ? '利用者依頼' : 'AI提案'} ·{' '}
                            {turn.createdAtIso.slice(11, 19)}
                          </div>
                          <div className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                            {maskText(turn.content)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {aiReviewText && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
                    {maskText(aiReviewText)}
                  </div>
                )}

                {/* Visual Diff Preview (Red Deleted / Green Added) & Per-Hunk Accept/Reject */}
                {aiDiffHunks.length > 0 && aiDraftProposal && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        ビジュアル差分 ＆ ハンク単位の採用 / 却下（{aiDiffHunks.length}件）
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, 'accept' | 'reject'> = {};
                            for (const h of aiDiffHunks) next[h.hunkId] = 'accept';
                            setAiHunkDecisions(next);
                          }}
                          className="min-h-[44px] px-2.5 rounded border border-emerald-600 text-emerald-600 dark:text-emerald-400 font-medium"
                        >
                          すべて採用
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, 'accept' | 'reject'> = {};
                            for (const h of aiDiffHunks) next[h.hunkId] = 'reject';
                            setAiHunkDecisions(next);
                          }}
                          className="min-h-[44px] px-2.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium"
                        >
                          すべて却下
                        </button>
                      </div>
                    </div>

                    {visualDiffLines.length > 0 && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-900">
                        {visualDiffLines.map(({ key, line }) => {
                          if (line.kind === 'context') {
                            return (
                              <div
                                key={key}
                                className="px-2.5 py-0.5 text-slate-500 whitespace-pre-wrap"
                              >
                                {'  '}
                                {maskText(line.lineText)}
                              </div>
                            );
                          }
                          if (line.kind === 'removed') {
                            return (
                              <div
                                key={key}
                                className={`px-2.5 py-0.5 whitespace-pre-wrap ${
                                  line.decision === 'reject'
                                    ? 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                                    : 'bg-red-50/90 dark:bg-red-950/40 text-red-600 dark:text-red-400 line-through'
                                }`}
                              >
                                - {maskText(line.lineText)}
                              </div>
                            );
                          }
                          return (
                            <div
                              key={key}
                              className={`px-2.5 py-0.5 whitespace-pre-wrap ${
                                line.decision === 'reject'
                                  ? 'bg-slate-100 dark:bg-slate-900 text-slate-400 line-through'
                                  : 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              + {maskText(line.lineText)}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {aiDiffHunks.map((h) => {
                      const decision = aiHunkDecisions[h.hunkId] ?? 'pending';
                      return (
                        <div
                          key={h.hunkId}
                          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                            <span>
                              {h.hunkId} · L{h.baseStartLine}–{h.baseEndLine}
                            </span>
                            <span>
                              {decision === 'accept'
                                ? '採用選択済'
                                : decision === 'reject'
                                  ? '却下選択済'
                                  : '未決定'}
                            </span>
                          </div>
                          {h.removedLines.length > 0 && (
                            <pre className="p-2 rounded bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-300 font-mono text-[11px] whitespace-pre-wrap overflow-x-auto line-through">
                              {maskText(h.removedLines.map((l) => `- ${l}`).join('\n'))}
                            </pre>
                          )}
                          {h.addedLines.length > 0 && (
                            <pre className="p-2 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-300 font-mono text-[11px] whitespace-pre-wrap overflow-x-auto">
                              {maskText(h.addedLines.map((l) => `+ ${l}`).join('\n'))}
                            </pre>
                          )}
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleHunkDecision(h.hunkId, 'accept')}
                              className={`min-h-[44px] px-3 rounded-lg font-medium flex items-center gap-1 ${
                                decision === 'accept'
                                  ? 'bg-emerald-600 text-white'
                                  : 'border border-emerald-600 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" /> 採用
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleHunkDecision(h.hunkId, 'reject')}
                              className={`min-h-[44px] px-3 rounded-lg font-medium flex items-center gap-1 ${
                                decision === 'reject'
                                  ? 'bg-red-600 text-white'
                                  : 'border border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" /> 却下
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => void handleCommitCanvasHunks()}
                      className="w-full min-h-[44px] px-4 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover"
                    >
                      選択済みブロックを本文へ適用（非破壊版保存）
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MULTI-CHAT INCREMENTAL DIFF IMPORT (MSG-...) */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 @[840px]:grid-cols-12 gap-5 items-start">
          {showChatImportCol && (
            <form
              onSubmit={handleChatImport}
              className="@[840px]:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 text-sm font-bold">
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>マルチチャット差分取込（重複排除・改変/消失検知）</span>
                </div>
                {activeCase.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setChatImportOpen(false)}
                    aria-label="取込フォームを閉じる"
                    className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
                <select
                  aria-label="チャットプラットフォーム"
                  value={chatPlatform}
                  onChange={(e) =>
                    setChatPlatform(parseOneOf(e.target.value, CHAT_PLATFORM_OPTIONS, 'line'))
                  }
                  className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {CHAT_IMPORT_SOURCE_CATALOG.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={chatThreadId}
                  onChange={(e) => setChatThreadId(e.target.value)}
                  placeholder="スレッドID"
                  className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="chat-tz-select" className="block text-[11px] text-slate-500">
                  元ログのタイムゾーン（UTC正規化変換に使用）
                </label>
                <select
                  id="chat-tz-select"
                  value={chatTzOffset}
                  onChange={(e) => setChatTzOffset(Number(e.target.value))}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                >
                  {CHAT_TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.offsetMinutes} value={tz.offsetMinutes}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={9}
                value={chatRawText}
                onChange={(e) => setChatRawText(e.target.value)}
                placeholder={`例（LINE形式）:\n2026/04/10(金)\n10:15\t相手方\t来月25日までに5万円を必ず振り込みます。\n10:18\t自分\t承知しました。振込先口座を送ります。`}
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
              />
              {chatImportError && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-300">
                  {chatImportError}
                </div>
              )}
              <button
                type="submit"
                disabled={!chatRawText.trim()}
                className="w-full min-h-[44px] rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50"
              >
                差分解析して MSG- として取り込む
              </button>
            </form>
          )}

          <div
            className={`${showChatImportCol ? '@[840px]:col-span-7' : '@[840px]:col-span-12'} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-xs font-bold">
                取り込み済みメッセージ（{activeCase.messages.length}件）
              </h3>
              <button
                type="button"
                onClick={() => setChatImportOpen((prev) => !prev)}
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-brand-hover"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>
                  {showChatImportCol ? '取込フォームを閉じる' : '+ チャットログ差分を取込'}
                </span>
              </button>
            </div>
            {lastChatDiff && (
              <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-xs font-mono">
                前回差分結果: 新規追加 {lastChatDiff.added.length}件 · 重複スキップ{' '}
                {lastChatDiff.skippedDuplicatesCount}件 · 編集検知 {lastChatDiff.edited.length}件 ·
                最新ログ消失検知 {lastChatDiff.missingFromUploadIds.length}件
                {lastChatDiff.aliasSuggestions && lastChatDiff.aliasSuggestions.length > 0
                  ? ` · 名寄せ候補 ${lastChatDiff.aliasSuggestions.length}名`
                  : ''}
              </div>
            )}

            {/* CHK-E09: Chat Sender Alias Reconciliation Panel */}
            {unlinkedChatSenders.length > 0 && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-xs">
                <div className="font-bold flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>
                    人物エイリアス名寄せ候補（未紐づけ発言者 {unlinkedChatSenders.length}名）
                  </span>
                </div>
                {aliasLinkMsg && (
                  <div className="text-[11px] text-brand dark:text-sky-300">{aliasLinkMsg}</div>
                )}
                {allActorsForReconcile.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    「時系列・人物」タブで人物マスタ（ACT-）を登録すると、ここでチャット発言者と名寄せ紐づけできます。
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {unlinkedChatSenders.map((item) => {
                      const chosenActorId =
                        aliasLinkTarget[item.senderRaw] ??
                        item.suggestedActorId ??
                        allActorsForReconcile[0]?.id ??
                        '';
                      return (
                        <div
                          key={item.senderRaw}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold">{maskText(item.senderRaw)}</span>{' '}
                            <span className="font-mono text-[11px] text-slate-500">
                              ({item.count}件の発言)
                            </span>
                            {item.suggestedActorId && (
                              <span className="ml-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                                候補: {item.suggestedActorId}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`${item.senderRaw} の紐づけ先人物`}
                              value={chosenActorId}
                              onChange={(e) =>
                                setAliasLinkTarget((prev) => ({
                                  ...prev,
                                  [item.senderRaw]: e.target.value,
                                }))
                              }
                              className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                            >
                              {allActorsForReconcile.map((act) => (
                                <option key={act.id} value={act.id}>
                                  {act.id} · {livePseudonymMode ? act.aliasName : act.realName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!chosenActorId}
                              onClick={async () => {
                                const res = await linkChatSenderToActor(
                                  item.senderRaw,
                                  chosenActorId,
                                );
                                setAliasLinkMsg(
                                  res.ok
                                    ? `「${maskText(item.senderRaw)}」を ${chosenActorId} へ名寄せ紐づけしました（${res.value.updatedMessageCount}件更新）。`
                                    : res.error.message,
                                );
                              }}
                              className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold whitespace-nowrap"
                            >
                              名寄せ確定
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeCase.messages.length === 0 ? (
              <p className="text-xs text-slate-500">まだチャットログは取り込まれていません。</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[460px] overflow-y-auto text-xs">
                {activeCase.messages.map((m) => (
                  <div
                    key={m.id}
                    data-entity-id={m.id}
                    className={`py-2.5 px-2 space-y-1 rounded ${
                      focusedEntityId === m.id
                        ? 'ring-2 ring-brand bg-sky-50/70 dark:bg-sky-950/40'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                      <span>
                        <strong className="text-brand dark:text-sky-300">{m.id}</strong> ·{' '}
                        {maskText(m.senderRaw)}
                        {m.actorId ? ` [${m.actorId}]` : ''} ·{' '}
                        {m.occurredAtIso.slice(0, 19).replace('T', ' ')} UTC
                        {m.secondSeq > 0 ? ` (#${m.secondSeq})` : ''}
                      </span>
                      <span
                        className={
                          m.status === 'edited'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : m.status === 'missing-in-latest'
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : ''
                        }
                      >
                        {m.status === 'edited'
                          ? '改変検知'
                          : m.status === 'missing-in-latest'
                            ? '最新ログから消失'
                            : '保全済'}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {maskText(m.body)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: UNIFIED 9-ENTITY TRASH MANAGEMENT (REQ-044) */}
      {subTab === 'trash' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Trash2 className="w-4 h-4 text-brand dark:text-sky-400" />
              <span>統合ゴミ箱（全主要9エンティティ対応・復元 / 確認付個別完全消去）</span>
            </div>
            <span className="font-mono text-xs text-slate-500">
              合計 {caseTrashItems.length} 件
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTrashFilterKind('all')}
              className={`min-h-[44px] px-3 rounded-lg border font-medium ${
                trashFilterKind === 'all'
                  ? 'border-brand bg-brand text-white'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              すべて ({caseTrashItems.length})
            </button>
            {TRASH_ENTITY_KIND_ORDER.map((kind) => {
              const count = caseTrashItems.filter((item) => item.entityKind === kind).length;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setTrashFilterKind(kind)}
                  className={`min-h-[44px] px-2.5 rounded-lg border font-medium ${
                    trashFilterKind === kind
                      ? 'border-brand bg-brand text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {TRASH_ENTITY_KIND_LABELS[kind]} ({count})
                </button>
              );
            })}
          </div>

          {trashActionMsg && (
            <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs">
              {trashActionMsg}
            </div>
          )}

          {filteredTrashItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              ゴミ箱に該当する記録はありません。
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredTrashItems.map((item) => (
                <div
                  key={`${item.entityKind}_${item.entityId}`}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-brand dark:text-sky-300">
                        {item.entityId}
                      </span>
                      <span className="text-slate-500">
                        [{TRASH_ENTITY_KIND_LABELS[item.entityKind]}]
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {maskText(item.title)}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3">
                      {item.deletedAtIso && (
                        <span>
                          移動日時: {item.deletedAtIso.slice(0, 16).replace('T', ' ')} UTC
                        </span>
                      )}
                      {item.backlinkCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          他記録からの被参照 {item.backlinkCount} 件
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await transitionEntityTrashState({
                          entityKind: item.entityKind,
                          entityId: item.entityId,
                          action: 'restore-from-trash',
                        });
                        setTrashActionMsg(
                          res.ok
                            ? `${item.entityId} を通常一覧へ復元しました。`
                            : res.error.message,
                        );
                      }}
                      className="min-h-[44px] px-3 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 復元
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirmation({
                          title: `${item.entityId} を完全消去しますか？（復元不可）`,
                          description:
                            item.backlinkCount > 0
                              ? `この記録は他の記録から ${item.backlinkCount} 件参照されています。完全消去を実行すると暗号化データと原本ファイルが完全に削除され、元に戻せません。`
                              : '完全消去を実行すると記録データ（原本証跡の場合は暗号化バイナリを含む）が完全に削除され、元に戻せません。',
                          confirmLabel: '完全消去を実行',
                          tone: 'danger',
                          onConfirm: async () => {
                            const res = await transitionEntityTrashState({
                              entityKind: item.entityKind,
                              entityId: item.entityId,
                              action: 'permanently-delete',
                            });
                            setTrashActionMsg(
                              res.ok ? `${item.entityId} を完全消去しました。` : res.error.message,
                            );
                          },
                        })
                      }
                      className="min-h-[44px] px-3 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 完全消去
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mandatory External Cloud AI Pre-Send Confirmation Modal (REQ-066) */}
      {pendingCanvasCloudSend && (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="外部クラウドAI送信前の仮名化本文確認（キャンバス編集）"
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 shadow-xl text-xs"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold">外部クラウドAIへの送信前最終確認</h3>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  以下の本文を外部API（
                  <code className="font-mono">{pendingCanvasCloudSend.destinationUrl}</code> /
                  モデル: <code className="font-mono">{pendingCanvasCloudSend.model}</code>
                  ）へ送信します。実名・住所・電話番号・口座番号が残っていないか必ずご確認ください。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
              <span>
                対象: {pendingCanvasCloudSend.selectionOnly ? '選択範囲インライン改稿' : '文書全体'}
              </span>
              <span>/</span>
              <span>
                送信前仮名化:{' '}
                {pendingCanvasCloudSend.pseudonymizeBeforeSend ? '有効' : '無効（注意）'}
              </span>
            </div>
            {!pendingCanvasCloudSend.pseudonymizeBeforeSend && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300">
                送信前仮名化がオフになっています。外部クラウドAIへ実名がそのまま送信される恐れがあります。
              </div>
            )}
            {pendingCanvasCloudSend.residualPiiWarnings.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 space-y-1">
                <div className="font-semibold">残存個人情報（PII）の疑いを検知しました：</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {pendingCanvasCloudSend.residualPiiWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
            <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] whitespace-pre-wrap max-h-56 overflow-y-auto">
              {pendingCanvasCloudSend.maskedPreview}
            </pre>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingCanvasCloudSend(null)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  const approvedFn = pendingCanvasCloudSend.onApproved;
                  setPendingCanvasCloudSend(null);
                  void approvedFn();
                }}
                className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
              >
                確認して外部AIへ送信する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory External Cloud AI Pre-Send Confirmation Modal for BYO-AI OCR (REQ-040 / REQ-066) */}
      {pendingOcrCloudSend && (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="外部クラウドAI送信前の確認（BYO-AI OCR補正）"
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 shadow-xl text-xs"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold">外部クラウドAI（OCR補正）への送信前最終確認</h3>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  以下の内容を外部API（
                  <code className="font-mono">{pendingOcrCloudSend.destinationUrl}</code> / モデル:{' '}
                  <code className="font-mono">{pendingOcrCloudSend.model}</code>
                  ）へ送信します。個人情報や未黒塗り画像が含まれていないか必ずご確認ください。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
              <span>モード: {pendingOcrCloudSend.inputMode}</span>
              <span>/</span>
              <span>
                画像添付:{' '}
                {pendingOcrCloudSend.includesImage
                  ? pendingOcrCloudSend.imageRedacted
                    ? 'あり（黒塗り焼込済PNG）'
                    : 'あり（未黒塗り・要注意）'
                  : 'なし（テキストのみ）'}
              </span>
              <span>/</span>
              <span>
                送信前仮名化: {pendingOcrCloudSend.pseudonymizeBeforeSend ? '有効' : '無効（注意）'}
              </span>
            </div>
            {pendingOcrCloudSend.includesImage && !pendingOcrCloudSend.imageRedacted && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300">
                未黒塗りの画像が外部クラウドAIへ送信されます。実名・口座番号が写っている場合はキャンセルし、黒塗り設定またはローカルLLMをご利用ください。
              </div>
            )}
            {pendingOcrCloudSend.residualPiiWarnings.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 space-y-1">
                <div className="font-semibold">残存個人情報（PII）の疑いを検知しました：</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {pendingOcrCloudSend.residualPiiWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
            <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] whitespace-pre-wrap max-h-56 overflow-y-auto">
              {pendingOcrCloudSend.maskedPreview}
            </pre>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingOcrCloudSend(null)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  const approvedFn = pendingOcrCloudSend.onApproved;
                  setPendingOcrCloudSend(null);
                  void approvedFn();
                }}
                className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
              >
                確認して外部AIへ送信する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
