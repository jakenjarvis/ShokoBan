/**
 * IF契約 D-22: DisputeProcedureGuideEngine (Rev.4)
 * 参照IF定義書: docs/interfaces/D22-dispute-procedure-guide-engine.md
 * 所属抽象層: pure-logic-boundary (domain-legal)
 * Rev.4 (REQ-144, REQ-155): 正規21紛争類型カタログ（既存13キー互換維持＋新規8類型）および
 * 旧互換・誤記エイリアス正規化関数を単一正本として公開。
 */
import type { Result } from '../common/contracts';

export type CanonicalDisputeTypeKey =
  | 'unset'
  | 'loan'
  | 'real-estate-lease-management'
  | 'security-deposit'
  | 'real-estate-neighbor'
  | 'construction-defect'
  | 'sales-contract-defect'
  | 'unpaid-invoice'
  | 'unpaid-wages'
  | 'labor-dismissal-harassment'
  | 'consumer-refund'
  | 'fraud-investment-scam'
  | 'traffic-accident'
  | 'defamation-internet'
  | 'divorce-relationship'
  | 'family-inheritance'
  | 'guarantor-reimbursement'
  | 'contract-breach-damages'
  | 'medical-care-trouble'
  | 'ip-copyright-unfair'
  | 'other';

export type LegacyDisputeTypeKeyAlias =
  | 'general'
  | 'deposit'
  | 'receivable'
  | 'wage'
  | 'traffic'
  | 'consumer-contract'
  | 'defamation-privacy'
  | 'real-estate-lease'
  | 'inheritance-family'
  | 'loan-repayment';

export type DisputeTypeKey = CanonicalDisputeTypeKey | LegacyDisputeTypeKeyAlias;

export interface DisputeTypeCatalogEntry {
  readonly value: CanonicalDisputeTypeKey;
  readonly label: string;
  readonly categoryGroup: string;
}

export const CANONICAL_DISPUTE_TYPE_CATALOG: readonly DisputeTypeCatalogEntry[] = [
  { value: 'unset', label: '未選択・未分類', categoryGroup: '基本' },
  { value: 'loan', label: '貸金返還・立替金', categoryGroup: '金銭・債権' },
  {
    value: 'real-estate-lease-management',
    label: '不動産賃貸借・管理・修繕トラブル',
    categoryGroup: '不動産・住まい',
  },
  {
    value: 'security-deposit',
    label: '敷金返還・原状回復・退去精算',
    categoryGroup: '不動産・住まい',
  },
  {
    value: 'real-estate-neighbor',
    label: '不動産売買・明渡・近隣・境界・騒音',
    categoryGroup: '不動産・住まい',
  },
  {
    value: 'construction-defect',
    label: '建築・リフォーム瑕疵',
    categoryGroup: '不動産・住まい',
  },
  {
    value: 'sales-contract-defect',
    label: '売買・中古車・EC・契約不適合',
    categoryGroup: '取引・契約',
  },
  {
    value: 'unpaid-invoice',
    label: '売掛金・業務委託報酬・請負代金未払',
    categoryGroup: '取引・契約',
  },
  { value: 'unpaid-wages', label: '未払賃金・残業代', categoryGroup: '労働' },
  {
    value: 'labor-dismissal-harassment',
    label: '労働トラブル（解雇・ハラスメント・労災）',
    categoryGroup: '労働',
  },
  {
    value: 'consumer-refund',
    label: '消費者契約・解約・返金トラブル',
    categoryGroup: '取引・契約',
  },
  {
    value: 'fraud-investment-scam',
    label: '詐欺・投資・副業・情報商材トラブル',
    categoryGroup: '消費者・詐欺',
  },
  {
    value: 'traffic-accident',
    label: '交通事故（物損・人身・損害賠償）',
    categoryGroup: '事故・不法行為',
  },
  {
    value: 'defamation-internet',
    label: '名誉毀損・SNS・ネット誹謗中傷・プライバシー侵害',
    categoryGroup: '事故・不法行為',
  },
  {
    value: 'divorce-relationship',
    label: '離婚・不貞慰謝料・親権・養育費・男女トラブル',
    categoryGroup: '家族・相続',
  },
  {
    value: 'family-inheritance',
    label: '相続・遺産分割・遺留分',
    categoryGroup: '家族・相続',
  },
  {
    value: 'guarantor-reimbursement',
    label: '保証人・連帯保証・求償請求',
    categoryGroup: '金銭・債権',
  },
  {
    value: 'contract-breach-damages',
    label: '契約不履行・一般的な損害賠償',
    categoryGroup: '取引・契約',
  },
  {
    value: 'medical-care-trouble',
    label: '医療・介護トラブル',
    categoryGroup: '専門・知財',
  },
  {
    value: 'ip-copyright-unfair',
    label: '知的財産・著作権・不正競争',
    categoryGroup: '専門・知財',
  },
  { value: 'other', label: '一般民事・その他', categoryGroup: '基本' },
] as const;

export const LEGACY_DISPUTE_TYPE_ALIAS_MAP: Readonly<
  Record<LegacyDisputeTypeKeyAlias, CanonicalDisputeTypeKey>
> = {
  general: 'other',
  deposit: 'security-deposit',
  receivable: 'unpaid-invoice',
  wage: 'unpaid-wages',
  traffic: 'traffic-accident',
  'consumer-contract': 'consumer-refund',
  'defamation-privacy': 'defamation-internet',
  'real-estate-lease': 'real-estate-lease-management',
  'inheritance-family': 'family-inheritance',
  'loan-repayment': 'loan',
} as const;

export type JapaneseCourtKind = 'summary' | 'district-main' | 'district-branch' | 'high';

export type ResolvedCourtKind = JapaneseCourtKind | 'other';

export type HighCourtJurisdictionRegion =
  | '札幌'
  | '仙台'
  | '東京'
  | '名古屋'
  | '大阪'
  | '広島'
  | '高松'
  | '福岡';

export interface ChecklistItemEvaluation {
  readonly itemKey: string;
  readonly label: string;
  readonly required: boolean;
  readonly satisfied: boolean;
  readonly matchedEvidenceIds: readonly string[];
  readonly guidanceNote: string;
}

export interface CourtPreset {
  readonly name: string;
  readonly kind: JapaneseCourtKind;
  readonly prefecture: string;
  readonly highCourtRegion: HighCourtJurisdictionRegion;
  readonly municipalityKeywords: readonly string[];
  readonly postageHintYen: number;
  readonly officialLookupUrl: string;
}

export type SummaryCourtPreset = CourtPreset;

export interface CourtSearchFilter {
  readonly query?: string;
  readonly kind?: JapaneseCourtKind | 'all';
  readonly prefecture?: string;
}

export interface CourtCatalogStats {
  readonly summaryCount: number;
  readonly districtMainCount: number;
  readonly districtBranchCount: number;
  readonly highCount: number;
  readonly totalCount: number;
  readonly prefectureCount: number;
}

export const EXPECTED_JAPAN_COURT_COUNTS = {
  summaryCount: 438,
  districtMainCount: 50,
  districtBranchCount: 203,
  highCount: 14,
  totalCount: 705,
  prefectureCount: 47,
} as const;

export type SummaryCourtSelectionInput =
  | {
      readonly mode: 'preset';
      readonly presetName: string;
      readonly postageOverrideYen?: number;
      readonly jurisdictionMemo?: string;
    }
  | {
      readonly mode: 'manual';
      readonly courtName: string;
      readonly courtKind?: ResolvedCourtKind;
      readonly prefecture?: string;
      readonly postageHintYen: number;
      readonly jurisdictionMemo?: string;
    };

export interface ResolvedSummaryCourtSpec {
  readonly mode: 'preset' | 'manual';
  readonly courtName: string;
  readonly courtKind: ResolvedCourtKind;
  readonly prefecture: string;
  readonly postageHintYen: number;
  readonly jurisdictionMemo: string;
  readonly officialLookupUrl: string;
  readonly disclaimer: string;
}

export interface DisputeProcedureGuideEngine {
  evaluateChecklist(
    disputeType: DisputeTypeKey,
    evidences: readonly {
      readonly id: string;
      readonly title: string;
      readonly category: string;
      readonly tags: readonly string[];
    }[],
  ): Result<{
    readonly items: readonly ChecklistItemEvaluation[];
    readonly missingRequiredCount: number;
    readonly disclaimer: string;
  }>;
  evaluateSmallClaimsAnnualLimit(priorFilingsThisYearAtSameCourt: number): Result<{
    readonly maxPerYear: 10;
    readonly remainingCount: number;
    readonly limitReached: boolean;
    readonly guidanceNote: string;
  }>;
  searchSummaryCourts(query: string): readonly SummaryCourtPreset[];
  searchCourts(filter?: CourtSearchFilter): readonly CourtPreset[];
  listPrefectures(): readonly string[];
  getCourtCatalogStats(): CourtCatalogStats;
  resolveSummaryCourtSelection(input: SummaryCourtSelectionInput): Result<ResolvedSummaryCourtSpec>;
  listCanonicalDisputeTypes(): readonly DisputeTypeCatalogEntry[];
  normalizeDisputeTypeKey(raw: string): CanonicalDisputeTypeKey;
  isCanonicalDisputeTypeKey(raw: string): raw is CanonicalDisputeTypeKey;
}
