/**
 * Shared types, constants, pure helpers, and canonical D-* / B-* adapters for VaultStore slices.
 * 所属抽象層: orchestrator (store/slices)
 */

import type React from 'react';
import type { ByoAiConnectionTestReport } from '../../adapters/ai/byoAiClient.contract';
import type { DriveQuotaInfo, R2Config, RegisteredAiProfile } from '../../adapters/contracts';
import { browserCsprng } from '../../adapters/crypto/cryptoWorkerClient';
import type { ECertifiedMailDocxOutput } from '../../adapters/export/eCertifiedMailDocxAdapter.contract';
import type {
  FirebaseAuthUserSummary,
  FirestoreEncryptedChunkDoc,
} from '../../adapters/firebase/firebaseVaultGateway.contract';
import { createB03GoogleDriveClient } from '../../adapters/storage/b03GoogleDriveClient';
import { createB04DropboxClient } from '../../adapters/storage/b04DropboxClient';
import { createB05R2SigV4Client } from '../../adapters/storage/b05R2SigV4Client';
import type {
  EgovCacheEntryKind,
  EgovCacheEntryRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import type { R2ConnectionConfig } from '../../adapters/storage/r2SigV4Client.contract';
import type { AiConsultantLiveToolActivity } from '../../domain/ai/aiConsultantToolEngine.contract';
import { base64Codec } from '../../domain/common/base64';
import {
  type AadContext as CanonicalAadContext,
  type CloudProviderId,
  CIPHER_SUITE_VERSION as COMMON_CIPHER_SUITE_VERSION,
  type CascadeEnvelope as CommonCascadeEnvelope,
  type DomainError as CommonDomainError,
  type Result as CommonResult,
  type CsprngPort,
  type EntityKind,
  type NameDisplayMode,
  type TemporalExpression,
} from '../../domain/common/contracts';
import type {
  BackgroundLockPolicy,
  Argon2Params as PolicyArgon2Params,
  ProtectedSessionAction,
  ReauthTimeoutPreset,
} from '../../domain/config/vaultConfigPolicy.contract';
import type {
  AadContext,
  CascadeEnvelope,
  ChatDiffResult,
  ChatPlatform,
  ContextCategory,
  ContextRecord,
  DataScope,
  DisputeTypeKey,
  DomainError,
  DomainErrorCode,
  DualHashDigest,
  EntityPrefix,
  FinancialTransaction,
  GraphEdge,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  GraphNode,
  LawArticleSnapshot,
  LegalDeadline,
  OperationMode,
  OutputPosition,
  ParsedEntityRef,
  PaymentAgreement,
  PaymentAllocation,
  PresentationRecipe,
  PseudonymRule,
  RandomPort,
  Result,
  StorageProviderId,
  TimelineEvent,
  TimePrecision,
  WrappedKeyRecord,
} from '../../domain/contracts';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import { KEY_WRAP_BLOCK_SIZE_BYTES } from '../../domain/crypto/cascadeAeadCipher.contract';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import type {
  FactGraphEdge,
  FactGraphNode,
} from '../../domain/graph/factEvidenceGraphEngine.contract';
import type { WorkspaceSheet } from '../../domain/graph/workspaceSheetEngine.contract';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import type {
  EgovKeywordSearchHit,
  NormalizedLawDocument,
} from '../../domain/legal/egovLawParser.contract';
import type { MigratableAssetKind } from '../../domain/migration/crossCaseMigrationPlanner.contract';
import type {
  ECertifiedMailDocumentPlan,
  ECertifiedMailDraftInput,
} from '../../domain/output/certifiedMailFormatter.contract';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type {
  PseudonymRule as D19PseudonymRule,
  ResidualPiiWarning,
} from '../../domain/privacy/pseudonymMappingEngine.contract';
import type {
  StorageProviderQuota,
  StorageRoutingDecision,
} from '../../domain/sync/multiCloudStorageRouter.contract';
import type { AiConsultantTurnOutcome } from '../../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import type {
  TrashableEntityKind,
  TrashItemSummary,
} from '../../orchestrators/caseWorkspaceOrchestrator.contract';
import type { ShareAttachmentSelection } from '../../orchestrators/submissionAndShareOrchestrator.contract';
import type {
  ActorRecord,
  AiConsultantAppliedUndoRef,
  BackgroundTaskProgress,
  CaseAiPromptRecord,
  CaseRecord,
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  CloudSyncStatusSnapshot,
  EvidenceRecord,
  GlobalTemplateRecord,
  GlobalVaultPayload,
  OfflineSyncQueueRecord,
  ScopedShareRecord,
  SubAnchorBookmark,
  SyncConflictEntry,
  VaultBackupBundlePreview,
  VaultBackupExportResult,
  VaultBackupImportResult,
  VaultKeyHeader,
  WorkingDocumentRecord,
  WorkspaceDeepCopyOptions,
  WorkspaceDeepCopyOutcome,
} from '../contracts';
import type { VaultOrchestratorBundle } from '../runtime/vaultOrchestratorRuntime.contract';
import { vaultKeyLifecycleService } from '../services/vaultKeyLifecycleService';

export const IDB_KEY_HEADER = 'vault_header_v1';
export const IDB_KEY_GLOBAL = 'vault_global_v1';
export const IDB_KEY_VAULT_CONFIG_ENVELOPE = 'vault_config_envelope_v1';
export const VAULT_CONFIG_CHUNK_ID = 'vault-config';
export const IDB_KEY_CASE_PREFIX = 'vault_case_v1_';
export const IDB_KEY_OFFLINE_QUEUE = 'vault_offline_queue_v1';
export const DEFAULT_OFFLOAD_THRESHOLD_BYTES = 262_144;
export const R2_DEFAULT_CONFIGURED_CAP_BYTES = 10 * 1024 * 1024 * 1024;
export const LOCAL_IDB_FALLBACK_CAP_BYTES = 512 * 1024 * 1024;
export const DEFAULT_PROVIDER_PRIORITY: readonly StorageProviderId[] = [
  'google-drive',
  'dropbox',
  'r2-s3',
  'indexeddb-local',
];
export const SS_DRIVE_OAUTH_STATE = 'shokoban_byo_drive_oauth_state';
export const SS_DROPBOX_PKCE_STATE = 'shokoban_dropbox_pkce_state';
export const SS_DROPBOX_PKCE_VERIFIER = 'shokoban_dropbox_pkce_verifier';
export const SS_DROPBOX_PKCE_CLIENT_ID = 'shokoban_dropbox_pkce_client_id';
export const SS_DROPBOX_PKCE_REDIRECT = 'shokoban_dropbox_pkce_redirect';

export const b03DriveClient = createB03GoogleDriveClient();
export const b04DropboxClient = createB04DropboxClient();
export const b05R2Client = createB05R2SigV4Client();

export const makeAad = vaultKeyLifecycleService.buildAad.bind(vaultKeyLifecycleService);

export interface InstanceLockStatus {
  readonly claimed: boolean;
  readonly isCurrentUserOwner: boolean;
  readonly allowPublicSignup: boolean;
}

export type VaultFirebaseUser = FirebaseAuthUserSummary;

export interface ByoOAuthPendingSession {
  readonly provider: 'google-drive' | 'dropbox';
  readonly authorizeUrl: string;
  readonly state: string;
  readonly redirectUri: string;
  readonly clientId: string;
  readonly codeVerifier?: string;
}

export interface CloudMigrationSummary {
  readonly sourceProvider: StorageProviderId;
  readonly targetProvider: StorageProviderId;
  readonly migratedCount: number;
  readonly totalBytes: number;
}

export interface OrphanBlobScanSummary {
  readonly provider: StorageProviderId;
  readonly dryRun: boolean;
  readonly orphanIds: readonly string[];
  readonly deletedCount: number;
}

export interface ConfirmDialogRequest {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly tone?: 'primary' | 'danger';
  readonly onConfirm: () => Promise<void> | void;
}

export interface IntegrityAuditResult {
  readonly checkedAtIso: string;
  readonly totalChecked: number;
  readonly intactCount: number;
  readonly issues: readonly {
    readonly evidenceId: string;
    readonly title: string;
    readonly reason: string;
  }[];
}

export interface KeyRing {
  mvk: Uint8Array | null;
  glk: Uint8Array | null;
  caseKeys: Map<string, Uint8Array>;
}

export interface NoticeBannerState {
  readonly tone: 'info' | 'warn' | 'error';
  readonly message: string;
}

export interface ModeBRemoteChunkWrapper {
  readonly format: 'shokoban-encrypted-chunk-v1';
  readonly scope: DataScope;
  readonly caseId: string;
  readonly chunkId: string;
  readonly revision: number;
  readonly updatedAtIso: string;
  readonly envelope: CascadeEnvelope;
}

export const DEFAULT_AI_PROFILES: readonly RegisteredAiProfile[] = [
  {
    id: 'ai-browser-rules',
    label: 'ブラウザ内ルール監査エンジン（オフライン・無料・API不要）',
    kind: 'browser-local-rules',
    baseUrl: 'local://rules',
    model: 'shokoban-objective-audit-v1',
  },
  {
    id: 'ai-local-ollama',
    label: 'ローカルLLM（Ollama / LM Studio — http://localhost:11434/v1）',
    kind: 'local-openai',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
  },
];

export const DEFAULT_GLOBAL_TEMPLATES: readonly GlobalTemplateRecord[] = [
  {
    id: 'TPL-001',
    kind: 'document-template',
    title: '事実経過書（立場ニュートラル標準雛形）',
    category: '経緯書',
    body: '# 事実経過書\n\n## 1. 事案の概要\n- 発生時期：\n- 関係当事者：\n\n## 2. 時系列の事実関係\n- YYYY/MM/DD：[EVT-...] 出来事の内容（根拠：[E-001]）\n\n## 3. 金銭・契約の経過\n- 契約内容：[AGR-001]\n- 支払実績・未払残高：[TX-...]\n',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'TPL-002',
    kind: 'document-template',
    title: '催告書・通知書ドラフト雛形',
    category: '通知書',
    body: '# 通知書\n\n令和〇年〇月〇日\n\n相手方氏名 殿\n\n通知人氏名\n\n## 請求の趣旨\n本書面到達後14日以内に、未払残金〇〇円を下記口座へお振り込みください。\n\n## 根拠資料\n- [E-001] 契約書\n- [TX-...] 支払履歴\n',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'TPL-003',
    kind: 'ai-prompt',
    title: '客観的事実リライト指示（感情語・憶測除去）',
    category: 'AI指示集',
    body: '以下の文章から感情的表現・主観的評価・憶測を取り除き、「日時・行為者・具体的事実・根拠ID」のみで構成された客観的記述へ改稿案を作成してください。法的助言は行わず表現整理に限定してください。',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
];

export function createInitialGlobalPayload(): GlobalVaultPayload {
  return {
    revision: 1,
    actors: [],
    pseudonymRules: [],
    lawBookmarks: [],
    evidences: [],
    documents: [],
    templates: [...DEFAULT_GLOBAL_TEMPLATES],
    aiProfiles: [...DEFAULT_AI_PROFILES],
    activeAiProfileId: 'ai-browser-rules',
    autoLockMinutes: 15,
    backgroundLockPolicy: '5m',
    reauthTimeoutPreset: 'always',
    fontSize: 'md',
    darkMode: false,
    defaultOutputPosition: 'neutral',
  };
}

export function createEmptyCase(
  id: string,
  title: string,
  disputeType: DisputeTypeKey,
  nowIso: string,
): CaseRecord {
  return {
    id,
    title,
    disputeType,
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    revision: 1,
    actors: [],
    pseudonymRules: [],
    evidences: [],
    documents: [
      {
        id: 'DOC-001',
        title: '事実経過メモ（ドラフト）',
        docKind: 'markdown',
        content:
          '# 事実経過メモ（ドラフト）\n\n- 立場ニュートラルに、客観的な日付・出来事・証跡ID（例：`[E-001]`、`[MSG-20260410-0001]`、`[TX-20260425-0001]`、`[LAW-001]`）を記録してください。\n- 提出用の立場切替（原告／被告／中立）は「出力・共有センター」で行います。\n',
        versions: [
          {
            version: 1,
            savedAtIso: nowIso,
            summary: '初期ドラフト作成',
            content: '# 事実経過メモ（ドラフト）\n',
          },
        ],
        linkedRefs: [],
        updatedAtIso: nowIso,
      },
    ],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    contexts: [],
    deadlines: [],
    claims: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

export function mapCommonErrorCode(code: CommonDomainError['code']): DomainErrorCode {
  switch (code) {
    case 'CRYPTO_FAILURE':
    case 'AUTHENTICATION_FAILED':
    case 'AUTHORIZATION_DENIED':
    case 'OWNER_LOCK_MISMATCH':
      return 'CRYPTO_AUTH_FAILED';
    case 'QUOTA_EXCEEDED':
    case 'SIZE_LIMIT_EXCEEDED':
      return 'NO_STORAGE_CAPACITY';
    case 'CONFLICT':
      return 'SYNC_CONFLICT';
    case 'REFERENCED_BY_OTHER_CASE':
      return 'MIGRATION_REFERENCED_BY_OTHER_CASES';
    case 'PASSWORD_PROTECTED_PDF':
      return 'PASSWORD_PROTECTED_PDF';
    case 'UNSUPPORTED_FORMAT':
      return 'PARSE_FAILED';
    case 'DUPLICATE_ENTITY':
      return 'DUPLICATE_ID';
    default:
      return 'INVALID_INPUT';
  }
}

export function toStoreError(error: CommonDomainError): DomainError {
  return {
    code: mapCommonErrorCode(error.code),
    message: error.message,
    ...(error.details ? { details: error.details } : {}),
  };
}

export function toStoreResult<T>(res: CommonResult<T>): Result<T> {
  if (res.ok) return res;
  return { ok: false, error: toStoreError(res.error) };
}

export function toCommonEnvelope(envelope: CascadeEnvelope): CommonCascadeEnvelope {
  return {
    ...envelope,
    suite: COMMON_CIPHER_SUITE_VERSION,
  };
}

export function storedChunkDocToEnvelope(docData: FirestoreEncryptedChunkDoc): CascadeEnvelope {
  return {
    suite: docData.envelope.suite,
    saltBase64: docData.envelope.saltBase64,
    aesIvBase64: docData.envelope.aesIvBase64,
    xchachaNonceBase64: docData.envelope.xchachaNonceBase64,
    ciphertextBase64: docData.envelope.ciphertextBase64,
    aadCanonical: docData.envelope.aadCanonical,
    blockSize: docData.envelope.blockSize,
  };
}

export function projectCaseGraphForD17(
  graphNodes: readonly GraphNode[],
  graphEdges: readonly GraphEdge[],
): {
  readonly nodes: readonly FactGraphNode[];
  readonly edges: readonly FactGraphEdge[];
} {
  const nodeIdToRef = new Map(graphNodes.map((node) => [node.id, node.refId]));
  const nodes: readonly FactGraphNode[] = graphNodes.map((node) => ({
    id: node.refId,
    entityKind: node.type === 'fact' ? 'event' : node.type,
    label: node.label,
    verificationFlags: (node.aiFlags ?? []).map((flag) => ({
      flagId: flag.id,
      severity: flag.severity === 'risk' ? 'risk' : 'warning',
      note: flag.note,
    })),
  }));
  const edges: readonly FactGraphEdge[] = graphEdges.flatMap((edge) => {
    if (edge.type === 'hierarchy') return [];
    const kind: FactGraphEdge['kind'] = edge.type === 'relation' ? 'involves' : edge.type;
    return [
      {
        edgeId: edge.id,
        fromId: nodeIdToRef.get(edge.sourceId) ?? edge.sourceId,
        toId: nodeIdToRef.get(edge.targetId) ?? edge.targetId,
        kind,
        label: edge.label,
      },
    ];
  });
  return { nodes, edges };
}

export function toR2ConnectionConfig(cfg: R2Config): R2ConnectionConfig {
  return {
    endpointUrl: cfg.endpointUrl,
    bucketName: cfg.bucket,
    region: cfg.region || 'auto',
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
  };
}

export function toCloudProviderId(provider: StorageProviderId): CloudProviderId {
  if (provider === 'indexeddb-local') return 'indexeddb';
  if (provider === 'r2-s3') return 'cloudflare-r2';
  return provider;
}

export function fromCloudProviderId(provider: CloudProviderId): StorageProviderId {
  if (provider === 'google-drive' || provider === 'dropbox') {
    return provider;
  }
  if (provider === 'cloudflare-r2') {
    return 'r2-s3';
  }
  return 'indexeddb-local';
}

export function toD19Category(category: PseudonymRule['category']): D19PseudonymRule['category'] {
  if (category === 'bank') return 'bank-account';
  return category;
}

export function fromD19Category(category: D19PseudonymRule['category']): PseudonymRule['category'] {
  if (category === 'bank-account') return 'bank';
  return category;
}

export function toD19Rule(rule: PseudonymRule): D19PseudonymRule {
  return {
    id: rule.id,
    scope: rule.scope,
    category: toD19Category(rule.category),
    sourceText: rule.realValue,
    replacementText: rule.aliasValue,
  };
}

export function fromD19Rule(rule: D19PseudonymRule): PseudonymRule {
  return {
    id: rule.id,
    realValue: rule.sourceText,
    aliasValue: rule.replacementText,
    scope: rule.scope,
    category: fromD19Category(rule.category),
  };
}

export function allocateNextTemplateId(existingIds: readonly string[]): string {
  let maxNum = 0;
  for (const id of existingIds) {
    const match = /^TPL-(\d+)$/.exec(id.trim());
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `TPL-${String(maxNum + 1).padStart(3, '0')}`;
}

export function parseModeBRemoteChunkWrapper(bytes: Uint8Array): ModeBRemoteChunkWrapper | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ModeBRemoteChunkWrapper>;
    if (
      parsed.format === 'shokoban-encrypted-chunk-v1' &&
      typeof parsed.revision === 'number' &&
      parsed.envelope?.ciphertextBase64 &&
      parsed.envelope?.aadCanonical
    ) {
      return parsed as ModeBRemoteChunkWrapper;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildRandomUrlSafeString(byteLen: number): string {
  const bytes = browserCsprng.getBytes(byteLen);
  return base64Codec
    .encodeBase64(bytes)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

const SHARE_KEY_BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function encodeShareKeyBase32(keyBytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < keyBytes.length; i++) {
    value = (value << 8) | keyBytes[i];
    bits += 8;
    while (bits >= 5) {
      out += SHARE_KEY_BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += SHARE_KEY_BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  const groups = out.match(/.{1,4}/g) ?? [out];
  return `SKB-${groups.join('-')}`;
}

export function getOAuthRedirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

// ============================================================================
// Canonical D-01 / D-02 / D-03 / D-05 / D-19 Compat Bridges (Zero Legacy Imports)
// ============================================================================

function toCanonicalAad(ctx: AadContext): CanonicalAadContext {
  return {
    tenantUid: ctx.tenantUid,
    scope: ctx.scope,
    caseId: ctx.caseId,
    recordType: ctx.entityType,
    recordId: ctx.entityId,
    keyVersion: ctx.version,
  };
}

function toCsprngPort(rng: RandomPort): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      return rng.getBytes(length);
    },
  };
}

export function encryptCascadeCanonical(
  plaintext: Uint8Array,
  dek: Uint8Array,
  context: AadContext,
  rng: RandomPort = browserCsprng,
  blockSize?: number,
): Result<CascadeEnvelope> {
  const res = cascadeAeadCipher.encryptCascade(
    plaintext,
    dek,
    toCanonicalAad(context),
    toCsprngPort(rng),
    blockSize !== undefined ? { blockSize } : undefined,
  );
  return toStoreResult(res);
}

export function decryptCascadeCompat(
  envelope: CascadeEnvelope,
  dek: Uint8Array,
  expectedContext: AadContext,
): Result<Uint8Array> {
  const canonicalAad = toCanonicalAad(expectedContext);
  if (envelope.suite === COMMON_CIPHER_SUITE_VERSION) {
    const res = cascadeAeadCipher.decryptCascade(
      envelope as CommonCascadeEnvelope,
      dek,
      canonicalAad,
    );
    return toStoreResult(res);
  }
  const legacyRes = cascadeAeadCipher.decryptLegacyV1Envelope(
    {
      suite: envelope.suite,
      saltBase64: envelope.saltBase64,
      aesIvBase64: envelope.aesIvBase64,
      xchachaNonceBase64: envelope.xchachaNonceBase64,
      ciphertextBase64: envelope.ciphertextBase64,
      aadCanonical: envelope.aadCanonical,
      blockSize: envelope.blockSize,
    },
    dek,
    {
      suite: envelope.suite,
      tenantUid: expectedContext.tenantUid,
      scope: expectedContext.scope,
      caseId: expectedContext.caseId,
      entityType: expectedContext.entityType,
      entityId: expectedContext.entityId,
      version: expectedContext.version,
    },
  );
  return toStoreResult(legacyRes);
}

export function wrapKeyCanonical(
  childKey: Uint8Array,
  parentKey: Uint8Array,
  context: AadContext,
  rng: RandomPort = browserCsprng,
): Result<WrappedKeyRecord> {
  const enc = encryptCascadeCanonical(childKey, parentKey, context, rng, KEY_WRAP_BLOCK_SIZE_BYTES);
  if (!enc.ok) return enc;
  return {
    ok: true,
    value: {
      keyId: `${context.entityType}:${context.entityId}:v${context.version}`,
      envelope: enc.value,
    },
  };
}

export function unwrapKeyCompat(
  wrapped: WrappedKeyRecord,
  parentKey: Uint8Array,
  expectedContext: AadContext,
): Result<Uint8Array> {
  return decryptCascadeCompat(wrapped.envelope, parentKey, expectedContext);
}

export function computeDualHashCanonical(bytes: Uint8Array): Result<DualHashDigest> {
  return toStoreResult(dualHashDigestEngine.computeDualHash(bytes));
}

export function zeroizeBytes(buffer: Uint8Array): void {
  cascadeAeadCipher.zeroize(buffer);
}

const PREFIX_TO_KIND: Readonly<Record<EntityPrefix, EntityKind>> = {
  E: 'evidence',
  DOC: 'document',
  MSG: 'message',
  AGR: 'agreement',
  TX: 'transaction',
  EVT: 'event',
  CTX: 'context',
  CLM: 'claim',
  ACT: 'actor',
  LAW: 'law',
  DDL: 'deadline',
};

const KIND_TO_PREFIX: Readonly<Record<EntityKind, EntityPrefix>> = {
  evidence: 'E',
  document: 'DOC',
  message: 'MSG',
  agreement: 'AGR',
  transaction: 'TX',
  event: 'EVT',
  context: 'CTX',
  claim: 'CLM',
  actor: 'ACT',
  law: 'LAW',
  deadline: 'DDL',
};

export function formatNextUnifiedId(
  prefix: EntityPrefix,
  existingIds: readonly string[],
  dateYmd?: string,
): Result<string> {
  const kind = PREFIX_TO_KIND[prefix];
  return toStoreResult(unifiedIdAndBacklinkEngine.allocateNextId(kind, existingIds, dateYmd));
}

export function extractUnifiedRefsFromText(text: string): readonly ParsedEntityRef[] {
  const results: ParsedEntityRef[] = [];
  const regex = /\[((?:E|DOC|MSG|AGR|TX|EVT|CLM|ACT|LAW|DDL)-[0-9A-Za-z-]+(?:(?:#|@)[^\]]+)?)\]/g;
  for (const match of text.matchAll(regex)) {
    const raw = match[1];
    if (!raw) continue;
    const parsed = unifiedIdAndBacklinkEngine.parseReference(raw);
    if (!parsed.ok) continue;
    results.push({
      raw,
      prefix: KIND_TO_PREFIX[parsed.value.entityKind],
      baseId: parsed.value.baseId,
      ...(parsed.value.branchNumber !== undefined
        ? { branchNumber: parsed.value.branchNumber }
        : {}),
      ...(parsed.value.subAnchor !== undefined ? { subAnchor: parsed.value.subAnchor.raw } : {}),
    });
  }
  return results;
}

export function mergePseudonymRulesCanonical(
  globalRules: readonly PseudonymRule[],
  caseRules: readonly PseudonymRule[],
): readonly PseudonymRule[] {
  const merged = pseudonymMappingEngine.mergeRules(
    globalRules.map(toD19Rule),
    caseRules.map(toD19Rule),
  );
  if (!merged.ok) {
    return [...globalRules, ...caseRules];
  }
  return merged.value.map(fromD19Rule);
}

export function applyPseudonymsCanonical(
  text: string,
  mergedRules: readonly PseudonymRule[],
): {
  readonly outputText: string;
  readonly appliedCount: number;
  readonly residualPiiWarnings: readonly string[];
} {
  const res = pseudonymMappingEngine.applyPseudonyms(text, mergedRules.map(toD19Rule));
  if (!res.ok) {
    return { outputText: text, appliedCount: 0, residualPiiWarnings: [] };
  }
  return {
    outputText: res.value.outputText,
    appliedCount: res.value.replacementCount,
    residualPiiWarnings: res.value.residualWarnings.map((w) => `${w.kind}: ${w.maskedPreview}`),
  };
}

// ============================================================================
// Internal Shared Bridge passed from VaultProvider to each Domain Slice
// ============================================================================

export interface VaultCoreBridge {
  readonly runtime: VaultOrchestratorBundle;
  readonly keyRingRef: React.MutableRefObject<KeyRing>;
  readonly lastActivityRef: React.MutableRefObject<number>;
  readonly baseSyncedMetaRef: React.MutableRefObject<
    Map<
      string,
      { readonly revision: number; readonly etagOrHash: string; readonly updatedAtIso: string }
    >
  >;
  readonly localCipherTagRef: React.MutableRefObject<Map<string, string>>;
  readonly globalDataRef: React.MutableRefObject<GlobalVaultPayload>;
  readonly casesRef: React.MutableRefObject<readonly CaseRecord[]>;
  readonly headerRef: React.MutableRefObject<VaultKeyHeader | null>;
  readonly offlineSyncQueueRef: React.MutableRefObject<readonly OfflineSyncQueueRecord[]>;

  readonly isBooting: boolean;
  readonly setIsBooting: React.Dispatch<React.SetStateAction<boolean>>;
  readonly hasExistingVault: boolean;
  readonly setHasExistingVault: React.Dispatch<React.SetStateAction<boolean>>;
  readonly isUnlocked: boolean;
  readonly setIsUnlocked: React.Dispatch<React.SetStateAction<boolean>>;
  readonly header: VaultKeyHeader | null;
  readonly setHeader: React.Dispatch<React.SetStateAction<VaultKeyHeader | null>>;
  readonly recoveryKeyJustCreated: string | null;
  readonly setRecoveryKeyJustCreated: React.Dispatch<React.SetStateAction<string | null>>;
  readonly firebaseUser: VaultFirebaseUser | null;
  readonly setFirebaseUser: React.Dispatch<React.SetStateAction<VaultFirebaseUser | null>>;
  readonly driveAccessToken: string | null;
  readonly setDriveAccessToken: React.Dispatch<React.SetStateAction<string | null>>;
  readonly dropboxAccessToken: string | null;
  readonly setDropboxAccessToken: React.Dispatch<React.SetStateAction<string | null>>;
  readonly driveQuota: DriveQuotaInfo | null;
  readonly setDriveQuota: React.Dispatch<React.SetStateAction<DriveQuotaInfo | null>>;
  readonly liveProviderQuotas: readonly StorageProviderQuota[];
  readonly setLiveProviderQuotas: React.Dispatch<
    React.SetStateAction<readonly StorageProviderQuota[]>
  >;
  readonly offlineSyncQueue: readonly OfflineSyncQueueRecord[];
  readonly setOfflineSyncQueue: React.Dispatch<
    React.SetStateAction<readonly OfflineSyncQueueRecord[]>
  >;
  readonly isOnline: boolean;
  readonly ownerLockStatus: InstanceLockStatus | null;
  readonly setOwnerLockStatus: React.Dispatch<React.SetStateAction<InstanceLockStatus | null>>;
  readonly firebaseReachable: boolean | null;
  readonly setFirebaseReachable: React.Dispatch<React.SetStateAction<boolean | null>>;
  readonly syncConflicts: readonly SyncConflictEntry[];
  readonly setSyncConflicts: React.Dispatch<React.SetStateAction<readonly SyncConflictEntry[]>>;
  readonly byoOAuthPending: ByoOAuthPendingSession | null;
  readonly setByoOAuthPending: React.Dispatch<React.SetStateAction<ByoOAuthPendingSession | null>>;
  readonly cloudSyncStatus: CloudSyncStatusSnapshot;
  readonly setCloudSyncStatus: React.Dispatch<React.SetStateAction<CloudSyncStatusSnapshot>>;
  readonly globalData: GlobalVaultPayload;
  readonly setGlobalData: React.Dispatch<React.SetStateAction<GlobalVaultPayload>>;
  readonly cases: readonly CaseRecord[];
  readonly setCases: React.Dispatch<React.SetStateAction<readonly CaseRecord[]>>;
  readonly activeCaseId: string;
  readonly setActiveCaseId: React.Dispatch<React.SetStateAction<string>>;
  readonly activeCase: CaseRecord | null;
  readonly lastReauthVerifiedAtMs: number | null;
  readonly setLastReauthVerifiedAtMs: React.Dispatch<React.SetStateAction<number | null>>;
  readonly isPrivacyCoverActive: boolean;
  readonly setIsPrivacyCoverActive: React.Dispatch<React.SetStateAction<boolean>>;

  // Cross-slice action refs for breaking Session <-> Sync cycle cleanly
  readonly decryptAndLoadVaultRef: React.MutableRefObject<
    (
      keyMaterial: {
        readonly mvk: Uint8Array;
        readonly glk: Uint8Array;
        readonly caseKeys: Map<string, Uint8Array>;
      },
      storedHeader: VaultKeyHeader,
    ) => Promise<Result<true>>
  >;
  readonly lockVaultNowRef: React.MutableRefObject<() => void>;
}

// ============================================================================
// Public VaultContextValue Contract (100% UI Backward-Compatible)
// ============================================================================

export interface VaultContextValue {
  // Status & Gate
  readonly isBooting: boolean;
  readonly hasExistingVault: boolean;
  readonly isUnlocked: boolean;
  readonly header: VaultKeyHeader | null;
  readonly recoveryKeyJustCreated: string | null;
  readonly clearRecoveryKeyBanner: () => void;
  readonly firebaseUser: VaultFirebaseUser | null;
  readonly driveAccessToken: string | null;
  readonly dropboxAccessToken: string | null;
  readonly driveQuota: DriveQuotaInfo | null;
  readonly providerQuotas: readonly StorageProviderQuota[];
  readonly offlineSyncQueue: readonly OfflineSyncQueueRecord[];
  readonly ownerLockStatus: InstanceLockStatus | null;
  readonly firebaseReachable: boolean | null;
  readonly cloudSyncStatus: CloudSyncStatusSnapshot;
  readonly syncConflicts: readonly SyncConflictEntry[];
  readonly byoOAuthPending: ByoOAuthPendingSession | null;

  // Vault Data
  readonly globalData: GlobalVaultPayload;
  readonly cases: readonly CaseRecord[];
  readonly activeCaseId: string;
  readonly activeCase: CaseRecord | null;

  // UI & Live Pseudonym 5 Leak Guards
  readonly livePseudonymMode: boolean;
  readonly setLivePseudonymMode: (on: boolean) => void;
  readonly mergedPseudonymRules: readonly PseudonymRule[];
  readonly residualPiiWarnings: readonly ResidualPiiWarning[];
  readonly maskText: (raw: string) => string;
  readonly tasks: readonly (BackgroundTaskProgress & { readonly displayLabel: string })[];
  readonly runTrackedTask: <T>(
    rawLabel: string,
    work: (setPct: (pct: number, current?: number, total?: number) => void) => Promise<T>,
  ) => Promise<T>;
  readonly noticeBanner: NoticeBannerState | null;
  readonly clearNoticeBanner: () => void;
  readonly confirmDialog: ConfirmDialogRequest | null;
  readonly requestConfirmation: (req: ConfirmDialogRequest) => void;
  readonly closeConfirmDialog: () => void;
  readonly getCurrentIso: () => string;
  readonly getCurrentEpochMs: () => number;

  // Vault Gate Actions
  readonly createNewVault: (params: {
    passphrase: string;
    operationMode: OperationMode;
    highMemoryArgon2?: boolean;
    argon2Params?: Partial<PolicyArgon2Params>;
    autoLockMinutes?: number;
    backgroundLockPolicy?: BackgroundLockPolicy;
  }) => Promise<Result<{ recoveryKey: string }>>;
  readonly unlockVault: (passphrase: string) => Promise<Result<true>>;
  readonly recoverVaultWithKey: (
    recoveryKey: string,
    newPassphrase: string,
  ) => Promise<Result<true>>;
  readonly changeVaultPassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
  ) => Promise<Result<true>>;
  readonly updateVaultArgon2Params: (
    currentPassphrase: string,
    nextParams: PolicyArgon2Params,
  ) => Promise<Result<true>>;
  readonly switchOperationMode: (mode: OperationMode) => Promise<Result<true>>;
  readonly lockVaultNow: () => void;
  readonly deleteLocalVault: () => Promise<Result<true>>;
  readonly signInGoogleAndCheckOwner: (
    requestDriveScope?: boolean,
  ) => Promise<Result<InstanceLockStatus>>;
  readonly signOutGoogle: () => Promise<void>;
  readonly configureByoFirebase: (configJson: string, databaseId?: string) => Promise<Result<true>>;
  readonly isPrivacyCoverActive: boolean;
  readonly activatePrivacyCover: () => void;
  readonly dismissPrivacyCover: (passphrase?: string) => Promise<CommonResult<void>>;
  readonly backgroundLockPolicy: BackgroundLockPolicy;
  readonly updateBackgroundLockPolicy: (
    policy: BackgroundLockPolicy,
  ) => Promise<CommonResult<BackgroundLockPolicy>>;
  readonly reauthTimeoutPreset: ReauthTimeoutPreset;
  readonly lastReauthVerifiedAtMs: number | null;
  readonly evaluateReauthRequired: () => boolean;
  readonly evaluateProtectedActionReauth: (action: ProtectedSessionAction) => boolean;
  readonly requestRealNameDisplay: (passphrase?: string) => Promise<CommonResult<void>>;
  readonly verifyVaultMasterPassphrase: (passphrase: string) => Promise<CommonResult<void>>;
  readonly changeReauthTimeoutPreset: (
    nextPreset: ReauthTimeoutPreset,
    passphrase?: string,
  ) => Promise<
    CommonResult<{
      readonly nextPreset: ReauthTimeoutPreset;
      readonly nextLastVerifiedAtMs: number | null;
      readonly direction: 'tightening' | 'unchanged' | 'relaxing';
    }>
  >;

  // Case Management
  readonly selectCase: (caseId: string) => void;
  readonly createCase: (title: string, disputeType: DisputeTypeKey) => Promise<Result<CaseRecord>>;
  readonly deepCopyCaseWorkspace: (
    options: WorkspaceDeepCopyOptions,
  ) => Promise<Result<WorkspaceDeepCopyOutcome>>;
  readonly updateCaseMeta: (
    patch: Partial<
      Pick<
        CaseRecord,
        | 'title'
        | 'disputeType'
        | 'summary'
        | 'targetCourtName'
        | 'targetCourtKind'
        | 'targetCourtPrefecture'
        | 'targetCourtPostageHintYen'
        | 'targetCourtJurisdictionMemo'
        | 'targetCourtSource'
        | 'certifiedMailDraft'
        | 'eCertifiedMailDraft'
        | 'enforcementMemo'
        | 'hearingCheatSheet'
        | 'preferredStorageProvider'
      >
    >,
  ) => Promise<void>;
  readonly updateCaseWorkspaceSheets: (
    workspaceSheets: readonly WorkspaceSheet[],
    activeWorkspaceSheetId: string,
  ) => Promise<void>;
  readonly setCasePreferredStorageProvider: (
    caseId: string,
    provider: StorageProviderId | null,
  ) => Promise<void>;
  readonly cryptographicShredCase: (caseId: string) => Promise<Result<true>>;

  // Module 1: Evidence & Working Documents & Chat
  readonly ingestEvidenceFile: (params: {
    file: File;
    title: string;
    category: EvidenceRecord['category'];
    groupKey?: string;
    branchIndex?: number;
    ocrText?: string;
  }) => Promise<Result<{ evidence: EvidenceRecord; duplicateOfId?: string }>>;
  readonly updateEvidenceRecipe: (
    evidenceId: string,
    recipe: PresentationRecipe,
    ocrText?: string,
  ) => Promise<void>;
  readonly updateEvidenceMetadata: (
    evidenceId: string,
    patch: {
      readonly title?: string;
      readonly category?: EvidenceRecord['category'];
      readonly description?: string;
      readonly groupKey?: string;
      readonly branchIndex?: number;
      readonly involvedActorIds?: readonly string[];
      readonly linkedRefs?: readonly string[];
    },
  ) => Promise<Result<EvidenceRecord>>;
  readonly normalizeLegacyActorEdgesToAttributes: () => Promise<
    Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>
  >;
  readonly addSubAnchorToEvidence: (
    evidenceId: string,
    bookmark: Omit<SubAnchorBookmark, 'id'>,
  ) => Promise<void>;
  readonly getDecryptedEvidenceBytes: (
    evidenceId: string,
  ) => Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }>
  >;
  readonly toggleSoftDeleteEvidence: (evidenceId: string, deleted: boolean) => Promise<void>;
  readonly listCaseTrashItems: () => readonly TrashItemSummary[];
  readonly transitionEntityTrashState: (params: {
    readonly entityKind: TrashableEntityKind;
    readonly entityId: string;
    readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
  }) => Promise<
    Result<{
      readonly entityKind: TrashableEntityKind;
      readonly entityId: string;
      readonly impactedBacklinkIds: readonly string[];
    }>
  >;
  readonly softDeleteGraphNode: (
    nodeId: string,
  ) => Promise<CommonResult<{ readonly targetRefId: string; readonly entityKind: string | null }>>;
  readonly restoreTrashNode: (nodeId: string) => Promise<CommonResult<true>>;
  readonly permanentlyDeleteTrashItemWithPassphrase: (params: {
    readonly entityKind: TrashableEntityKind | 'message';
    readonly entityId: string;
    readonly passphrase: string;
  }) => Promise<CommonResult<{ readonly removedBlobEvidenceId?: string }>>;
  readonly createWorkingDoc: (params: {
    title: string;
    docKind: WorkingDocumentRecord['docKind'];
    content?: string;
    externalUrl?: string;
    officeFileName?: string;
    officePreviewText?: string;
  }) => Promise<WorkingDocumentRecord | null>;
  readonly updateWorkingDocContent: (
    docId: string,
    content: string,
    versionSummary?: string,
  ) => Promise<void>;
  readonly rollbackWorkingDocVersion: (
    docId: string,
    targetVersion: number,
  ) => Promise<Result<true>>;
  readonly importOfficeWorkingDoc: (
    file: File,
    previewText: string,
  ) => Promise<Result<WorkingDocumentRecord>>;
  readonly checkoutOfficeDoc: (docId: string) => Promise<Result<true>>;
  readonly checkinOfficeDoc: (
    docId: string,
    file: File,
    previewText: string,
    summary: string,
  ) => Promise<Result<{ changedFromPrevious: boolean }>>;
  readonly captureGoogleDocPdfSnapshot: (
    docId: string,
    pdfFile: File,
  ) => Promise<Result<EvidenceRecord>>;
  readonly promoteDocToImmutableEvidence: (docId: string) => Promise<Result<EvidenceRecord>>;
  readonly importChatLog: (
    rawText: string,
    platform: ChatPlatform,
    threadId: string,
    tzOffsetMinutes?: number,
  ) => Promise<Result<ChatDiffResult>>;
  readonly linkChatSenderToActor: (
    senderRawName: string,
    actorId: string,
  ) => Promise<Result<{ updatedMessageCount: number }>>;

  // Global Master Assets & Cross-Case Bidirectional Migration
  readonly ingestGlobalEvidenceFile: (params: {
    file: File;
    title: string;
    category: EvidenceRecord['category'];
    ocrText?: string;
  }) => Promise<Result<EvidenceRecord>>;
  readonly createGlobalWorkingDoc: (params: {
    title: string;
    content: string;
  }) => Promise<WorkingDocumentRecord | null>;
  readonly deleteGlobalWorkingDoc: (docId: string) => Promise<void>;
  readonly upsertGlobalTemplate: (
    tpl: Omit<GlobalTemplateRecord, 'id' | 'updatedAtIso'> & { id?: string },
  ) => Promise<void>;
  readonly deleteGlobalTemplate: (templateId: string) => Promise<void>;
  readonly createDocumentFromGlobalTemplate: (params: {
    readonly templateId: string;
    readonly titleOverride?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }) => Promise<Result<WorkingDocumentRecord>>;
  readonly convertWorkingDocToGlobalTemplate: (params: {
    readonly docId: string;
    readonly category?: string;
    readonly titleOverride?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }) => Promise<
    Result<{
      readonly template: GlobalTemplateRecord;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  >;
  readonly upsertCaseAiPrompt: (
    prompt: Omit<CaseAiPromptRecord, 'id' | 'updatedAtIso'> & { id?: string },
    targetCaseId?: string,
  ) => Promise<void>;
  readonly deleteCaseAiPrompt: (promptId: string, targetCaseId?: string) => Promise<void>;
  readonly convertCaseAiPromptToGlobalTemplate: (params: {
    readonly promptId: string;
    readonly sourceCaseId?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }) => Promise<Result<GlobalTemplateRecord>>;
  readonly applyGlobalAiPromptToCase: (params: {
    readonly templateId: string;
    readonly targetCaseId?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }) => Promise<Result<CaseAiPromptRecord>>;
  readonly migrateAssetBidirectional: (params: {
    assetKind: Extract<MigratableAssetKind, 'evidence' | 'document' | 'law'>;
    direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    assetId: string;
    mode: 'move' | 'independent-copy';
    sourceCaseId?: string;
    targetCaseId?: string;
  }) => Promise<Result<{ mode: 'move' | 'independent-copy'; targetAssetId: string }>>;
  readonly setCaseActorOverride: (
    actorId: string,
    override: { aliasNameOverride?: string; roleLabelOverride?: string } | null,
  ) => Promise<Result<true>>;

  // Module 2: Timeline, Deadlines & Actors
  readonly addTimelineEvent: (params: {
    title: string;
    description: string;
    occurredAt: string | null;
    precision: TimePrecision;
    temporalExpression?: TemporalExpression;
    insertBetweenOrderKeys?: [string | null, string | null];
    anchorPrevEventId?: string | null;
    anchorNextEventId?: string | null;
    involvedActorIds?: string[];
    linkedRefs?: string[];
  }) => Promise<Result<TimelineEvent>>;
  readonly editTimelineEvent: (
    eventId: string,
    patch: {
      title?: string;
      description?: string;
      occurredAt?: string | null;
      precision?: TimePrecision;
      temporalExpression?: TemporalExpression;
      anchorPrevEventId?: string | null;
      anchorNextEventId?: string | null;
      involvedActorIds?: readonly string[];
      linkedRefs?: readonly string[];
    },
    reason?: string,
  ) => Promise<Result<TimelineEvent>>;
  readonly upsertContext: (input: {
    readonly contextId?: string;
    readonly title: string;
    readonly description: string;
    readonly category: ContextCategory;
    readonly periodNote?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }) => Promise<Result<{ readonly context: ContextRecord; readonly graphNodeId: string }>>;
  readonly updateFactGraphEdge: (input: {
    readonly edgeId: string;
    readonly patch: {
      readonly sourceId?: string;
      readonly targetId?: string;
      readonly type?: GraphEdge['type'];
      readonly label?: string;
      readonly direction?: GraphEdgeDirection;
      readonly anchorMode?: GraphEdgeAnchorMode;
      readonly periodLabel?: string | null;
      readonly basisRefs?: readonly string[];
      readonly flipDirection?: boolean;
    };
  }) => Promise<Result<GraphEdge>>;
  readonly updateMessageMetadata: (input: {
    readonly messageId: string;
    readonly title?: string;
    readonly memo?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }) => Promise<Result<{ readonly messageId: string }>>;
  readonly updateEntityTemporalExpression: (input: {
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }) => Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
    }>
  >;
  readonly addLegalDeadline: (params: Omit<LegalDeadline, 'id'>) => Promise<Result<LegalDeadline>>;
  readonly updateLegalDeadline: (
    deadlineId: string,
    patch: Partial<Omit<LegalDeadline, 'id'>>,
  ) => Promise<Result<LegalDeadline>>;
  readonly addActor: (
    scope: DataScope,
    actor: Omit<ActorRecord, 'id' | 'scope' | 'caseId' | 'createdAtIso' | 'updatedAtIso'>,
  ) => Promise<ActorRecord | null>;
  readonly updateActor: (
    scope: DataScope,
    actorId: string,
    patch: Partial<ActorRecord>,
  ) => Promise<void>;
  readonly migrateActorBidirectional: (params: {
    direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    actorId: string;
    sourceCaseId?: string;
    targetCaseId?: string;
    mode?: 'move' | 'independent-copy';
    forceCopyIfShared?: boolean;
  }) => Promise<
    Result<{
      mode: 'moved' | 'copied' | 'copied-due-to-shared-refs';
      blockingCaseIds: readonly string[];
    }>
  >;
  readonly addPseudonymRule: (
    scope: DataScope,
    rule: Omit<PseudonymRule, 'id' | 'scope'>,
    targetCaseId?: string,
  ) => Promise<void>;
  readonly updatePseudonymRule: (
    scope: DataScope,
    ruleId: string,
    patch: { realValue?: string; aliasValue?: string; category?: PseudonymRule['category'] },
    targetCaseId?: string,
  ) => Promise<Result<true>>;
  readonly deletePseudonymRule: (
    scope: DataScope,
    ruleId: string,
    targetCaseId?: string,
  ) => Promise<void>;
  readonly migratePseudonymRuleBidirectional: (params: {
    readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    readonly mode: 'move' | 'independent-copy';
    readonly ruleId: string;
    readonly sourceCaseId?: string;
    readonly targetCaseId?: string;
  }) => Promise<
    Result<{ readonly mode: 'move' | 'independent-copy'; readonly targetRuleId: string }>
  >;

  // Module 3: Node Graph & Claims (CLM-)
  readonly upsertClaim: (input: {
    readonly claimId?: string;
    readonly side: ClaimSide;
    readonly title: string;
    readonly statement: string;
    readonly admissionStatus: ClaimAdmissionStatus;
    readonly referenceDateYmd: string | null;
    readonly temporalExpression?: TemporalExpression;
    readonly linkedRefs: readonly string[];
    readonly involvedActorIds?: readonly string[];
    readonly rebuttalNote?: string;
  }) => Promise<
    Result<{
      readonly claim: ClaimRecord;
      readonly summary: ClaimPleadingSummary;
      readonly graphNodeId?: string;
    }>
  >;
  readonly deleteClaim: (claimId: string) => Promise<Result<true>>;
  readonly addGraphNode: (node: Omit<GraphNode, 'id'>) => Promise<GraphNode | null>;
  readonly moveGraphNode: (nodeId: string, x: number, y: number) => Promise<void>;
  readonly addGraphEdge: (edge: Omit<GraphEdge, 'id'>) => Promise<void>;
  readonly deleteGraphEdge: (edgeId: string) => Promise<void>;
  readonly attachAiFlagToNode: (
    nodeId: string,
    severity: 'warn' | 'risk',
    note: string,
  ) => Promise<void>;
  readonly toggleNodeAiFlagResolved: (
    nodeId: string,
    flagId: string,
  ) => Promise<
    Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
  >;

  // Module 4: Payments & Agreements
  readonly addAgreementAndExpand: (
    agreement: Omit<PaymentAgreement, 'id'>,
  ) => Promise<Result<PaymentAgreement>>;
  readonly updateAgreement: (
    agreementId: string,
    patch: Partial<Omit<PaymentAgreement, 'id'>>,
  ) => Promise<Result<PaymentAgreement>>;
  readonly addFinancialTransaction: (
    tx: Omit<FinancialTransaction, 'id' | 'recordedAtIso'>,
  ) => Promise<FinancialTransaction | null>;
  readonly updateFinancialTransaction: (
    txId: string,
    patch: Partial<Omit<FinancialTransaction, 'id' | 'recordedAtIso'>>,
  ) => Promise<Result<FinancialTransaction>>;
  readonly addFinancialTransactionsBulk: (
    txInputs: readonly Omit<FinancialTransaction, 'id' | 'recordedAtIso'>[],
    progressLabel?: string,
  ) => Promise<Result<readonly FinancialTransaction[]>>;
  readonly addPaymentAllocation: (alloc: PaymentAllocation) => Promise<void>;

  // Module 5: Law & BYO-AI
  readonly saveLawRecord: (
    scope: DataScope,
    snapshot: LawArticleSnapshot,
    userMemo: string,
    linkedRefs?: string[],
  ) => Promise<void>;
  readonly updateLawExplanation: (
    scope: DataScope,
    lawRefId: string,
    explanation: string,
  ) => Promise<void>;
  readonly upsertAiProfile: (profile: RegisteredAiProfile) => Promise<void>;
  readonly deleteAiProfile: (profileId: string) => Promise<void>;
  readonly setActiveAiProfile: (profileId: string) => Promise<void>;
  readonly testAiProfileConnection: (
    profile: RegisteredAiProfile,
    options?: { readonly probeTools?: boolean },
  ) => Promise<CommonResult<ByoAiConnectionTestReport>>;
  readonly searchEgovLawKeyword: (
    keyword: string,
    limit?: number,
  ) => Promise<
    CommonResult<{
      readonly hits: readonly EgovKeywordSearchHit[];
      readonly fromOfflineCache: boolean;
    }>
  >;
  readonly fetchEgovLawDocument: (
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ) => Promise<
    CommonResult<{
      readonly document: NormalizedLawDocument;
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  readonly listEgovCacheEntries: (
    kind?: EgovCacheEntryKind,
  ) => Promise<CommonResult<readonly EgovCacheEntryRecord[]>>;
  readonly deleteEgovCacheEntry: (cacheKey: string) => Promise<CommonResult<void>>;
  readonly clearEgovCache: () => Promise<CommonResult<void>>;
  readonly runAiConsultantTurn: (params: {
    readonly userMessage: string;
    readonly profileId?: string;
    readonly presetId?: 'initial-hearing' | 'missing-evidence-audit' | 'deep-dive-selected-node';
    readonly selectedNodeId?: string | null;
    readonly pseudonymizeBeforeSend?: boolean;
    readonly cloudSendApproved?: boolean;
    readonly forceJsonFallback?: boolean;
    readonly autoApplyProposals?: boolean;
  }) => Promise<CommonResult<AiConsultantTurnOutcome>>;
  readonly clearAiConsultantThread: () => Promise<void>;
  readonly startNewAiConsultantSession: (title?: string) => Promise<string>;
  readonly switchAiConsultantSession: (sessionId: string) => Promise<void>;
  readonly deleteAiConsultantSessionById: (sessionId: string) => Promise<void>;
  readonly compactActiveAiConsultantSession: (options?: {
    readonly profileId?: string;
    readonly pseudonymizeBeforeSend?: boolean;
    readonly cloudSendApproved?: boolean;
  }) => Promise<
    CommonResult<
      import('../../orchestrators/aiAndLegalGuidanceOrchestrator.contract').CompactAiConsultantSessionOutcome
    >
  >;
  readonly retryFailedAiConsultantMessage: (
    failedMessageId: string,
    options?: {
      readonly profileId?: string;
      readonly presetId?: 'initial-hearing' | 'missing-evidence-audit' | 'deep-dive-selected-node';
      readonly selectedNodeId?: string | null;
      readonly pseudonymizeBeforeSend?: boolean;
      readonly cloudSendApproved?: boolean;
      readonly forceJsonFallback?: boolean;
      readonly autoApplyProposals?: boolean;
    },
  ) => Promise<CommonResult<AiConsultantTurnOutcome>>;
  readonly formatAiSessionLogsMarkdown: (
    sessionId: string,
    displayMode: import('../../domain/common/contracts').NameDisplayMode,
  ) => CommonResult<string>;
  readonly applyAiProposal: (
    messageId: string,
    proposalId: string,
  ) => Promise<Result<AiConsultantAppliedUndoRef>>;
  readonly applyAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<Result<number>>;
  readonly rejectAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<void>;
  readonly applyAllPendingStandardAiProposals: () => Promise<
    Result<{ readonly appliedCount: number; readonly skippedCount: number }>
  >;
  readonly rejectAllPendingAiProposals: () => Promise<number>;
  readonly rejectAiProposal: (messageId: string, proposalId: string) => Promise<void>;
  readonly undoAiProposal: (messageId: string, proposalId: string) => Promise<Result<true>>;
  readonly undoAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<Result<number>>;
  readonly isAiRequestRunning: boolean;
  readonly aiRequestStartedAtMs: number | null;
  readonly liveToolActivities: readonly AiConsultantLiveToolActivity[];
  readonly cancelActiveAiRequest: () => void;

  // Module 6 & 7: Output, Share, Backup, Cloud & Integrity Audit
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
  readonly getBackupBundlePreview: () => VaultBackupBundlePreview;
  readonly exportFullEncryptedBackup: (
    passphrase: string,
  ) => Promise<Result<VaultBackupExportResult>>;
  readonly importFullEncryptedBackup: (
    containerBytes: Uint8Array,
    passphrase: string,
  ) => Promise<Result<VaultBackupImportResult>>;
  readonly runIntegrityAudit: () => Promise<IntegrityAuditResult>;
  readonly syncEncryptedBackupToGoogleDrive: () => Promise<Result<{ fileId: string }>>;
  readonly syncEncryptedBackupToDropbox: (
    accessToken: string,
  ) => Promise<Result<{ pathDisplay: string }>>;
  readonly syncEncryptedBackupToR2: (cfg: R2Config) => Promise<Result<{ etag: string }>>;
  readonly startGoogleDriveByoOAuth: (clientId: string) => Promise<Result<ByoOAuthPendingSession>>;
  readonly setManualDriveAccessToken: (token: string) => void;
  readonly startDropboxPkceOAuth: (clientId: string) => Promise<Result<ByoOAuthPendingSession>>;
  readonly completeDropboxPkceExchange: (params: {
    clientId: string;
    code: string;
    codeVerifier: string;
    redirectUri?: string;
  }) => Promise<Result<{ expiresInSec: number }>>;
  readonly setManualDropboxAccessToken: (token: string) => void;
  readonly runCloudEtagSyncCheck: () => Promise<Result<CloudSyncStatusSnapshot>>;
  readonly refreshProviderQuotas: () => Promise<readonly StorageProviderQuota[]>;
  readonly flushOfflineSyncQueue: () => Promise<
    Result<{ readonly flushedCount: number; readonly remainingCount: number }>
  >;
  readonly resolveSyncConflict: (
    conflictId: string,
    resolution: 'keep-local' | 'adopt-remote',
  ) => Promise<Result<true>>;
  readonly evaluateMultiCloudRoute: (
    sampleBytes: number,
    preferredProvider?: StorageProviderId,
  ) => Result<StorageRoutingDecision>;
  readonly migrateBlobsBetweenClouds: (
    sourceProvider: StorageProviderId,
    targetProvider: StorageProviderId,
  ) => Promise<Result<CloudMigrationSummary>>;
  readonly scanOrCleanupOrphanBlobs: (
    provider: StorageProviderId,
    dryRun: boolean,
  ) => Promise<Result<OrphanBlobScanSummary>>;
  readonly updateGlobalSettings: (
    patch: Partial<
      Pick<
        GlobalVaultPayload,
        | 'fontSize'
        | 'darkMode'
        | 'autoLockMinutes'
        | 'backgroundLockPolicy'
        | 'reauthTimeoutPreset'
        | 'defaultOutputPosition'
        | 'r2Config'
        | 'dropboxAccessTokenMemo'
        | 'googleDriveByoClientId'
        | 'dropboxByoClientId'
        | 'cloudProviderPriority'
        | 'largeBinaryOffloadThresholdBytes'
        | 'autoEtagSyncEnabled'
        | 'autoEtagSyncIntervalSec'
      >
    >,
  ) => Promise<void>;
}
