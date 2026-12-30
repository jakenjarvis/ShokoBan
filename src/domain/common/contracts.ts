/**
 * 共通契約型・ポート定義（Common Contracts SSOT — Phase 2 確定）
 * 参照IF定義書: docs/interfaces/00-common-contracts.md
 * 所属抽象層: pure-logic-boundary (Domain Common)
 */

export type DomainErrorCode =
  | 'INVALID_INPUT'
  | 'INVARIANT_VIOLATION'
  | 'NOT_FOUND'
  | 'DUPLICATE_ENTITY'
  | 'CONFLICT'
  | 'REFERENCED_BY_OTHER_CASE'
  | 'CRYPTO_FAILURE'
  | 'AUTHENTICATION_FAILED'
  | 'AUTHORIZATION_DENIED'
  | 'OWNER_LOCK_MISMATCH'
  | 'SSRF_BLOCKED'
  | 'QUOTA_EXCEEDED'
  | 'SIZE_LIMIT_EXCEEDED'
  | 'PASSWORD_PROTECTED_PDF'
  | 'EXTERNAL_IO_ERROR'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'UNSUPPORTED_FORMAT'
  | 'UNSUPPORTED_FORMAT_VERSION'
  | 'TERMINAL_STATE_LOCKED';

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly field?: string;
  readonly retryable?: boolean;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type Result<T, E extends DomainError = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export interface ClockPort {
  nowIso(): string;
  nowEpochMs(): number;
}

export interface CsprngPort {
  randomBytes(length: number): Uint8Array;
}

export const CIPHER_SUITE_VERSION = 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305' as const;

export type DataFormatSemVer = `${number}.${number}.${number}`;

export interface DataFormatSemVerTuple {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export type OperationMode =
  | 'mode-a-local'
  | 'mode-b-byo-cloud'
  | 'mode-c1-byo-firebase'
  | 'mode-c2-owner-firebase';

export type OutputPosition = 'neutral' | 'plaintiff' | 'defendant';

export type NameDisplayMode = 'real-name' | 'pseudonym';

export type CopyKind = 'original-sei' | 'duplicate-fuku';

export type ThemeMode = 'light' | 'dark' | 'system';

export type EntityKind =
  | 'evidence'
  | 'document'
  | 'message'
  | 'agreement'
  | 'transaction'
  | 'event'
  | 'context'
  | 'claim'
  | 'actor'
  | 'law'
  | 'deadline';

export type ContextCategory =
  | 'unset'
  | 'property-condition'
  | 'contract-premise'
  | 'ongoing-state'
  | 'relationship-background'
  | 'other';

export type GraphEdgeDirection = 'directed' | 'bidirectional' | 'undirected';

export type GraphEdgeAnchorMode = 'auto' | 'border-port' | 'center-clipped';

export type VaultScope = 'global' | 'case';

export type VaultScopeRef =
  | { readonly scope: 'global' }
  | { readonly scope: 'case'; readonly caseId: string };

export interface VaultChunkPath {
  readonly userId: string;
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
}

export interface AadContext {
  readonly tenantUid: string;
  readonly scope: VaultScope;
  readonly caseId: string;
  readonly recordType: string;
  readonly recordId: string;
  readonly keyVersion: number;
}

export interface CascadeEnvelope {
  readonly suite: typeof CIPHER_SUITE_VERSION;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

export interface DualHashDigest {
  readonly sha256: string;
  readonly sha512: string;
}

export type CloudProviderId =
  | 'indexeddb'
  | 'google-drive'
  | 'dropbox'
  | 'cloudflare-r2'
  | 'firebase';

export type DatePrecision = 'second' | 'minute' | 'day' | 'month' | 'year' | 'unknown';

/** 暦日境界・暦日表現の確定 5 精度（REQ-170） */
export type CalendarDatePrecision = 'second' | 'minute' | 'day' | 'month' | 'year';

/** 境界端点の指定方式（暦日 vs 事案内レコード参照） */
export type TemporalBoundKind = 'date' | 'entity';

/**
 * 統一日時境界端点（REQ-170）:
 * 暦日・日時（`kind: 'date'`）または事案内レコード参照（`kind: 'entity'`・全 9 種時系列対象）の判別共用体。
 */
export type TemporalBound =
  | {
      readonly kind: 'date';
      readonly dateText: string;
      readonly precision: CalendarDatePrecision;
      readonly displayLabel?: string;
    }
  | {
      readonly kind: 'entity';
      readonly refId: string;
    };

/** 範囲・相対日時表現の 4 種別（REQ-170） */
export type RelativeTemporalExpressionKind = 'between' | 'after' | 'before' | 'around';

/** 統一日時表現の全 10 種別（暦日 5 種＋範囲・相対 4 種＋未指定 1 種） */
export type TemporalExpressionKind =
  | CalendarDatePrecision
  | RelativeTemporalExpressionKind
  | 'unknown';

/**
 * 統一日時表現（REQ-170）:
 * 判別共用体により、暦日表現・範囲相対表現（between/after/before/around）・未指定（unknown）の
 * 必須境界を型レベルで厳密保証する（オプショナル袋による不正状態を排除）。
 */
export type TemporalExpression =
  | {
      readonly kind: CalendarDatePrecision;
      readonly dateText: string;
      readonly displayLabel?: string;
    }
  | {
      readonly kind: 'between';
      readonly lower: TemporalBound;
      readonly upper: TemporalBound;
    }
  | {
      readonly kind: 'after';
      readonly lower: TemporalBound;
    }
  | {
      readonly kind: 'before';
      readonly upper: TemporalBound;
    }
  | {
      readonly kind: 'around';
      readonly anchor: TemporalBound;
    }
  | {
      readonly kind: 'unknown';
    };

/** 関係マップ双方向同期の対象となる時系列関連エッジ 2 種（他 10 種は非時系列として完全保護・REQ-171） */
export type TemporalSyncEdgeKind = 'timeline-next' | 'causes';

/** 時系列ビューの軸モード（REQ-169 / REQ-172） */
export type TimelineAxisMode = 'calendar' | 'relative-order' | 'empty';

export type PageProcessingMode =
  | 'rasterize-burn-in-no-text-layer'
  | 'preserve-with-transparent-ocr-layer';

export type PaperSizeSpec = 'original' | 'A4' | 'A3';

export interface EvidenceRedactionSummaryItem {
  readonly pageNumber: number;
  readonly reason: string;
  readonly basisLawIds: readonly string[];
}

export interface EvidenceDescriptionRow {
  readonly exhibitLabel: string;
  readonly evidenceId: string;
  readonly title: string;
  readonly sha256: string;
  readonly lastVerifiedAtIso: string | null;
  readonly processingSummary: string;
  readonly basisLawIds: readonly string[];
  readonly auditHistorySummary: string | null;
  readonly redactionDetails?: readonly EvidenceRedactionSummaryItem[];
}
