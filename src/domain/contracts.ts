/**
 * 証拠番（ShokoBan）Phase 1 & 2 確定インターフェイス契約（SSOT）
 *
 * 全13純粋ドメイン・暗号部品の型契約、Resultエラー契約、およびドメインモデルを定義する。
 * 規約（AGENTS.md）:
 * - 外部I/O（DOM / fetch / IndexedDB / Firestore / fs）ゼロ
 * - Date.now() / Math.random() への暗黙依存禁止（Clock / CsRNG 注入）
 * - 想定内エラーはすべて Result<T, DomainError> 返却（throw 禁止）
 * - 金銭計算はすべて整数円（yen: number, safe integer）
 */

import type { TemporalExpression } from './common/contracts';

export type { TemporalExpression };

// ============================================================================
// 共通基盤型（Result / Clock / CSPRNG / Error）
// ============================================================================

export type DomainErrorCode =
  | 'INVALID_INPUT'
  | 'OUT_OF_RANGE'
  | 'CRYPTO_AUTH_FAILED'
  | 'CRYPTO_AAD_MISMATCH'
  | 'CRYPTO_INVALID_KEY'
  | 'CRYPTO_OOM_FALLBACK_FAILED'
  | 'MIGRATION_REFERENCED_BY_OTHER_CASES'
  | 'DUPLICATE_ID'
  | 'INVALID_ID_FORMAT'
  | 'ENTITY_REFERENCED'
  | 'CYCLE_DETECTED'
  | 'BALANCE_MISMATCH'
  | 'PASSWORD_PROTECTED_PDF'
  | 'UNSUPPORTED_CHARACTER'
  | 'PARSE_FAILED'
  | 'UNSUPPORTED_FORMAT_VERSION'
  | 'NO_STORAGE_CAPACITY'
  | 'SYNC_CONFLICT';

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export interface ClockPort {
  nowIso(): string;
  nowEpochMs(): number;
}

export interface RandomPort {
  getBytes(length: number): Uint8Array;
}

// ============================================================================
// 統一ユニークID（全11種）＋ サブアンカー ＋ 枝番
// ============================================================================

export type EntityPrefix =
  | 'E'
  | 'DOC'
  | 'MSG'
  | 'AGR'
  | 'TX'
  | 'EVT'
  | 'CTX'
  | 'CLM'
  | 'ACT'
  | 'LAW'
  | 'DDL';

export interface ParsedEntityRef {
  readonly raw: string;
  readonly prefix: EntityPrefix;
  readonly baseId: string;
  readonly branchNumber?: number;
  readonly subAnchor?: string; // @02:14-02:48 | #p3 | #row12 | #art166-p1
}

export type DataScope = 'global' | 'case';

export type OperationMode = 'local' | 'byo-cloud' | 'byo-firebase' | 'owner-firebase';

export type OutputPosition = 'neutral' | 'plaintiff' | 'defendant';

export type FontSizeScale = 'sm' | 'md' | 'lg';

// ============================================================================
// 部品1: 暗号プリミティブ部品（Double Cascade AEAD + Padding + Dual Hash）
// 責務: 注入Nonce/SaltとHKDF-SHA-512独立2鍵＋全コンテキストAADにより、固定パディング付
//      二重カスケードAEAD（AES-256-GCM×XChaCha20-Poly1305）暗号化/復号と二重ハッシュを実行する。
// 非責務: 鍵の永続保管、ストレージI/O、乱数生成器の暗黙呼出。
// ============================================================================

export const CIPHER_SUITE_VERSION = 'shokoban-cascade-aes256gcm-xchacha20poly1305-v1' as const;
export const CANONICAL_CIPHER_SUITE_VERSION =
  'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305' as const;

export type SupportedCipherSuiteVersion =
  | typeof CIPHER_SUITE_VERSION
  | typeof CANONICAL_CIPHER_SUITE_VERSION;

export interface AadContext {
  readonly tenantUid: string;
  readonly scope: DataScope;
  readonly caseId: string; // global時は "GLOBAL"
  readonly entityType: string;
  readonly entityId: string;
  readonly version: number;
  readonly suite: SupportedCipherSuiteVersion;
}

export interface CascadeEnvelope {
  readonly suite: SupportedCipherSuiteVersion;
  readonly saltBase64: string; // 32B HKDF salt
  readonly aesIvBase64: string; // 12B AES-256-GCM IV
  readonly xchachaNonceBase64: string; // 24B XChaCha20-Poly1305 nonce
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

export interface DualHashDigest {
  readonly sha256: string;
  readonly sha512: string;
}

export interface CryptoPrimitivesContract {
  buildCanonicalAad(context: AadContext): Result<string>;
  deriveCascadeKeys(
    dek: Uint8Array,
    salt: Uint8Array,
  ): Result<{ readonly aesKey: Uint8Array; readonly xchachaKey: Uint8Array }>;
  encryptCascade(
    plaintext: Uint8Array,
    dek: Uint8Array,
    context: AadContext,
    rng: RandomPort,
    blockSize?: number,
  ): Result<CascadeEnvelope>;
  decryptCascade(
    envelope: CascadeEnvelope,
    dek: Uint8Array,
    expectedContext: AadContext,
  ): Result<Uint8Array>;
  computeDualHash(bytes: Uint8Array): Result<DualHashDigest>;
  zeroize(buffer: Uint8Array): void;
}

// ============================================================================
// 部品2: 3層鍵階層＆2フェーズ移設エンジン
// 責務: MVK→GLK/CK/SK→DEKの鍵導出・ラップ/アンラップ・リカバリーキー変換・パスフレーズ
//      変更用MVK再ラップ・他事案参照ガード付2フェーズ双方向移設（GLK⇄CK）計画を生成する。
// 非責務: Firestore/クラウド通信、Web Workerスレッド管理。
// ============================================================================

export interface Argon2Params {
  readonly memoryKiB: number; // 標準 65536 (64MiB), PC推奨 131072, 安全下限 32768
  readonly iterations: number; // 標準 4, フォールバック 6
  readonly parallelism: number; // 1
  readonly saltBase64: string; // 32B
}

export interface WrappedKeyRecord {
  readonly keyId: string;
  readonly envelope: CascadeEnvelope;
}

export interface MigrationPlanRequest {
  readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
  readonly entityId: string;
  readonly entityType: string;
  readonly sourceCaseId: string;
  readonly targetCaseId: string;
  readonly referencingOtherCaseIds: readonly string[];
  readonly hasBinaryBlob: boolean;
}

export interface TwoPhaseMigrationPlan {
  readonly mode: 'move' | 'requires-copy-due-to-shared-refs';
  readonly phases: readonly (
    | 'WRITE_NEW_CIPHERTEXT'
    | 'VERIFY_DUAL_HASH'
    | 'COMMIT_POINTER'
    | 'DELETE_OLD_BLOB'
  )[];
  readonly generateFreshDek: true;
  readonly targetScope: DataScope;
  readonly blockingCaseIds: readonly string[];
}

export interface KeyHierarchyContract {
  deriveKekArgon2id(passphrase: string, params: Argon2Params): Result<Uint8Array>;
  encodeRecoveryKey(rawKey32: Uint8Array): Result<string>;
  decodeRecoveryKey(formatted: string): Result<Uint8Array>;
  wrapKey(
    childKey: Uint8Array,
    parentKey: Uint8Array,
    context: AadContext,
    rng: RandomPort,
  ): Result<WrappedKeyRecord>;
  unwrapKey(
    wrapped: WrappedKeyRecord,
    parentKey: Uint8Array,
    expectedContext: AadContext,
  ): Result<Uint8Array>;
  planBidirectionalMigration(req: MigrationPlanRequest): Result<TwoPhaseMigrationPlan>;
}

// ============================================================================
// 部品3: 統一ID・サブアンカー・枝番＆逆引き整合エンジン
// 責務: 全11種ID・サブアンカー・枝番の形式検証・採番・逆引きグラフ構築・論理削除時の
//      参照影響判定を行う。
// 非責務: UI表示、永続化。
// ============================================================================

export interface CrossRefLink {
  readonly fromId: string;
  readonly toRef: string;
  readonly relationLabel: string;
}

export interface DeletionImpactReport {
  readonly targetId: string;
  readonly canHardDeleteSafely: boolean;
  readonly referencedByIds: readonly string[];
}

export interface UnifiedIdContract {
  parseRef(raw: string): Result<ParsedEntityRef>;
  formatNextId(
    prefix: EntityPrefix,
    existingIds: readonly string[],
    dateYmd?: string,
  ): Result<string>;
  extractRefsFromText(text: string): readonly ParsedEntityRef[];
  buildBacklinks(targetId: string, links: readonly CrossRefLink[]): readonly CrossRefLink[];
  checkDeletionImpact(targetId: string, links: readonly CrossRefLink[]): DeletionImpactReport;
}

// ============================================================================
// 部品4: マルチチャット解析＆差分抽出エンジン
// 責務: 各種チャット/CSVをタイムゾーン正規化し、同一秒連投保護アンカーにより重複除外・
//      新規差分抽出・改変/削除検知・人物エイリアス名寄せ候補を生成する。
// 非責務: ファイル読込、クラウド保存。
// ============================================================================

export type ChatPlatform =
  | 'line'
  | 'sms'
  | 'google-chat'
  | 'slack'
  | 'discord'
  | 'teams'
  | 'x-dm'
  | 'instagram-dm'
  | 'email'
  | 'csv'
  | 'generic-csv'
  | 'other';

export interface ChatMessageRecord {
  readonly id: string; // MSG-YYYYMMDD-NNNN
  readonly threadId: string;
  readonly platform: ChatPlatform;
  readonly occurredAtIso: string; // UTC ISO (秒精度・原本不変)
  readonly secondSeq: number; // 同一秒内連投保護連番（原本不変）
  readonly senderRaw: string; // 送信元（原本不変）
  readonly actorId?: string;
  readonly body: string; // 原本本文（原本不変）
  readonly fingerprint: string; // 改変検知ハッシュ（原本不変）
  readonly status: 'active' | 'edited' | 'missing-in-latest';
  /** REQ-145: 原本不変領域と分離した非破壊整理メタデータ */
  readonly title?: string;
  readonly memo?: string;
  /** REQ-170: 原本発言日時（occurredAtIso）を改変せず保持する任意の時系列整理メタデータ */
  readonly temporalExpression?: TemporalExpression;
  readonly involvedActorIds?: readonly string[];
  readonly linkedRefs?: readonly string[];
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface ChatDiffResult {
  readonly added: readonly ChatMessageRecord[];
  readonly skippedDuplicatesCount: number;
  readonly edited: readonly {
    readonly existingId: string;
    readonly previousBody: string;
    readonly newBody: string;
  }[];
  readonly missingFromUploadIds: readonly string[];
  readonly discoveredSenders: readonly string[];
  readonly aliasSuggestions?: readonly {
    readonly senderRawName: string;
    readonly suggestedActorId: string | null;
  }[];
}

export interface MultiChatDiffContract {
  parseRawChat(
    rawText: string,
    platform: ChatPlatform,
    threadId: string,
    timezoneOffsetMinutes?: number,
  ): Result<readonly Omit<ChatMessageRecord, 'id' | 'status'>[]>;
  extractIncrementalDiff(
    existingMessages: readonly ChatMessageRecord[],
    incomingParsed: readonly Omit<ChatMessageRecord, 'id' | 'status'>[],
  ): Result<ChatDiffResult>;
}

// ============================================================================
// 部品5: 契約・金銭取引・残高検算＆損害金エンジン（整数円厳密演算）
// 責務: 契約(AGR)からの予定TX展開（月末クランプ付）、通帳残高検算、M:N予定⇄実績充当突合、
//      整数円演算による法定/約定遅延損害金・60万円上限・印紙代・Excel出力表データを算出する。
// 非責務: OCR実行、CSV/XLSXファイルI/O。
// ============================================================================

export type TransactionKind =
  | 'unset'
  | 'scheduled'
  | 'actual-payment'
  | 'partial'
  | 'unpaid'
  | 'one-time'
  | 'refund'
  | 'claim-billing'
  | 'deposit-security'
  | 'expense-cost'
  | 'offset'
  | 'other';

export interface PaymentAgreement {
  readonly id: string; // AGR-001
  readonly title: string;
  readonly startDateYmd: string; // YYYY-MM-DD
  readonly totalInstallments: number;
  readonly dueDayOfMonth: number; // 1..31 (月末クランプ対象)
  readonly amountYen: number; // 正の整数円
  readonly annualInterestRateBps: number; // 例: 300 = 年3.00%
  readonly scheduleType?:
    | 'unset'
    | 'installment'
    | 'lump-sum'
    | 'monthly-recurring'
    | 'milestone'
    | 'on-demand'
    | 'other';
  readonly maturityDateYmd?: string | null;
  readonly terminationClauseRef?: string; // 例: E-001#clause5 または #clause5
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly involvedActorIds?: readonly string[];
  readonly description?: string;
  readonly basisEvidenceId?: string;
  /** REQ-170: 統一日時表現（任意・未設定時は startDateYmd を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface FinancialTransaction {
  readonly id: string; // TX-YYYYMMDD-NNNN
  readonly agreementId?: string;
  readonly title?: string;
  readonly kind: TransactionKind;
  readonly dueDateYmd?: string;
  readonly actualDateYmd?: string;
  readonly recordedAtIso: string;
  readonly amountYen: number; // 整数円
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly involvedActorIds?: readonly string[];
  readonly evidenceRef?: string; // 例: E-003#row12
  readonly messageRef?: string; // 例: MSG-20260425-0001
  readonly memo?: string;
  /** REQ-170: 統一日時表現（任意・未設定時は actualDateYmd / dueDateYmd を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface PaymentAllocation {
  readonly scheduledTxId: string;
  readonly actualTxId: string;
  readonly allocatedYen: number;
}

export interface PassbookRowInput {
  readonly rowNumber: number;
  readonly dateYmd: string;
  readonly description: string;
  readonly depositYen: number;
  readonly withdrawalYen: number;
  readonly reportedBalanceYen: number;
}

export interface BalanceAuditIssue {
  readonly rowNumber: number;
  readonly expectedBalanceYen: number;
  readonly reportedBalanceYen: number;
  readonly diffYen: number;
}

export interface ReconciledScheduleStatus {
  readonly scheduledTxId: string;
  readonly dueDateYmd: string;
  readonly expectedYen: number;
  readonly paidYen: number;
  readonly unpaidYen: number;
  readonly status: 'paid-on-time' | 'paid-late' | 'partial' | 'unpaid';
  readonly delayDays: number;
  readonly linkedActualTxIds: readonly string[];
}

export interface FinancialLedgerContract {
  expandAgreementSchedule(
    agreement: PaymentAgreement,
    recordedAtIso: string,
  ): Result<readonly FinancialTransaction[]>;
  auditPassbookBalances(
    initialBalanceYen: number,
    rows: readonly PassbookRowInput[],
  ): Result<{ readonly valid: boolean; readonly issues: readonly BalanceAuditIssue[] }>;
  reconcilePayments(
    scheduled: readonly FinancialTransaction[],
    actuals: readonly FinancialTransaction[],
    manualAllocations?: readonly PaymentAllocation[],
  ): Result<readonly ReconciledScheduleStatus[]>;
  calculateDelayDamagesYen(params: {
    readonly principalYen: number;
    readonly annualRateBps: number;
    readonly fromDateYmd: string;
    readonly toDateYmd: string;
    readonly dayCountBasis?: 365 | 'actual';
  }): Result<{ readonly days: number; readonly damagesYen: number }>;
  calculateSmallClaimsGuidance(totalClaimYen: number): Result<{
    readonly withinSmallClaimsLimit: boolean;
    readonly recommendedPartialClaimYen: number;
    readonly waivedAmountYen: number;
    readonly stampDutyYen: number;
    readonly ordinaryStampDutyYen: number;
  }>;
}

// ============================================================================
// 部品6: 多尺度時系列・監査履歴・経過期間＆法的期限エンジン
// 責務: 6段階精度発生日と登録日の分離、出来事(EVT)のイミュータブル編集差分履歴追記、
//      LexoRank時期不明挿入と推定レンジ算出、秒〜10年以上適応期間、法的期限残日数を算出する。
// 非責務: Date.now()暗黙参照、UI描画。
// ============================================================================

export type TimePrecision = 'second' | 'minute' | 'date' | 'month' | 'year' | 'unknown';

export interface EventAuditEntry {
  readonly editedAtIso: string;
  readonly field: string;
  readonly beforeValue: string;
  readonly afterValue: string;
  readonly reason?: string;
}

export type PartySide = 'self' | 'opponent' | 'third-party' | 'neutral';

export interface TimelineEvent {
  readonly id: string; // EVT-YYYYMMDD-NNNN
  readonly title: string;
  readonly description: string;
  readonly occurredAt: string | null; // precisionに応じたISO断片 (unknown時null)
  readonly endDateYmd?: string; // 継続行為・期間の終了日（任意・YYYY-MM-DD）
  readonly partySide?: PartySide; // 左右対比タイムライン・陣営区分（任意）
  readonly precision: TimePrecision;
  readonly recordedAtIso: string;
  readonly timelineOrder: string; // LexoRank文字列
  readonly anchorPrevEventId?: string | null;
  readonly anchorNextEventId?: string | null;
  /** REQ-170: 統一日時表現（任意・未設定時は occurredAt / precision / anchorPrevEventId / anchorNextEventId から自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly involvedActorIds: readonly string[];
  readonly linkedRefs: readonly string[];
  readonly auditHistory: readonly EventAuditEntry[];
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export type ContextCategory =
  | 'unset'
  | 'property-condition'
  | 'contract-premise'
  | 'ongoing-state'
  | 'relationship-background'
  | 'other';

export interface ContextRecord {
  readonly id: string; // CTX-001
  readonly title: string;
  readonly description: string;
  readonly category: ContextCategory;
  readonly periodNote?: string;
  readonly occurredAt?: string; // 開始日（任意・YYYY-MM-DD）
  readonly endDateYmd?: string; // 終了日（任意・YYYY-MM-DD）
  /** REQ-170: 統一日時表現（任意・未設定時は occurredAt / periodNote を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly partySide?: PartySide; // 陣営区分（任意）
  readonly involvedActorIds: readonly string[];
  readonly evidenceIds: readonly string[];
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface LegalDeadline {
  readonly id: string; // DDL-YYYYMMDD-NNN
  readonly title: string;
  readonly description?: string;
  readonly dueDateYmd: string;
  readonly lawRef?: string;
  readonly originEventId?: string;
  readonly involvedActorIds?: readonly string[];
  readonly category:
    | 'unset'
    | 'statute-of-limitations'
    | 'exclusion-period'
    | 'appeal'
    | 'submission'
    | 'submission-due'
    | 'court-date'
    | 'court-hearing'
    | 'notice-response'
    | 'cooling-off'
    | 'contract-cancellation'
    | 'payment-due'
    | 'other';
  /** REQ-170: 統一日時表現（任意・未設定時は dueDateYmd を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface AdaptiveDuration {
  readonly text: string;
  readonly isApproximateRange: boolean;
  readonly deltaSecondsMin: number;
  readonly deltaSecondsMax: number;
}

export interface TimelineDurationContract {
  generateOrderKeyBetween(prevKey: string | null, nextKey: string | null): Result<string>;
  inferUnknownRange(prevEvent: TimelineEvent | null, nextEvent: TimelineEvent | null): string;
  formatAdaptiveDuration(
    from: { readonly value: string | null; readonly precision: TimePrecision },
    to: { readonly value: string | null; readonly precision: TimePrecision },
  ): Result<AdaptiveDuration>;
  appendEventAudit(
    event: TimelineEvent,
    patch: { readonly title?: string; readonly description?: string },
    editedAtIso: string,
    reason?: string,
  ): Result<TimelineEvent>;
  evaluateDeadlineRemainingDays(
    deadline: LegalDeadline,
    todayYmd: string,
  ): Result<{
    readonly remainingDays: number;
    readonly urgency: 'expired' | 'urgent' | 'upcoming' | 'normal';
  }>;
}

// ============================================================================
// 部品7: 事実ベース組織/相関図＆ノード整合エンジン
// 責務: グラフ構造管理、孤立主張ノード検知、根拠なし関係線検知、組織図の循環親子検知、
//      および決定論的Mermaid/関係一覧表を生成する。
// 非責務: SVG/Canvas描画、物理レイアウトUI。
// ============================================================================

export type GraphNodeType =
  | 'fact'
  | 'context'
  | 'evidence'
  | 'document'
  | 'claim'
  | 'actor'
  | 'message'
  | 'agreement'
  | 'transaction'
  | 'law'
  | 'deadline';

export interface GraphNode {
  readonly id: string;
  readonly refId: string;
  readonly type: GraphNodeType;
  readonly label: string;
  readonly stance?: 'neutral' | 'self' | 'opponent';
  readonly x: number;
  readonly y: number;
  readonly aiFlags?: readonly {
    readonly id: string;
    readonly severity: 'warn' | 'risk';
    readonly note: string;
    readonly resolved: boolean;
  }[];
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export type GraphEdgeType =
  | 'unset'
  | 'supports'
  | 'contradicts'
  | 'money-flow'
  | 'legal-basis'
  | 'hierarchy'
  | 'causes'
  | 'timeline-next'
  | 'communication'
  | 'affiliated'
  | 'involves'
  | 'relation';

export type GraphEdgeDirection = 'directed' | 'bidirectional' | 'undirected';

export type GraphEdgeAnchorMode = 'auto' | 'border-port' | 'center-clipped';

export interface GraphEdge {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly type: GraphEdgeType;
  readonly label: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
  readonly basisRefs: readonly string[]; // E- / MSG- / TX- / AGR-
  readonly periodLabel?: string; // 例: 2024/04〜2025/03
}

export interface GraphIntegrityReport {
  readonly isolatedClaimNodeIds: readonly string[];
  readonly unbackedRelationEdgeIds: readonly string[];
  readonly draftUsedAsEvidenceEdgeIds: readonly string[];
  readonly hierarchyCycleNodeIds: readonly string[];
}

export interface FactGraphContract {
  auditGraphIntegrity(
    nodes: readonly GraphNode[],
    edges: readonly GraphEdge[],
  ): GraphIntegrityReport;
  generateOrgRelationMermaid(
    mode: 'org-tree' | 'relation-graph',
    nodes: readonly GraphNode[],
    edges: readonly GraphEdge[],
  ): Result<{ readonly mermaid: string; readonly markdownTable: string }>;
}

// ============================================================================
// 部品8: 仮名化マッピング合成＆漏洩検知エンジン
// 責務: 共通/事案PII辞書と人物マスタ（事案側優先）を合成し、最長一致単一パス置換・
//      AI送受信トークン往復復元・残存PII警告・5大漏洩ガード用サニタイズを行う。
// 非責務: AI通信、DOM制御。
// ============================================================================

export interface PseudonymRule {
  readonly id: string;
  readonly realValue: string;
  readonly aliasValue: string;
  readonly scope: DataScope;
  readonly category:
    | 'unset'
    | 'person'
    | 'org'
    | 'address'
    | 'phone'
    | 'email'
    | 'bank'
    | 'bank-account'
    | 'account-id'
    | 'property-vehicle'
    | 'case-ref'
    | 'other';
}

export interface PseudonymizedResult {
  readonly outputText: string;
  readonly appliedCount: number;
  readonly residualPiiWarnings: readonly string[];
}

export interface PseudonymContract {
  mergeRules(
    globalRules: readonly PseudonymRule[],
    caseRules: readonly PseudonymRule[],
  ): readonly PseudonymRule[];
  applyPseudonyms(text: string, mergedRules: readonly PseudonymRule[]): PseudonymizedResult;
  restoreFromPseudonyms(text: string, mergedRules: readonly PseudonymRule[]): string;
  sanitizeProgressMessage(
    rawMessage: string,
    pseudonymMode: boolean,
    mergedRules: readonly PseudonymRule[],
  ): string;
}

// ============================================================================
// 部品9: 非破壊加工レシピ＆原本完全性エンジン
// 責務: 原本SHA-256/512照合（重複検知・一括再検証）、パスワード保護PDF検証、非破壊加工レシピ
//      検証（黒塗りページラスタライズ必須判定・通常ページ透明OCR層判定）を行う。
// 非責務: PDF/画像バイナリ描画。
// ============================================================================

export interface RedactionBox {
  readonly page: number; // 1-indexed
  readonly x: number; // 0..1 normalized
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly reason: string;
  readonly basisLawIds?: readonly string[];
}

export interface HighlightBox {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
}

export interface ArrowAnnotation {
  readonly id: string;
  readonly page: number; // 1-indexed
  readonly x1: number; // 0..1 normalized
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly colorHex?: string;
  readonly label?: string;
}

export interface TextNoteAnnotation {
  readonly id: string;
  readonly page: number; // 1-indexed
  readonly x: number; // 0..1 normalized
  readonly y: number;
  readonly text: string;
  readonly colorHex?: string;
}

export interface PresentationRecipe {
  readonly evidenceId: string;
  readonly stripExifOnExport: boolean;
  readonly layoutMode:
    | 'raw-a4-sequential'
    | 'a3-keep'
    | 'a4-split'
    | 'reference-stitch-with-warning';
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowAnnotation[];
  readonly annotations?: readonly TextNoteAnnotation[];
}

export interface EvidenceIntegrityContract {
  detectDuplicateBySha256(
    incomingSha256: string,
    existing: readonly { readonly id: string; readonly sha256: string }[],
  ): { readonly isDuplicate: boolean; readonly matchedEvidenceId?: string };
  verifyStoredOriginalHash(
    recorded: DualHashDigest,
    recomputed: DualHashDigest,
  ): { readonly intact: boolean; readonly mismatchReason?: string };
  planPdfPageRendering(
    totalPages: number,
    recipe: PresentationRecipe,
    isPasswordProtected: boolean,
  ): Result<{
    readonly rasterizeRedactedPages: readonly number[];
    readonly embedTransparentOcrPages: readonly number[];
    readonly processingSummaryJa: string;
  }>;
}

// ============================================================================
// 部品10: e-Gov 法令構造パーサー＆定型事件類型ガイドエンジン
// 責務: e-Gov API v2 JSON/XMLの正規化ツリー変換・出典生成、およびオフライン動作する
//      少額訴訟の事件類型別必要証拠チェックリスト・主要簡裁プリセット検索を提供する。
// 非責務: HTTP通信、AI解説生成。
// ============================================================================

export interface LawArticleSnapshot {
  readonly lawRefId: string; // LAW-001
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
  readonly articleNum: string;
  readonly articleCaption: string;
  readonly paragraphs: readonly string[];
  readonly revisionDate?: string;
  readonly attribution: string;
}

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

export interface ChecklistEvaluation {
  readonly disputeType: DisputeTypeKey;
  readonly title: string;
  readonly requiredItems: readonly {
    readonly key: string;
    readonly label: string;
    readonly fulfilled: boolean;
    readonly tip: string;
  }[];
  readonly missingLabels: readonly string[];
  readonly smallClaimsAnnualLimitNote: string;
}

export interface EgovAndGuideContract {
  parseEgovLawPayload(
    rawPayload: unknown,
    format: 'json' | 'xml',
    lawRefId: string,
    targetArticleNum?: string,
  ): Result<LawArticleSnapshot>;
  evaluateDisputeChecklist(
    disputeType: DisputeTypeKey,
    availableEvidenceTitles: readonly string[],
  ): ChecklistEvaluation;
  searchSummaryCourts(query: string): readonly {
    readonly name: string;
    readonly prefecture: string;
    readonly postageHintYen: number;
    readonly officialLookupUrl: string;
  }[];
}

// ============================================================================
// 部品11: Markdown Canvas 差分・版管理＆引用エンジン
// 責務: 原文とAI提案の構造Diff算出、ハンク単位の部分適用/却下マージ、版履歴復元、
//      全11種ID引用検証・出力時自動置換、および不変証跡(E)昇格パッケージを生成する。
// 非責務: AI通信、エディタDOM制御。
// ============================================================================

export interface DiffHunk {
  readonly id: string;
  readonly lineStart: number;
  readonly originalLines: readonly string[];
  readonly proposedLines: readonly string[];
  readonly decision: 'pending' | 'accepted' | 'rejected';
}

export interface CanvasDiffContract {
  computeLineHunks(originalMarkdown: string, proposedMarkdown: string): readonly DiffHunk[];
  applyHunkDecisions(originalMarkdown: string, hunks: readonly DiffHunk[]): string;
  replaceCitationsForPosition(
    markdown: string,
    exhibitMap: Readonly<Record<string, string>>,
  ): { readonly output: string; readonly unresolvedRefs: readonly string[] };
}

// ============================================================================
// 部品12: 立場別採番（枝番付）・内容証明＆mints/TreeeS整形エンジン
// 責務: 出力立場×実名/仮名の動的採番（枝番付）、認否一覧構造生成、書記素単位の内容証明
//      整形（20字×26行・不許可文字検証）、厳密100文字以内mintsリネーム＆200MB分割計画を作成。
// 非責務: PDF/ZIP書き出し、ダウンロードI/O。
// ============================================================================

export interface ExhibitNumberingInput {
  readonly evidenceId: string;
  readonly title: string;
  readonly groupKey?: string; // 同一書類の枝番グループ（A4分割・連続スクショ等）
  readonly branchIndex?: number; // 1, 2, ...
  readonly sizeBytes: number;
}

export interface NumberedExhibit {
  readonly evidenceId: string;
  readonly displayLabel: string; // 例: 甲第1号証の1 / 乙第2号証 / 資料1-1
  readonly mintsFileName: string; // 拡張子含め厳密100文字以内
  readonly batchIndex: number; // 200MB分割バッチ番号 (1-indexed)
}

export interface CertifiedMailFormatted {
  readonly pages: readonly (readonly string[])[]; // 各ページ最大26行・各行最大20文字
  readonly totalPages: number;
  readonly warnings: readonly string[];
}

export interface OutputFormattingContract {
  assignExhibitsAndMintsPlan(
    position: OutputPosition,
    items: readonly ExhibitNumberingInput[],
    maxBatchBytes?: number,
  ): Result<readonly NumberedExhibit[]>;
  sanitizeMintsFileName(
    baseName: string,
    extension: string,
    existingNames: ReadonlySet<string>,
  ): Result<string>;
  formatCertifiedMail(rawText: string): Result<CertifiedMailFormatted>;
}

// ============================================================================
// 部品13: マルチクラウドルーター＆非破壊競合解決エンジン
// 責務: 各クラウドの残容量・上限・優先度から保存先ルーティングとフェイルオーバーを決定し、
//      オフライン/マルチデバイス同期時のリビジョン比較から非破壊競合差分保全を判定する。
// 非責務: OAuth認証、HTTP送受信。
// ============================================================================

export type StorageProviderId = 'google-drive' | 'dropbox' | 'r2-s3' | 'indexeddb-local';

export interface ProviderQuotaState {
  readonly providerId: StorageProviderId;
  readonly connected: boolean;
  readonly freeBytes: number;
  readonly maxSingleFileBytes: number;
  readonly priority: number; // 小さいほど優先
}

export interface SyncRevisionState {
  readonly entityId: string;
  readonly baseRevision: number;
  readonly localRevision: number;
  readonly remoteRevision: number;
  readonly localHash: string;
  readonly remoteHash: string;
}

export type SyncResolutionDecision =
  | { readonly action: 'no-op' }
  | { readonly action: 'push-local' }
  | { readonly action: 'pull-remote' }
  | { readonly action: 'preserve-conflict-copy'; readonly conflictCopySuffix: string };

export interface RouterAndSyncContract {
  selectStorageProvider(
    fileSizeBytes: number,
    providers: readonly ProviderQuotaState[],
  ): Result<{
    readonly primary: StorageProviderId;
    readonly fallbackChain: readonly StorageProviderId[];
  }>;
  resolveSyncConflict(state: SyncRevisionState): SyncResolutionDecision;
}
