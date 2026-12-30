/**
 * Wave 8 Phase 5 (Red) テスト: VaultOrchestratorRuntime（ライブ組成ルート）
 * 参照契約: src/store/runtime/vaultOrchestratorRuntime.contract.ts
 * テスト設計: docs/test-designs/wave8-live-architecture-wiring.md (RT-C01..C04, RT-F01..F02)
 */
import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../../adapters/crypto/cryptoWorkerClient.contract';
import { createFirebaseVaultGateway } from '../../../adapters/firebase/firebaseVaultGateway';
import type { FirebaseSdkPort } from '../../../adapters/firebase/firebaseVaultGateway.contract';
import type {
  IndexedDbVaultStore,
  PublicLawCacheRecord,
  StoredEncryptedChunkRecord,
} from '../../../adapters/storage/indexedDbVaultStore.contract';
import type { ClockPort, CsprngPort } from '../../../domain/common/contracts';
import { cascadeAeadCipher } from '../../../domain/crypto/cascadeAeadCipher';
import { dualHashDigestEngine } from '../../../domain/crypto/dualHashDigestEngine';
import type { CaseAnalysisStateSnapshot } from '../../../orchestrators/caseAnalysisAndLedgerOrchestrator.contract';
import { createVaultOrchestratorRuntime } from '../vaultOrchestratorRuntime';

const FIXED_CLOCK: ClockPort = {
  nowIso: () => '2026-05-01T00:00:00.000Z',
  nowEpochMs: () => Date.parse('2026-05-01T00:00:00.000Z'),
};

function createDeterministicRng(seed = 42): CsprngPort {
  let state = seed >>> 0;
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        out[i] = (state >>> 24) & 0xff;
      }
      return out;
    },
  };
}

function createMockCryptoWorker(terminateSpy = vi.fn()): CryptoWorkerClient {
  const rng = createDeterministicRng(777);
  return {
    async deriveMvkAsync(passphrase, salt) {
      const input = new TextEncoder().encode(`${passphrase}:${salt.length}`);
      const key = new Uint8Array(32);
      for (let i = 0; i < 32; i++) {
        key[i] = (input[i % input.length] ^ (i * 17)) & 0xff;
      }
      return { ok: true, value: key };
    },
    async encryptBytesAsync(plaintext, key, aad, blockSize) {
      return cascadeAeadCipher.encryptCascade(plaintext, key, aad, rng, { blockSize });
    },
    async decryptBytesAsync(envelope, key, expectedAad) {
      return cascadeAeadCipher.decryptCascade(envelope, key, expectedAad);
    },
    async computeDualHashAsync(data) {
      return dualHashDigestEngine.computeDualHash(data);
    },
    terminateWorker: terminateSpy,
  };
}

function createInMemoryIdb(): IndexedDbVaultStore {
  const chunks = new Map<string, StoredEncryptedChunkRecord>();
  const blobs = new Map<string, Uint8Array>();
  const laws = new Map<string, PublicLawCacheRecord>();
  return {
    async putChunk(record) {
      chunks.set(record.key, record);
      return { ok: true, value: undefined };
    },
    async getChunk(key) {
      return { ok: true, value: chunks.get(key) ?? null };
    },
    async listKeysByPrefix(prefix) {
      return {
        ok: true,
        value: Array.from(chunks.keys()).filter((k) => k.startsWith(prefix)),
      };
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
    async putPublicLawCache(record) {
      laws.set(record.lawId, record);
      return { ok: true, value: undefined };
    },
    async getPublicLawCache(lawId) {
      return { ok: true, value: laws.get(lawId) ?? null };
    },
    async listPublicLawCache() {
      return { ok: true, value: Array.from(laws.values()) };
    },
    async deletePublicLawCache(lawId) {
      laws.delete(lawId);
      return { ok: true, value: undefined };
    },
    async clearPublicLawCache() {
      laws.clear();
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
      return { ok: true, value: { usageBytes: 0, quotaBytes: 100 * 1024 * 1024 } };
    },
    async clearAllLocalData() {
      chunks.clear();
      blobs.clear();
      return { ok: true, value: undefined };
    },
  };
}

function createMockSdk(projectId = 'sdk-proj'): FirebaseSdkPort {
  return {
    async connect() {
      return { projectId, isByo: false };
    },
    async testConnection() {
      return true;
    },
    subscribeAuthState() {
      return () => undefined;
    },
    async signInWithGoogle() {
      return { uid: 'uid_test_1', emailVerified: true };
    },
    async signOut() {
      return;
    },
    async getInstanceOwnerLock() {
      return { initialized: true, ownerUid: 'uid_test_1', allowPublicSignup: false };
    },
    async claimInstanceOwnerLock(ownerUid) {
      return { initialized: true, ownerUid, allowPublicSignup: false };
    },
    async writeChunkDoc() {
      return;
    },
    async readChunkDoc() {
      return null;
    },
    subscribeGlobalChunks() {
      return () => undefined;
    },
    subscribeCaseChunks() {
      return () => undefined;
    },
    async deleteCaseChunks() {
      return 0;
    },
    async createShareDoc() {
      return;
    },
    async getShareDoc() {
      return null;
    },
    async incrementShareViewCount() {
      return;
    },
    async revokeShareDoc() {
      return;
    },
  };
}

describe('VaultOrchestratorRuntime: ライブ組成ルート（O-01〜O-07 + B-06）', () => {
  describe('[Confirmation] 仕様準拠のライブ組成・優先順位・動的バインド・破棄', () => {
    it('[Confirmation] RT-C01: DOM 非依存で全 7 オーケストレータと B-06 を組成し、ライブ初期化・UI フィードバックが機能する', async () => {
      // Arrange
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(1),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });

      // Act
      const initRes = await bundle.o01Session.initializeNewVault('StrongPassphrase#2026!');
      const fontRes = bundle.o05UiFeedback.setFontSize('large-19');

      // Assert
      expect(bundle.o01Session).toBeDefined();
      expect(bundle.o02Workspace).toBeDefined();
      expect(bundle.o03Sync).toBeDefined();
      expect(bundle.o04AiLegal).toBeDefined();
      expect(bundle.o05UiFeedback).toBeDefined();
      expect(bundle.o06SubmissionShare).toBeDefined();
      expect(bundle.o07AnalysisLedger).toBeDefined();
      expect(bundle.b06Firebase).toBeDefined();
      expect(initRes.ok).toBe(true);
      expect(bundle.o01Session.getState().status).toBe('unlocked');
      expect(fontRes.ok).toBe(true);
      expect(bundle.o05UiFeedback.getState().rootFontPx).toBe(19);
    });

    it('[Confirmation] RT-C02: firebaseGateway > firebaseSdk の解決優先順位を厳守する', async () => {
      // Arrange
      const gatewaySdk = createMockSdk('priority-gateway-proj');
      const fallbackSdk = createMockSdk('ignored-sdk-proj');
      const explicitGateway = createFirebaseVaultGateway({ sdk: gatewaySdk, clock: FIXED_CLOCK });

      // Act
      const bundleBoth = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(2),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseGateway: explicitGateway,
        firebaseSdk: fallbackSdk,
      });
      const bundleSdkOnly = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(3),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk('sdk-only-proj'),
      });

      const connBoth = await bundleBoth.b06Firebase.connectDefaultOrByo();
      const connSdkOnly = await bundleSdkOnly.b06Firebase.connectDefaultOrByo();

      // Assert
      expect(bundleBoth.b06Firebase).toBe(explicitGateway);
      expect(connBoth).toEqual({
        ok: true,
        value: { projectId: 'priority-gateway-proj', isByo: false },
      });
      expect(connSdkOnly).toEqual({
        ok: true,
        value: { projectId: 'sdk-only-proj', isByo: false },
      });
    });

    it('[Confirmation] RT-C03: bindContextPorts は既存オーケストレータを再生成せず最新コンテキストへ差し替える', () => {
      // Arrange
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(4),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });
      const originalO07 = bundle.o07AnalysisLedger;
      const snapshot: CaseAnalysisStateSnapshot = {
        caseId: 'case_dynamic_001',
        events: [
          {
            eventId: 'EVT-20260501-0001',
            occurredAt: '2026-05-01',
            precision: 'day',
            lexoRank: 'a00001',
            title: '契約締結',
            description: '合意書に署名',
            linkedIds: [],
            auditHistory: [],
          },
        ],
        deadlines: [],
        graphNodes: [],
        graphEdges: [],
        actors: [],
        relations: [],
        agreements: [],
        scheduledTransactions: [],
        actualTransactions: [],
        allocations: [],
      };

      // Act
      bundle.bindContextPorts({
        analysisLedger: {
          isVaultUnlocked: () => true,
          getTenantUid: () => 'tenant_dyn_1',
          getUnlockedKeyRing: () => null,
          getCaseSnapshot: (id) => (id === 'case_dynamic_001' ? snapshot : null),
          updateCaseSnapshot: () => undefined,
        },
      });
      const timeline = bundle.o07AnalysisLedger.buildUnifiedTimeline('case_dynamic_001');

      // Assert
      expect(bundle.o07AnalysisLedger).toBe(originalO07);
      expect(timeline.ok).toBe(true);
      if (timeline.ok) {
        expect(timeline.value).toHaveLength(1);
        expect(timeline.value[0].title).toBe('契約締結');
      }
    });

    it('[Confirmation] RT-C04: dispose() は即座に金庫をロック（Zeroize）し cryptoWorker.terminateWorker() を呼ぶ', async () => {
      // Arrange
      const terminateSpy = vi.fn();
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(5),
        cryptoWorker: createMockCryptoWorker(terminateSpy),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });
      const initRes = await bundle.o01Session.initializeNewVault('StrongPassphrase#2026!');
      expect(initRes.ok).toBe(true);
      expect(bundle.o01Session.getState().status).toBe('unlocked');

      // Act
      bundle.dispose();

      // Assert
      expect(bundle.o01Session.getState().status).toBe('locked');
      expect(terminateSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('[Falsification] 冪等破棄・例外隔離・未バインド安全既定コンテキスト', () => {
    it('[Falsification #5/#6/#7] RT-F01: terminateWorker が例外を投げる状況で dispose() を多重呼出しても例外ゼロでロック完了する', async () => {
      // Arrange
      const throwingTerminate = vi.fn(() => {
        throw new Error('Worker already terminated');
      });
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(6),
        cryptoWorker: createMockCryptoWorker(throwingTerminate),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });
      await bundle.o01Session.initializeNewVault('StrongPassphrase#2026!');

      // Act & Assert
      expect(() => bundle.dispose()).not.toThrow();
      expect(() => bundle.dispose()).not.toThrow();
      expect(bundle.o01Session.getState().status).toBe('locked');
    });

    it('[Falsification #9] RT-F02: contextPorts 未バインド既定状態でも各オーケストレータは墜落せず型安全 Result エラーを返す', async () => {
      // Arrange
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(7),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });

      // Act
      const wsRes = await bundle.o02Workspace.ingestOriginalEvidence({
        fileBytes: new Uint8Array([1, 2, 3]),
        fileName: 'receipt.png',
        mimeType: 'image/png',
        title: '領収書',
      });
      const shareRes = await bundle.o06SubmissionShare.createScopedShare({
        caseId: 'case_001',
        title: '相談用',
        mode: 'offline-html',
        permission: 'view-only',
        maxViews: 3,
        expiresInDays: 7,
        position: 'neutral',
        displayMode: 'pseudonym',
      });
      const claimRes = await bundle.o07AnalysisLedger.upsertClaim({
        caseId: 'case_001',
        side: 'self-claim',
        title: '請求原因',
        statement: '未払残額がある',
        admissionStatus: 'pending',
        referenceDateYmd: '2026-05-01',
        linkedRefs: [],
      });

      // Assert
      expect(wsRes.ok).toBe(false);
      if (!wsRes.ok) expect(wsRes.error.code).toBe('AUTHORIZATION_DENIED');

      expect(shareRes.ok).toBe(false);
      if (!shareRes.ok) expect(shareRes.error.code).toBe('AUTHORIZATION_DENIED');

      expect(claimRes.ok).toBe(false);
      if (!claimRes.ok) expect(claimRes.error.code).toBe('AUTHORIZATION_DENIED');
    });

    it('[Confirmation] RUNTIME-C02 (v1.4): O-06 に B-15 (.docx出力) が標準接続され解錠時に OOXML .docx を直接生成できる', async () => {
      const bundle = createVaultOrchestratorRuntime({
        clock: FIXED_CLOCK,
        csprng: createDeterministicRng(9),
        cryptoWorker: createMockCryptoWorker(),
        idbStore: createInMemoryIdb(),
        firebaseSdk: createMockSdk(),
      });
      await bundle.o01Session.initializeNewVault('StrongPassphrase#2026!');
      bundle.bindContextPorts({
        submissionShare: {
          isVaultUnlocked: () => true,
          getOperationMode: () => 'mode-a-local',
          getTenantUid: () => null,
          getAppBaseUrl: () => 'https://shokoban.example.app',
          isConfirmationApproved: () => true,
          getCaseDataset: (caseId: string) =>
            caseId === 'case_rt'
              ? {
                  caseId: 'case_rt',
                  caseTitle: 'ランタイム検証事案',
                  exhibits: [],
                  documentsById: {},
                  scheduledTransactions: [],
                  actualTransactions: [],
                  allocations: [],
                  annualInterestRateBps: 300,
                  actors: [],
                  relations: [],
                  pseudonymRules: [],
                }
              : null,
        },
      });

      const res = await bundle.o06SubmissionShare.exportECertifiedMailDocx({
        caseId: 'case_rt',
        draft: {
          orientation: 'a4-portrait-horizontal',
          fontSizePt: 10.5,
          marginsMm: { topMm: 70, bottomMm: 20, leftMm: 20, rightMm: 20 },
          stampMarginEdge: 'top',
          title: '請求書',
          documentDateText: '令和8年5月1日',
          sender: { name: '山田太郎', address: '東京都' },
          recipient: { name: '佐藤花子', address: '大阪府' },
          bodyText: '返還を求めます。',
        },
        displayMode: 'real-name',
        fileNameBase: 'runtime-test',
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.docx.fileName).toBe('runtime-test.docx');
        expect(Array.from(res.value.docx.docxBytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
      }
    });
  });
});
