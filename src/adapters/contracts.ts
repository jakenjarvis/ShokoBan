/**
 * 証拠番（ShokoBan）Phase 1 & 2 確定境界アダプター契約（SSOT）
 *
 * 規約（AGENTS.md）:
 * - すべての境界アダプターは単一責務・非責務・注入ポート・Resultエラー契約を明記する。
 * - HTTP/時刻/乱数はオプション注入ポート（HttpFetchPort / ClockPort / RandomPort）を受け付け、
 *   本番環境ではブラウザ標準APIをデフォルトとし、テスト環境では決定論的モック注入を可能にする。
 * - 平文のサーバーログ出力・Google Driveトークンの永続ストレージ保存を構造的に禁止する。
 */

import type {
  AadContext,
  Argon2Params,
  CascadeEnvelope,
  ClockPort,
  DualHashDigest,
  LawArticleSnapshot,
  OutputPosition,
  PseudonymRule,
  RandomPort,
  ReconciledScheduleStatus,
  Result,
} from '../domain/contracts';

export type HttpFetchPort = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

// ============================================================================
// アダプター1: CryptoClientAdapterContract
// 単一責務（1文）: Web Worker隔離されたArgon2id鍵導出・二重カスケードAEAD JSON暗号化/復号・
//                 二重ハッシュを非同期呼び出しし、Worker非対応または障害時に安全なフォールバックを提供する。
// 非責務: 暗号アルゴリズムの実装本体（src/domainへ委譲）、鍵の永続保管、UI表示。
// ============================================================================

export interface CryptoWorkerPort {
  postMessage(message: unknown): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  terminate(): void;
}

export interface CryptoClientDeps {
  readonly createWorker?: () => CryptoWorkerPort | null;
  readonly rng?: RandomPort;
  readonly timeoutMs?: number;
}

export interface CryptoClientAdapterContract {
  deriveKekAsync(
    passphrase: string,
    params: Argon2Params,
  ): Promise<{ readonly result: Result<Uint8Array>; readonly usedParams: Argon2Params }>;
  encryptJsonAsync(
    payload: unknown,
    dek: Uint8Array,
    context: AadContext,
    blockSize?: number,
  ): Promise<Result<CascadeEnvelope>>;
  decryptJsonAsync<T>(
    envelope: CascadeEnvelope,
    dek: Uint8Array,
    context: AadContext,
  ): Promise<Result<T>>;
  computeDualHashAsync(bytes: Uint8Array): Promise<Result<DualHashDigest>>;
  createDefaultArgon2Params(highMemory?: boolean): Argon2Params;
  generateRandomKey32(): Uint8Array;
  terminateWorker(): void;
}

// ============================================================================
// アダプター2: CloudStorageAdapterContract
// 単一責務（1文）: 暗号化済みペイロードのみをIndexedDB・Google Drive（drive.file）・
//                 Dropbox（PKCE App Folder）・Cloudflare R2/S3（SigV4）へ送受信・削除する。
// 非責務: 平文データの閲覧・暗号化処理、OAuthユーザー確認UIの表示、容量ルーティング判定。
// ============================================================================

export interface DriveQuotaInfo {
  readonly limitBytes: number;
  readonly usageBytes: number;
  readonly freeBytes: number;
}

export interface R2Config {
  readonly endpointUrl: string; // https://<account>.r2.cloudflarestorage.com
  readonly bucket: string;
  readonly region: string; // auto
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface CloudStorageDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly clock?: ClockPort;
  readonly rng?: RandomPort;
}

export interface CloudStorageAdapterContract {
  getGoogleDriveQuota(accessToken: string): Promise<Result<DriveQuotaInfo>>;
  uploadEncryptedToGoogleDrive(
    accessToken: string,
    fileName: string,
    encryptedJsonPayload: string,
  ): Promise<Result<{ readonly fileId: string }>>;
  deleteFromGoogleDrive(accessToken: string, fileId: string): Promise<Result<true>>;
  buildDropboxPkceAuthUrl(
    clientId: string,
    redirectUri: string,
  ): Promise<Result<{ readonly url: string; readonly verifier: string }>>;
  uploadEncryptedToDropbox(
    accessToken: string,
    pathInAppFolder: string,
    encryptedJsonPayload: string,
  ): Promise<Result<{ readonly pathDisplay: string }>>;
  putObjectR2SigV4(
    cfg: R2Config,
    objectKey: string,
    payloadBytes: Uint8Array,
  ): Promise<Result<{ readonly etag: string }>>;
}

// ============================================================================
// アダプター3: EgovAiExportAdapterContract
// 単一責務（1文）: e-Gov法令API v2直接取得（XMLフォールバック付）、仮名化往復パイプライン付
//                 BYO-AI呼び出し、および提出用PDF/Excel/mints ZIP/Office読取専用プレビュー/
//                 オフライン暗号化HTMLの生成を行う。
// 非責務: 開発者AIキーの保持、原本バイナリの改変、法的判断の確定。
// ============================================================================

export interface EgovSearchItem {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
  readonly promulgationDate?: string;
}

export interface RegisteredAiProfile {
  readonly id: string;
  readonly label: string;
  readonly kind: 'local-openai' | 'cloud-openai' | 'browser-local-rules';
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string; // ユーザーのE2EE金庫内のみ保存
  readonly timeoutSeconds?: number;
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: 'auto' | 'native-tools' | 'json-fallback';
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export interface ByoAiCompletionRequest {
  readonly profile: RegisteredAiProfile;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly pseudonymizeBeforeSend: boolean;
  readonly pseudonymRules: readonly PseudonymRule[];
}

export interface ByoAiCompletionResponse {
  readonly responseText: string;
  readonly maskedPromptSent: string;
  readonly residualWarnings: readonly string[];
}

export interface EgovAiExportDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly clock?: ClockPort;
}

export interface EgovAiExportAdapterContract {
  searchEgovLaws(keyword: string): Promise<Result<readonly EgovSearchItem[]>>;
  fetchEgovLawArticle(
    lawId: string,
    lawRefId: string,
    articleNum?: string,
  ): Promise<Result<LawArticleSnapshot>>;
  runByoAiCompletion(params: ByoAiCompletionRequest): Promise<Result<ByoAiCompletionResponse>>;
  detectPdfPasswordProtected(bytes: Uint8Array): Promise<boolean>;
  generateSubmissionSummaryPdf(params: {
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
  }): Promise<Uint8Array>;
  generatePaymentLedgerExcel(params: {
    readonly caseTitle: string;
    readonly reconciled: readonly ReconciledScheduleStatus[];
    readonly delayDamagesYen: number;
    readonly stampDutyYen: number;
  }): Uint8Array;
  generateMintsZipBundle(params: {
    readonly files: readonly {
      readonly name: string;
      readonly content: string | Uint8Array;
      readonly batchIndex: number;
    }[];
  }): Promise<Uint8Array>;
  generateOfflineEncryptedShareHtml(params: {
    readonly title: string;
    readonly envelopeJson: string;
    readonly shareKeyHint: string;
  }): Result<string>;
}

// ============================================================================
// アダプター4: FirebaseAdapterContract
// 単一責務（1文）: Firebase Auth（Googleサインイン＋メモリ内限定Driveトークン）、
//                 オーナー限定ロック（/system/instanceConfig）、BYO Firebase動的切替、
//                 および暗号化チャンク・スコープ限定共有リンクのFirestore送受信を仲介する。
// 非責務: 平文データの構築・復号、Driveトークンの永続保存、オーナー以外の無断許可。
// ============================================================================

export interface InstanceLockStatus {
  readonly claimed: boolean;
  readonly isCurrentUserOwner: boolean;
  readonly allowPublicSignup: boolean;
}

export interface StoredChunkDoc {
  readonly ownerId: string;
  readonly scope: 'global' | 'case';
  readonly caseId: string;
  readonly chunkType: 'vault-config' | 'global-masters' | 'case-index' | 'case-chunk';
  readonly revision: number;
  readonly suite: string;
  readonly aadCanonical: string;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly blockSize: number;
}
