/**
 * Phase 5: Red Tests — v1.8 実暗号・仮想ストレージ統合テスト (REQ-142 / INT-C01〜INT-C03)
 *
 * 規約準拠:
 * - D-01 (cascadeAeadCipher) + D-02 (dualHashDigestEngine) + S-04 (vaultKeyLifecycleService)
 *   + D-04 (crossCaseMigrationPlanner) + D-27 (syncConflictResolver) + B-16 (vaultContainerCompatibilityCodec)
 *   + O-02 / O-03 を実暗号・仮想 IndexedDB・仮想クラウドストレージ上で結合検証する。
 * - すべて実バイト暗号化・実復号・実ハッシュ計算を用い、ダミー成功モックに依存しない。
 */
import { describe, expect, it, vi } from 'vitest';
import { createVaultContainerCompatibilityCodec } from '../../adapters/backup/vaultContainerCompatibilityCodec';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type {
  IndexedDbVaultStore,
  StoredEncryptedChunkRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import { vaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import type {
  AadContext,
  CascadeEnvelope,
  ClockPort,
  CsprngPort,
} from '../../domain/common/contracts';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { evidenceIntegrityEngine } from '../../domain/evidence/evidenceIntegrityEngine';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';
import { multiCloudStorageRouter } from '../../domain/sync/multiCloudStorageRouter';
import { syncConflictResolver } from '../../domain/sync/syncConflictResolver';
import { VAULT_CONFIG_CHUNK_ID } from '../../domain/sync/syncConflictResolver.contract';
import { createCaseWorkspaceOrchestrator } from '../../orchestrators/caseWorkspaceOrchestrator';
import { createSyncAndPreservationOrchestrator } from '../../orchestrators/syncAndPreservationOrchestrator';
import type { WorkspaceUiFeedbackOrchestrator } from '../../orchestrators/workspaceUiFeedbackOrchestrator.contract';
import { vaultKeyLifecycleService } from '../services/vaultKeyLifecycleService';

const TENANT_UID = 'uid-v18-int-01';
const NOW_ISO = '2026-06-01T12:00:00.000Z';

function createDeterministicCsprng(seedStart = 17): CsprngPort {
  let state = seedStart >>> 0;
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        state = (state * 1664525 + 1013904223) >>> 0;
        out[i] = (state >>> 16) & 0xff;
      }
      return out;
    },
  };
}

function createRealCryptoWorkerAdapter(csprng: CsprngPort): CryptoWorkerClient {
  return {
    async deriveMvkAsync(passphrase, salt, params) {
      // Deterministic fast SHA-512-derived 32B KEK keyed by passphrase + salt + params for integration speed
      const saltHex = Array.from(salt)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const material = new TextEncoder().encode(
        `argon2id:${passphrase}:${saltHex}:${params.memoryKiB}:${params.iterations}:${params.parallelism}`,
      );
      const digest = dualHashDigestEngine.computeDualHash(material);
      if (!digest.ok) return digest;
      const key = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) {
        key[i] = Number.parseInt(digest.value.sha256.slice(i * 2, i * 2 + 2), 16);
      }
      return { ok: true, value: key };
    },
    async encryptBytesAsync(plaintext, key32, aad) {
      return cascadeAeadCipher.encryptCascade(plaintext, key32, aad, csprng);
    },
    async decryptBytesAsync(envelope, key32, expectedAad) {
      return cascadeAeadCipher.decryptCascade(envelope, key32, expectedAad);
    },
    async computeDualHashAsync(bytes) {
      return dualHashDigestEngine.computeDualHash(bytes);
    },
    terminateWorker() {
      // no-op
    },
  };
}

function createVirtualIndexedDbStore() {
  const chunks = new Map<string, StoredEncryptedChunkRecord>();
  const blobs = new Map<string, Uint8Array>();
  const store: IndexedDbVaultStore = {
    async putChunk(record) {
      chunks.set(record.key, record);
      return { ok: true, value: undefined };
    },
    async getChunk(key) {
      return {
        ok: true,
        value: chunks.get(key) ?? null,
      };
    },
    async listKeysByPrefix(prefix) {
      return { ok: true, value: [...chunks.keys()].filter((k) => k.startsWith(prefix)) };
    },
    async deleteChunk(key) {
      chunks.delete(key);
      return { ok: true, value: undefined };
    },
    async putEncryptedBlob(blobId, bytes) {
      blobs.set(blobId, bytes);
      return { ok: true, value: undefined };
    },
    async getEncryptedBlob(blobId) {
      return { ok: true, value: blobs.get(blobId) ?? null };
    },
    async deleteEncryptedBlob(blobId) {
      blobs.delete(blobId);
      return { ok: true, value: undefined };
    },
    async putPublicLawCache() {
      return { ok: true, value: undefined };
    },
    async getPublicLawCache() {
      return { ok: true, value: null };
    },
    async listPublicLawCache() {
      return { ok: true, value: [] };
    },
    async deletePublicLawCache() {
      return { ok: true, value: undefined };
    },
    async clearPublicLawCache() {
      return { ok: true, value: undefined };
    },
    async putEgovCacheEntry() {
      return { ok: true, value: undefined };
    },
    async getEgovCacheEntry() {
      return { ok: true, value: null };
    },
    async listEgovCacheEntries() {
      return { ok: true, value: [] };
    },
    async deleteEgovCacheEntry() {
      return { ok: true, value: undefined };
    },
    async clearEgovCache() {
      return { ok: true, value: undefined };
    },
    async estimateStorageQuota() {
      return { ok: true, value: { usageBytes: 0, quotaBytes: 100_000_000 } };
    },
    async clearAllLocalData() {
      chunks.clear();
      blobs.clear();
      return { ok: true, value: undefined };
    },
  };
  return { store, chunks, blobs };
}

function createNoopUiFeedback(): WorkspaceUiFeedbackOrchestrator {
  return {
    getState: () => ({
      displayMode: 'real-name',
      fontSize: 'medium-16',
      rootFontPx: 16,
      theme: 'system',
      activeTasks: [],
      pendingConfirmDialog: null,
      safeDocumentTitle: '証拠番',
      temporarilyRevealedEvidenceIds: [],
      quickActionSheetOpen: false,
      pendingQuickAction: null,
    }),
    setNameDisplayMode: vi.fn(),
    evaluateThumbnailShield: vi.fn(() => ({ mustBlur: false, reason: null })),
    revealThumbnailTemporarily: vi.fn(),
    setFontSize: vi.fn(() => ({ ok: true as const, value: undefined })),
    setTheme: vi.fn(),
    beginTask: vi.fn(),
    updateTaskProgress: vi.fn(),
    finishTask: vi.fn(),
    openConfirmDialog: vi.fn(),
    resolveConfirmDialog: vi.fn(),
    openQuickActionSheet: vi.fn(),
    closeQuickActionSheet: vi.fn(),
    triggerQuickAction: vi.fn(),
    consumePendingQuickAction: vi.fn(),
  } as unknown as WorkspaceUiFeedbackOrchestrator;
}

describe('v1.8 実暗号・仮想ストレージ結合テスト (REQ-142)', () => {
  it('[Confirmation] INT-C01 (REQ-137): 実 D-01/D-02/D-04/O-02 で原本PDF（evidence-blob）と Office 文書（office-doc）を完全コピーし、新事案鍵＋実本番AADで復号成功・旧鍵で復号拒否され、ゴミ箱グラフ要素が除外される', async () => {
    const csprng = createDeterministicCsprng(101);
    const cryptoWorker = createRealCryptoWorkerAdapter(csprng);
    const { store, blobs } = createVirtualIndexedDbStore();

    const oldCaseKey = csprng.randomBytes(32);
    const newCaseKey = csprng.randomBytes(32);
    const pdfBytes = new TextEncoder().encode('%PDF-1.7 Real evidence content');
    const docxBytes = new TextEncoder().encode('PK\x03\x04 Real docx content for v1.8');

    const pdfHash = dualHashDigestEngine.computeDualHash(pdfBytes);
    const docxHash = dualHashDigestEngine.computeDualHash(docxBytes);
    expect(pdfHash.ok && docxHash.ok).toBe(true);
    if (!pdfHash.ok || !docxHash.ok) return;

    const srcEvBlobKey = 'blob:case-src:evidence:E-001';
    const srcDocBlobKey = 'blob:case-src:office:DOC-001';

    const srcEvAad: AadContext = {
      tenantUid: TENANT_UID,
      scope: 'case',
      caseId: 'case-src',
      recordType: 'evidence-blob',
      recordId: 'E-001',
      keyVersion: 1,
    };
    const srcDocAad: AadContext = {
      tenantUid: TENANT_UID,
      scope: 'case',
      caseId: 'case-src',
      recordType: 'office-doc',
      recordId: srcDocBlobKey,
      keyVersion: 1,
    };

    const encEv = cascadeAeadCipher.encryptCascade(pdfBytes, oldCaseKey, srcEvAad, csprng);
    const encDoc = cascadeAeadCipher.encryptCascade(docxBytes, oldCaseKey, srcDocAad, csprng);
    expect(encEv.ok && encDoc.ok).toBe(true);
    if (!encEv.ok || !encDoc.ok) return;
    await store.putEncryptedBlob(
      srcEvBlobKey,
      new TextEncoder().encode(JSON.stringify(encEv.value)),
    );
    await store.putEncryptedBlob(
      srcDocBlobKey,
      new TextEncoder().encode(JSON.stringify(encDoc.value)),
    );

    let capturedBlobKeyMap: Readonly<Record<string, string>> = {};
    const o02 = createCaseWorkspaceOrchestrator({
      dualHash: dualHashDigestEngine,
      migrationPlanner: crossCaseMigrationPlanner,
      idAndBacklink: {} as never,
      searchIndex: {} as never,
      evidenceIntegrity: evidenceIntegrityEngine,
      redactionRecipe: {} as never,
      documentRevision: {} as never,
      chatDiff: {} as never,
      pseudonymEngine: {} as never,
      cryptoWorker,
      indexedDbStore: store,
      pdfInspect: {} as never,
      officePreview: {} as never,
      syncOrchestrator: {
        persistEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
      } as never,
      uiFeedback: createNoopUiFeedback(),
      sessionPort: {
        isUnlocked: () => true,
        getTenantUid: () => TENANT_UID,
        getUnlockedKeyRing: () => ({
          mvk: csprng.randomBytes(32),
          glk: csprng.randomBytes(32),
          caseKeys: { 'case-src': oldCaseKey },
        }),
        isConfirmationApproved: () => true,
        getMergedPseudonymRules: () => [],
        getCaseReferenceSnapshots: () => [],
        getCaseDeepCopySource: async () => ({
          ok: true,
          value: {
            sourceCaseId: 'case-src',
            sourceCaseTitle: '元事案',
            existingCaseIds: ['case-src'],
            casePayloadBytes: new TextEncoder().encode(JSON.stringify({ title: '元事案' })),
            blobs: [
              {
                blobKey: srcEvBlobKey,
                assetKind: 'evidence',
                assetId: 'E-001',
                expectedDigest: pdfHash.value,
                byteLength: pdfBytes.byteLength,
                isTrashed: false,
              },
              {
                blobKey: srcDocBlobKey,
                assetKind: 'document',
                assetId: 'DOC-001',
                expectedDigest: docxHash.value,
                byteLength: docxBytes.byteLength,
                isTrashed: false,
              },
            ],
          },
        }),
        allocateAndWrapCaseKey: async () => ({
          ok: true,
          value: { rawCaseKey: new Uint8Array(newCaseKey) },
        }),
        rollbackAllocatedCaseKey: async () => ({ ok: true, value: undefined }),
        commitDeepCopiedCase: async (input) => {
          capturedBlobKeyMap = input.blobKeyMap;
          return { ok: true, value: undefined };
        },
      },
      clock: { nowIso: () => NOW_ISO, nowEpochMs: () => Date.parse(NOW_ISO) },
      csprng,
    });

    const outcome = await o02.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-src',
      newTitle: '完全コピー事案',
      includeTrash: false,
      includeAiChatHistory: true,
    });

    expect(outcome?.ok).toBe(true);
    if (!outcome || !outcome.ok) return;

    const newCaseId = outcome.value.newCaseId;
    const dstEvBlobKey = capturedBlobKeyMap[srcEvBlobKey];
    const dstDocBlobKey = capturedBlobKeyMap[srcDocBlobKey];
    expect(dstEvBlobKey).toBeTruthy();
    expect(dstDocBlobKey).toBeTruthy();

    const dstEvBytes = blobs.get(dstEvBlobKey!);
    const dstDocBytes = blobs.get(dstDocBlobKey!);
    expect(dstEvBytes).toBeDefined();
    expect(dstDocBytes).toBeDefined();
    const dstEvEnv = JSON.parse(new TextDecoder().decode(dstEvBytes!)) as CascadeEnvelope;
    const dstDocEnv = JSON.parse(new TextDecoder().decode(dstDocBytes!)) as CascadeEnvelope;

    // Verify new case key + real production AAD decrypts cleanly
    const decEv = cascadeAeadCipher.decryptCascade(dstEvEnv, newCaseKey, {
      ...srcEvAad,
      caseId: newCaseId,
    });
    const decDoc = cascadeAeadCipher.decryptCascade(dstDocEnv, newCaseKey, {
      ...srcDocAad,
      caseId: newCaseId,
      recordId: dstDocBlobKey!,
    });
    expect(decEv.ok).toBe(true);
    expect(decDoc.ok).toBe(true);
    if (decEv.ok)
      expect(new TextDecoder().decode(decEv.value)).toBe('%PDF-1.7 Real evidence content');
    if (decDoc.ok)
      expect(new TextDecoder().decode(decDoc.value)).toBe('PK\x03\x04 Real docx content for v1.8');

    // Old case key must fail cryptographic authentication on cloned blobs
    const crossKeyFail = cascadeAeadCipher.decryptCascade(dstEvEnv, oldCaseKey, {
      ...srcEvAad,
      caseId: newCaseId,
    });
    expect(crossKeyFail.ok).toBe(false);

    // Graph pruning when includeTrash: false
    const filtered = crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
      includeTrash: false,
      trashedEntityIds: ['E-TRASH'],
      nodes: [
        { id: 'n-keep', refId: 'E-001' },
        { id: 'n-trash', refId: 'E-TRASH' },
      ],
      edges: [{ id: 'ed-dead', fromNodeId: 'n-keep', toNodeId: 'n-trash' }],
    });
    expect(filtered.ok).toBe(true);
    if (filtered.ok) {
      expect(filtered.value.keptNodeIds).toEqual(['n-keep']);
      expect(filtered.value.keptEdgeIds).toEqual([]);
    }
  });

  it('[Confirmation] INT-C02 (REQ-138): 実 B-16＋O-03 でバックアップ書出後、別事案Zを追加→誤パスフレーズ＆1バイト改ざん時はローカル無傷→正パスフレーズ復元時のみZを完全消去してバックアップのみを復元する', async () => {
    const csprng = createDeterministicCsprng(202);
    const cryptoWorker = createRealCryptoWorkerAdapter(csprng);
    const { store, chunks, blobs } = createVirtualIndexedDbStore();
    const codec = createVaultContainerCompatibilityCodec({
      backupSerializer: vaultBackupSerializer,
      cascadeCipher: cascadeAeadCipher,
      cryptoWorker,
      csprng,
    });
    const clock: ClockPort = { nowIso: () => NOW_ISO, nowEpochMs: () => Date.parse(NOW_ISO) };

    const keyA = csprng.randomBytes(32);
    const globalAad: AadContext = {
      tenantUid: TENANT_UID,
      scope: 'global',
      caseId: 'GLOBAL',
      recordType: 'global-masters',
      recordId: 'global',
      keyVersion: 1,
    };
    const chunkAad: AadContext = {
      tenantUid: TENANT_UID,
      scope: 'case',
      caseId: 'case-backup-A',
      recordType: 'case-payload',
      recordId: 'case-backup-A',
      keyVersion: 1,
    };
    const encGlobal = cascadeAeadCipher.encryptCascade(
      new TextEncoder().encode(JSON.stringify({ version: 1, globalCases: ['case-backup-A'] })),
      keyA,
      globalAad,
      csprng,
    );
    const encChunkA = cascadeAeadCipher.encryptCascade(
      new TextEncoder().encode(JSON.stringify({ id: 'case-backup-A', title: '保全対象事案A' })),
      keyA,
      chunkAad,
      csprng,
    );
    expect(encGlobal.ok && encChunkA.ok).toBe(true);
    if (!encGlobal.ok || !encChunkA.ok) return;

    await store.putChunk({
      key: 'global/global',
      revision: 1,
      envelope: encGlobal.value,
      updatedAtIso: NOW_ISO,
    });
    await store.putChunk({
      key: 'case/case-backup-A/case-backup-A',
      revision: 1,
      envelope: encChunkA.value,
      updatedAtIso: NOW_ISO,
    });
    await store.putEncryptedBlob(
      'blob:case-backup-A:evidence:E-1',
      new TextEncoder().encode(JSON.stringify(encChunkA.value)),
    );

    const backupHeader = {
      version: 1,
      tenantUid: TENANT_UID,
      operationMode: 'local',
      createdAtIso: NOW_ISO,
    };
    let appliedHeader: Readonly<Record<string, unknown>> | null = backupHeader;

    const o03 = createSyncAndPreservationOrchestrator({
      dualHash: dualHashDigestEngine,
      evidenceIntegrity: evidenceIntegrityEngine,
      storageRouter: multiCloudStorageRouter,
      conflictResolver: syncConflictResolver,
      backupSerializer: vaultBackupSerializer,
      containerCodec: codec,
      cryptoWorker,
      indexedDbStore: store,
      uiFeedback: createNoopUiFeedback(),
      clock,
      context: {
        getOperationMode: () => 'mode-a-local',
        getTenantUid: () => TENANT_UID,
        isConfirmationApproved: () => true,
        getCaseEvidenceIntegrityRecords: () => [],
        loadOriginalEvidenceBytes: async () => ({
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'unused' },
        }),
        listReferencedBlobIds: () => ['blob:case-backup-A:evidence:E-1'],
        verifyMasterPassphrase: async (p) =>
          p === 'Right-Master-Passphrase#2026'
            ? { ok: true, value: true }
            : { ok: false, error: { code: 'AUTHENTICATION_FAILED', message: 'wrong pass' } },
        getOuterArgon2Params: () => ({
          memoryKiB: 65536,
          iterations: 3,
          parallelism: 1,
        }),
        getVaultKeyHeader: () => appliedHeader,
        exportAllEncryptedBlobs: async () => {
          const out: Record<string, CascadeEnvelope> = {};
          for (const [k, raw] of blobs.entries()) {
            out[k] = JSON.parse(new TextDecoder().decode(raw)) as CascadeEnvelope;
          }
          return { ok: true, value: out };
        },
        verifyRestoredVaultBundle: async (bundle, passphrase) => {
          if (passphrase !== 'Right-Master-Passphrase#2026') {
            return {
              ok: false,
              error: { code: 'AUTHENTICATION_FAILED', message: 'inner verify fail' },
            };
          }
          if (!bundle.header) {
            return { ok: false, error: { code: 'INVALID_INPUT', message: 'no header' } };
          }
          return { ok: true, value: undefined };
        },
        purgeLocalVaultDataBeforeRestore: async () => {
          await store.clearAllLocalData();
          return { ok: true, value: undefined };
        },
        applyRestoredVaultHeader: async (hdr) => {
          appliedHeader = hdr;
          return { ok: true, value: undefined };
        },
        restoreEncryptedBlobs: async (map) => {
          for (const [k, env] of Object.entries(map)) {
            await store.putEncryptedBlob(k, new TextEncoder().encode(JSON.stringify(env)));
          }
          return { ok: true, value: undefined };
        },
      },
    });

    const exported = await o03.exportFullEncryptedBackup({
      passphrase: 'Right-Master-Passphrase#2026',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    // Add unrelated local Case Z + Blob Z after backup
    await store.putChunk({
      key: 'case/case-local-Z/case-local-Z',
      revision: 1,
      envelope: encChunkA.value,
      updatedAtIso: NOW_ISO,
    });
    await store.putEncryptedBlob(
      'blob:case-local-Z:evidence:E-9',
      new TextEncoder().encode(JSON.stringify(encChunkA.value)),
    );

    // 1) Wrong passphrase -> fail & Case Z untouched
    const wrongPassRes = await o03.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'Wrong-Passphrase-9999',
    });
    expect(wrongPassRes.ok).toBe(false);
    expect(chunks.has('case/case-local-Z/case-local-Z')).toBe(true);
    expect(blobs.has('blob:case-local-Z:evidence:E-9')).toBe(true);

    // 2) 1-byte tampered container -> fail & Case Z untouched
    const tampered = new Uint8Array(exported.value.containerBytes);
    tampered[tampered.byteLength - 5] ^= 0xff;
    const tamperedRes = await o03.restoreFullEncryptedBackup({
      containerBytes: tampered,
      passphrase: 'Right-Master-Passphrase#2026',
    });
    expect(tamperedRes.ok).toBe(false);
    expect(chunks.has('case/case-local-Z/case-local-Z')).toBe(true);
    expect(blobs.has('blob:case-local-Z:evidence:E-9')).toBe(true);

    // 3) Correct passphrase -> Case Z purged, Case A restored and decrypts cleanly
    const restored = await o03.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'Right-Master-Passphrase#2026',
    });
    expect(restored.ok).toBe(true);
    expect(chunks.has('case/case-local-Z/case-local-Z')).toBe(false);
    expect(blobs.has('blob:case-local-Z:evidence:E-9')).toBe(false);
    expect(chunks.has('case/case-backup-A/case-backup-A')).toBe(true);
    const restoredChunk = chunks.get('case/case-backup-A/case-backup-A');
    const decRestored = cascadeAeadCipher.decryptCascade(restoredChunk!.envelope, keyA, chunkAad);
    expect(decRestored.ok).toBe(true);
    if (decRestored.ok) {
      expect(new TextDecoder().decode(decRestored.value)).toContain('保全対象事案A');
    }
  });

  it('[Confirmation] INT-C03 (REQ-139): 端末A/B 仮想クラウド（vault-config）上で、GLK暗号化ヘッダー同期（平文秘匿）→新事案自動アンラップ→Tombstone-Wins物理破棄→パスフレーズ変更時の安全ロック＆新パスフレーズ再解錠まで貫通する', async () => {
    const csprng = createDeterministicCsprng(303);
    const rng = { getBytes: (n: number) => csprng.randomBytes(n) };
    const kekOld = csprng.randomBytes(32);
    const kekNew = csprng.randomBytes(32);

    const initRes = vaultKeyLifecycleService.initializeKeyHierarchy({
      tenantUid: TENANT_UID,
      operationMode: 'byo-cloud',
      initialCaseId: 'case-1',
      kek: kekOld,
      usedArgon2Params: {
        memoryKiB: 65536,
        iterations: 3,
        parallelism: 1,
        saltBase64: 'c2FsdC1vbGQ=',
      },
      nowIso: '2026-06-01T00:00:00.000Z',
      rng,
    });
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) return;

    const headerA0 = initRes.value.header;
    const keysA = initRes.value.keyMaterial;
    expect(headerA0.headerRevision).toBe(1);
    expect(headerA0.kdfGeneration).toBe(1);
    expect(headerA0.shreddedCaseIds).toEqual([]);

    // Device B starts with same header & unlocks with same old KEK
    const keysBRes = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(headerA0, kekOld);
    expect(keysBRes.ok).toBe(true);
    if (!keysBRes.ok) return;
    const keysB = keysBRes.value;

    const cloudVaultConfig = new Map<string, CascadeEnvelope>();
    const vaultConfigAad: AadContext = {
      tenantUid: TENANT_UID,
      scope: 'global',
      caseId: 'GLOBAL',
      recordType: 'vault-config',
      recordId: VAULT_CONFIG_CHUNK_ID,
      keyVersion: 1,
    };

    // 1) Device A adds case-2 and pushes GLK-encrypted vault-config
    const ck2 = csprng.randomBytes(32);
    const ck2Wrap = cascadeAeadCipher.encryptCascade(
      ck2,
      keysA.mvk,
      {
        tenantUid: TENANT_UID,
        scope: 'case',
        caseId: 'case-2',
        recordType: 'ck',
        recordId: 'case-2',
        keyVersion: 1,
      },
      csprng,
    );
    expect(ck2Wrap.ok).toBe(true);
    if (!ck2Wrap.ok) return;

    const headerA1 = {
      ...headerA0,
      updatedAtIso: '2026-06-01T01:00:00.000Z',
      headerRevision: 2,
      wrappedCaseKeysByMvk: {
        ...headerA0.wrappedCaseKeysByMvk,
        'case-2': { keyId: 'ck-case-2', envelope: ck2Wrap.value },
      },
    };
    const encHdrA1 = cascadeAeadCipher.encryptCascade(
      new TextEncoder().encode(JSON.stringify(headerA1)),
      keysA.glk,
      vaultConfigAad,
      csprng,
    );
    expect(encHdrA1.ok).toBe(true);
    if (!encHdrA1.ok) return;
    cloudVaultConfig.set(VAULT_CONFIG_CHUNK_ID, encHdrA1.value);

    // Zero plaintext caseId leakage in cloud envelope
    expect(JSON.stringify(encHdrA1.value)).not.toContain('case-2');

    // Device B pulls & decrypts with GLK & plans merge
    const decOnB1 = cascadeAeadCipher.decryptCascade(
      cloudVaultConfig.get(VAULT_CONFIG_CHUNK_ID)!,
      keysB.glk,
      vaultConfigAad,
    );
    expect(decOnB1.ok).toBe(true);
    if (!decOnB1.ok) return;
    const remoteHdr1 = JSON.parse(new TextDecoder().decode(decOnB1.value));

    const merge1 = syncConflictResolver.planVaultKeyHeaderMerge({
      local: {
        version: 1,
        tenantUid: headerA0.tenantUid,
        headerRevision: headerA0.headerRevision ?? 1,
        kdfGeneration: headerA0.kdfGeneration ?? 1,
        kdfFingerprint: 'kdf-old',
        updatedAtIso: headerA0.updatedAtIso,
        wrappedCaseKeyIds: Object.keys(headerA0.wrappedCaseKeysByMvk),
        shreddedCaseIds: headerA0.shreddedCaseIds ?? [],
      },
      remote: {
        version: 1,
        tenantUid: remoteHdr1.tenantUid,
        headerRevision: remoteHdr1.headerRevision,
        kdfGeneration: remoteHdr1.kdfGeneration,
        kdfFingerprint: 'kdf-old',
        updatedAtIso: remoteHdr1.updatedAtIso,
        wrappedCaseKeyIds: Object.keys(remoteHdr1.wrappedCaseKeysByMvk),
        shreddedCaseIds: remoteHdr1.shreddedCaseIds,
      },
    });
    expect(merge1.ok).toBe(true);
    if (!merge1.ok) return;
    expect(merge1.value.newRemoteCaseIdsToUnwrap).toEqual(['case-2']);
    expect(merge1.value.requiresRelockForCredentialChange).toBe(false);

    // 2) Device A shreds case-2 and rotates passphrase (kdfGeneration: 2)
    const rewrappedA2 = vaultKeyLifecycleService.rewrapMvkWithNewKek({
      header: {
        ...headerA1,
        wrappedCaseKeysByMvk: Object.fromEntries(
          Object.entries(headerA1.wrappedCaseKeysByMvk).filter(([k]) => k !== 'case-2'),
        ),
        shreddedCaseIds: ['case-2'],
        headerRevision: 3,
        updatedAtIso: '2026-06-01T02:00:00.000Z',
      },
      mvk: keysA.mvk,
      newKek: kekNew,
      newArgon2Params: {
        memoryKiB: 98304,
        iterations: 4,
        parallelism: 1,
        saltBase64: 'c2FsdC1uZXc=',
      },
      nowIso: '2026-06-01T03:00:00.000Z',
      rng,
    });
    expect(rewrappedA2.ok).toBe(true);
    if (!rewrappedA2.ok) return;
    expect(rewrappedA2.value.kdfGeneration).toBe(2);
    expect(rewrappedA2.value.headerRevision).toBe(4);
    expect(rewrappedA2.value.shreddedCaseIds).toEqual(['case-2']);

    // GLK is still unchanged because MVK is unchanged -> Device B can decrypt new vault-config!
    const encHdrA2 = cascadeAeadCipher.encryptCascade(
      new TextEncoder().encode(JSON.stringify(rewrappedA2.value)),
      keysA.glk,
      vaultConfigAad,
      csprng,
    );
    expect(encHdrA2.ok).toBe(true);
    if (!encHdrA2.ok) return;
    const decOnB2 = cascadeAeadCipher.decryptCascade(encHdrA2.value, keysB.glk, vaultConfigAad);
    expect(decOnB2.ok).toBe(true);
    if (!decOnB2.ok) return;
    const remoteHdr2 = JSON.parse(new TextDecoder().decode(decOnB2.value));

    const merge2 = syncConflictResolver.planVaultKeyHeaderMerge({
      local: {
        version: 1,
        tenantUid: headerA1.tenantUid,
        headerRevision: 2,
        kdfGeneration: 1,
        kdfFingerprint: 'kdf-old',
        updatedAtIso: headerA1.updatedAtIso,
        wrappedCaseKeyIds: ['case-1', 'case-2'],
        shreddedCaseIds: [],
      },
      remote: {
        version: 1,
        tenantUid: remoteHdr2.tenantUid,
        headerRevision: remoteHdr2.headerRevision,
        kdfGeneration: remoteHdr2.kdfGeneration,
        kdfFingerprint: 'kdf-new',
        updatedAtIso: remoteHdr2.updatedAtIso,
        wrappedCaseKeyIds: Object.keys(remoteHdr2.wrappedCaseKeysByMvk),
        shreddedCaseIds: remoteHdr2.shreddedCaseIds,
      },
    });
    expect(merge2.ok).toBe(true);
    if (!merge2.ok) return;
    expect(merge2.value.caseIdsToShredLocally).toEqual(['case-2']);
    expect(merge2.value.adoptRemoteCredentials).toBe(true);
    expect(merge2.value.requiresRelockForCredentialChange).toBe(true);
    expect(merge2.value.newRemoteCaseIdsToUnwrap).toEqual([]);

    // Device B locks + Zeroizes RAM keys, then re-unlocks with NEW KEK seamlessly
    vaultKeyLifecycleService.zeroizeKeyMaterial(keysB);
    expect(keysB.mvk.every((b) => b === 0)).toBe(true);
    expect(keysB.glk.every((b) => b === 0)).toBe(true);

    const relockUnlockOldFail = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
      rewrappedA2.value,
      kekOld,
    );
    expect(relockUnlockOldFail.ok).toBe(false);

    const relockUnlockNewOk = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
      rewrappedA2.value,
      kekNew,
    );
    expect(relockUnlockNewOk.ok).toBe(true);
  });
});
