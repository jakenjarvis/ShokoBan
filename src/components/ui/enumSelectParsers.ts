/**
 * Runtime-validated enum parsers for <select> onChange handlers in UI components.
 * Eliminates unvalidated select-value type assertions across src/components/**.
 */

import type { GraphEdgeKind } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  ChatPlatform,
  DataScope,
  DisputeTypeKey,
  EntityPrefix,
  FinancialTransaction,
  LegalDeadline,
  OperationMode,
  PaymentAgreement,
  PseudonymRule,
  StorageProviderId,
  TimePrecision,
} from '../../domain/contracts';
import type { PassbookImportDirection } from '../../domain/finance/contractPaymentLedgerEngine.contract';
import type { CanonicalAiInsightMode } from '../../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import type {
  ActorRecord,
  ClaimAdmissionStatus,
  ClaimSide,
  EvidenceRecord,
  GlobalTemplateRecord,
} from '../../store/contracts';
import type { RegisteredAiProfile } from '../../store/runtime/uiAdapterBridge';

type SubAnchorKind = 'page' | 'time' | 'row' | 'heading' | 'version' | 'clause' | 'law-art';

export function parseOneOf<T extends string>(raw: string, allowed: readonly T[], fallback: T): T {
  for (const candidate of allowed) {
    if (candidate === raw) {
      return candidate;
    }
  }
  return fallback;
}

export const DATA_SCOPE_OPTIONS: readonly DataScope[] = ['case', 'global'];
export const CLAIM_SIDE_OPTIONS: readonly ClaimSide[] = [
  'self-claim',
  'opponent-allegation',
  'neutral',
];
export const CLAIM_ADMISSION_OPTIONS: readonly ClaimAdmissionStatus[] = [
  'pending',
  'admitted',
  'denied',
  'unknown',
];
export const EVIDENCE_CATEGORY_OPTIONS: readonly EvidenceRecord['category'][] = [
  'unset',
  'contract',
  'bank-passbook',
  'receipt-invoice',
  'chat-export',
  'sns-web',
  'call-log',
  'photo-video',
  'audio',
  'notice',
  'medical-certificate',
  'work-record',
  'official-certificate',
  'memo-diary',
  'other',
];
export const EVIDENCE_LAYOUT_OPTIONS: readonly EvidenceRecord['recipe']['layoutMode'][] = [
  'raw-a4-sequential',
  'a3-keep',
  'a4-split',
  'reference-stitch-with-warning',
];
export const TIME_PRECISION_OPTIONS: readonly TimePrecision[] = [
  'second',
  'minute',
  'date',
  'month',
  'year',
  'unknown',
];
export const ACTOR_KIND_OPTIONS: readonly ActorRecord['kind'][] = [
  'unset',
  'person',
  'organization',
  'department',
  'public-agency',
  'professional',
  'account-anonymous',
  'other',
];
export const TRANSACTION_KIND_OPTIONS: readonly FinancialTransaction['kind'][] = [
  'unset',
  'actual-payment',
  'unpaid',
  'partial',
  'one-time',
  'refund',
  'scheduled',
  'claim-billing',
  'deposit-security',
  'expense-cost',
  'offset',
  'other',
];
export const GRAPH_EDGE_KIND_OPTIONS: readonly GraphEdgeKind[] = [
  'unset',
  'supports',
  'contradicts',
  'money-flow',
  'legal-basis',
  'hierarchy',
  'causes',
  'timeline-next',
  'communication',
  'affiliated',
  'involves',
  'relation',
];
export const ORG_EDGE_KIND_OPTIONS: readonly ('hierarchy' | 'relation' | 'money-flow')[] = [
  'hierarchy',
  'relation',
  'money-flow',
];
export const FLAG_SEVERITY_OPTIONS: readonly ('warn' | 'risk')[] = ['warn', 'risk'];
export const DEADLINE_CATEGORY_OPTIONS: readonly LegalDeadline['category'][] = [
  'unset',
  'statute-of-limitations',
  'exclusion-period',
  'appeal',
  'submission-due',
  'court-date',
  'notice-response',
  'cooling-off',
  'contract-cancellation',
  'payment-due',
  'other',
];
export const PAYMENT_SCHEDULE_OPTIONS: readonly NonNullable<PaymentAgreement['scheduleType']>[] = [
  'unset',
  'installment',
  'lump-sum',
  'monthly-recurring',
  'milestone',
  'on-demand',
  'other',
];
export const DISPUTE_TYPE_OPTIONS: readonly DisputeTypeKey[] = [
  'unset',
  'loan',
  'real-estate-lease-management',
  'security-deposit',
  'real-estate-neighbor',
  'construction-defect',
  'sales-contract-defect',
  'unpaid-invoice',
  'unpaid-wages',
  'labor-dismissal-harassment',
  'consumer-refund',
  'fraud-investment-scam',
  'traffic-accident',
  'defamation-internet',
  'divorce-relationship',
  'family-inheritance',
  'guarantor-reimbursement',
  'contract-breach-damages',
  'medical-care-trouble',
  'ip-copyright-unfair',
  'other',
  'general',
  'deposit',
  'receivable',
  'wage',
  'traffic',
  'consumer-contract',
  'defamation-privacy',
  'real-estate-lease',
  'inheritance-family',
  'loan-repayment',
];
export const OPERATION_MODE_OPTIONS: readonly OperationMode[] = [
  'local',
  'byo-cloud',
  'byo-firebase',
  'owner-firebase',
];
export const PSEUDONYM_CATEGORY_OPTIONS: readonly PseudonymRule['category'][] = [
  'unset',
  'person',
  'org',
  'address',
  'phone',
  'email',
  'bank',
  'bank-account',
  'account-id',
  'property-vehicle',
  'case-ref',
  'other',
];
export const STORAGE_PROVIDER_OPTIONS: readonly StorageProviderId[] = [
  'indexeddb-local',
  'google-drive',
  'dropbox',
  'r2-s3',
];
export const STORAGE_PROVIDER_OR_EMPTY_OPTIONS: readonly (StorageProviderId | '')[] = [
  '',
  'indexeddb-local',
  'google-drive',
  'dropbox',
  'r2-s3',
];
export const GLOBAL_TEMPLATE_KIND_OPTIONS: readonly GlobalTemplateRecord['kind'][] = [
  'document-template',
  'ai-prompt',
];
export const AI_PROFILE_KIND_OPTIONS: readonly RegisteredAiProfile['kind'][] = [
  'local-openai',
  'cloud-openai',
  'browser-local-rules',
];
export const AI_TOOL_CALL_MODE_OPTIONS: readonly ('auto' | 'native-tools' | 'json-fallback')[] = [
  'auto',
  'native-tools',
  'json-fallback',
];
export const AI_INSIGHT_MODE_OPTIONS: readonly CanonicalAiInsightMode[] = [
  'timeline-contradiction',
  'missing-evidence',
  'contract-clause-risk',
  'uncollected-and-limitation-risk',
  'opponent-complaint-issues',
  'audio-transcript-draft',
  'lawyer-consultation-questions',
  'fact-vs-speculation',
  'objective-rewrite',
];
export const ENTITY_PREFIX_OPTIONS: readonly EntityPrefix[] = [
  'E',
  'DOC',
  'MSG',
  'AGR',
  'TX',
  'EVT',
  'CTX',
  'CLM',
  'ACT',
  'LAW',
  'DDL',
];
export const SUB_ANCHOR_KIND_OPTIONS: readonly SubAnchorKind[] = [
  'page',
  'time',
  'row',
  'heading',
  'version',
  'clause',
  'law-art',
];
export const CHAT_PLATFORM_OPTIONS: readonly ChatPlatform[] = [
  'line',
  'sms',
  'google-chat',
  'slack',
  'discord',
  'email',
  'generic-csv',
];
export const EMAIL_ORIENTATION_OPTIONS: readonly (
  | 'a4-portrait-horizontal'
  | 'a4-landscape-vertical'
)[] = ['a4-portrait-horizontal', 'a4-landscape-vertical'];
export const EMAIL_STAMP_EDGE_OPTIONS: readonly ('top' | 'bottom' | 'left' | 'right')[] = [
  'top',
  'bottom',
  'left',
  'right',
];
export const MINTS_PASTE_LIMIT_OPTIONS: readonly ('short-400' | 'long-10000')[] = [
  'short-400',
  'long-10000',
];
export const SHARE_MODE_OPTIONS: readonly ('offline-html' | 'offline-zip' | 'firestore-link')[] = [
  'offline-html',
  'offline-zip',
  'firestore-link',
];
export const SHARE_PERM_OPTIONS: readonly ('view-only' | 'download-allowed')[] = [
  'view-only',
  'download-allowed',
];
export const SHARE_ATTACH_MODE_OPTIONS: readonly ('none' | 'all-safe' | 'selected')[] = [
  'none',
  'all-safe',
  'selected',
];
export const LEAP_YEAR_MODE_OPTIONS: readonly ('fixed-365' | 'actual-year-days')[] = [
  'fixed-365',
  'actual-year-days',
];
export const PASSBOOK_IMPORT_DIRECTION_OPTIONS: readonly PassbookImportDirection[] = [
  'deposits-only',
  'withdrawals-only',
  'both',
];
export const TEXT_IMAGE_DISPLAY_MODE_OPTIONS: readonly (
  | 'text-only'
  | 'image-and-text'
  | 'image-only'
)[] = ['text-only', 'image-and-text', 'image-only'];
