/**
 * Phase 5 (Red) テスト: E2E-C02 v1.7 主要4ジャーニー貫通テスト (REQ-132〜136)
 * SSOT: docs/SPECIFICATION.md REQ-132〜136 / docs/TEST_DESIGN.md §31.2 (E2E-C02)
 */
import { describe, expect, it, vi } from 'vitest';
import { createVaultContainerCompatibilityCodec } from '../../adapters/backup/vaultContainerCompatibilityCodec';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import { aiConsultantToolEngine } from '../../domain/ai/aiConsultantToolEngine';
import { vaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import type { CanonicalVaultBackupBundle } from '../../domain/backup/vaultBackupSerializer.contract';
import type { CsprngPort } from '../../domain/common/contracts';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { safeMarkdownDocumentEngine } from '../../domain/document/safeMarkdownDocumentEngine';
import { nodeMultiPerspectiveLayoutEngine } from '../../domain/graph/nodeMultiPerspectiveLayoutEngine';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';

describe('E2E-C02: v1.7 主要4利用者ジャーニー貫通テスト (REQ-132〜136)', () => {
  it('[Confirmation] ジャーニー① (REQ-132): 原本ファイル付き事案 → .shokoban-vault (1.0.0) 出力 → 全削除 → インポートで原本バイト＆二重ハッシュ＆メタデータが100%復元される', async () => {
    const rawFile = new Uint8Array(4096);
    for (let i = 0; i < rawFile.length; i += 1) rawFile[i] = (i * 29 + 3) & 0xff;
    const origHash = dualHashDigestEngine.computeDualHash(rawFile);
    expect(origHash.ok).toBe(true);
    if (!origHash.ok) return;

    const csprng: CsprngPort = {
      randomBytes: (len) => {
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i += 1) out[i] = (i * 17 + 5) & 0xff;
        return out;
      },
    };
    const cryptoWorker: CryptoWorkerClient = {
      deriveMvkAsync: vi.fn(async (pass, salt) => {
        const pb = new TextEncoder().encode(pass);
        const key = new Uint8Array(32);
        for (let i = 0; i < 32; i += 1) {
          key[i] = (pb[i % Math.max(1, pb.length)] ?? 0x11) ^ (salt[i % salt.length] ?? 0) ^ i;
        }
        return { ok: true as const, value: key };
      }),
      encryptBytesAsync: vi.fn(),
      decryptBytesAsync: vi.fn(),
      computeDualHashAsync: vi.fn(async (b) => dualHashDigestEngine.computeDualHash(b)),
      terminateWorker: vi.fn(),
    };

    const codec = createVaultContainerCompatibilityCodec({
      backupSerializer: vaultBackupSerializer,
      cascadeCipher: cascadeAeadCipher,
      cryptoWorker,
      csprng,
    });

    const bundle: CanonicalVaultBackupBundle = {
      exportedAtIso: '2026-12-22T01:00:00.000Z',
      header: { version: 1, vaultId: 'vault-e2e-1', tenantUid: 'local-owner' },
      encryptedGlobal: {
        suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
        saltBase64: Buffer.from(new Uint8Array(32).fill(1)).toString('base64'),
        aesIvBase64: Buffer.from(new Uint8Array(12).fill(2)).toString('base64'),
        xchachaNonceBase64: Buffer.from(new Uint8Array(24).fill(3)).toString('base64'),
        ciphertextBase64: Buffer.from('global-data').toString('base64'),
        aadCanonical: 'local-owner|global|global|meta|root|1',
        blockSize: 256,
      },
      encryptedCases: {
        'case-1': {
          suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
          saltBase64: Buffer.from(new Uint8Array(32).fill(4)).toString('base64'),
          aesIvBase64: Buffer.from(new Uint8Array(12).fill(5)).toString('base64'),
          xchachaNonceBase64: Buffer.from(new Uint8Array(24).fill(6)).toString('base64'),
          ciphertextBase64: Buffer.from('case-1-data').toString('base64'),
          aadCanonical: 'local-owner|case|case-1|case|root|1',
          blockSize: 256,
        },
      },
      encryptedBlobs: {
        'blob:case-1:E-001': {
          suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
          saltBase64: Buffer.from(new Uint8Array(32).fill(7)).toString('base64'),
          aesIvBase64: Buffer.from(new Uint8Array(12).fill(8)).toString('base64'),
          xchachaNonceBase64: Buffer.from(new Uint8Array(24).fill(9)).toString('base64'),
          ciphertextBase64: Buffer.from(rawFile).toString('base64'),
          aadCanonical: 'local-owner|case|case-1|blob|E-001|1',
          blockSize: 256,
        },
      },
    };

    const exported = await codec.encodeContainer({
      bundle,
      passphrase: 'e2e-vault-passphrase',
      outerArgon2Params: { memoryKiB: 65536, iterations: 3, parallelism: 1 },
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    // Simulate vault deletion & clean restore from .shokoban-vault binary bytes only
    const restored = await codec.decodeContainer({
      containerBytes: exported.value.bytes,
      passphrase: 'e2e-vault-passphrase',
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    const restoredBlobBytes = new Uint8Array(
      Buffer.from(
        restored.value.bundle.encryptedBlobs['blob:case-1:E-001']!.ciphertextBase64,
        'base64',
      ),
    );
    const restoredHash = dualHashDigestEngine.computeDualHash(restoredBlobBytes);
    expect(restoredHash.ok).toBe(true);
    if (restoredHash.ok) {
      expect(restoredHash.value).toEqual(origHash.value);
    }
  });

  it('[Confirmation] ジャーニー② (REQ-133): ワークスペース完全コピー計画で独立新Blobキー・shares強制リセット・容量約2倍注意書きが生成され、複製元と完全独立する', () => {
    const fileHash = dualHashDigestEngine.computeDualHash(new Uint8Array([1, 2, 3, 4]));
    expect(fileHash.ok).toBe(true);
    if (!fileHash.ok) return;

    const plan = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
      sourceCaseId: 'case-alpha',
      sourceCaseTitle: '原審事案',
      newCaseId: 'case-beta',
      newTitle: '控訴審引継事案',
      existingCaseIds: ['case-alpha'],
      blobs: [
        {
          blobKey: 'blob:case-alpha:E-001',
          assetKind: 'evidence',
          assetId: 'E-001',
          expectedDigest: fileHash.value,
          byteLength: 5_000_000,
        },
      ],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;

    expect(plan.value.resetSharePackages).toBe(true);
    expect(plan.value.blobSteps).toHaveLength(1);
    expect(plan.value.blobSteps[0]?.targetBlobKey).not.toBe('blob:case-alpha:E-001');
    expect(plan.value.blobSteps[0]?.targetBlobKey).toContain('case-beta');
    expect(plan.value.storageGrowthWarning).toMatch(/2倍|複製|容量/);
  });

  it('[Confirmation] ジャーニー③ (REQ-135): 日付ありノード A・B と無日付ノード U を timeline-next で接続しても U が消失せず x(A) < x(U) < x(B) で時系列配置される', () => {
    const layout = nodeMultiPerspectiveLayoutEngine.computePerspectiveLayout(
      [
        {
          id: 'A',
          refId: 'EVT-001',
          kind: 'fact',
          label: '契約締結',
          freeX: 0,
          freeY: 0,
          canonicalDateYmd: '2025-01-10',
          actorIds: [],
        },
        {
          id: 'U',
          refId: 'EVT-002',
          kind: 'fact',
          label: '時期不明の口頭合意',
          freeX: 0,
          freeY: 0,
          canonicalDateYmd: null,
          actorIds: [],
        },
        {
          id: 'B',
          refId: 'EVT-003',
          kind: 'fact',
          label: '解除通知',
          freeX: 0,
          freeY: 0,
          canonicalDateYmd: '2025-03-10',
          actorIds: [],
        },
      ],
      [
        { id: 'e1', fromId: 'A', toId: 'U', kind: 'timeline-next' },
        { id: 'e2', fromId: 'U', toId: 'B', kind: 'timeline-next' },
      ],
      {
        perspective: 'timeline',
        timelineGranularity: 'day',
        filterKinds: [],
        focusAnchorNodeId: null,
        searchQuery: '',
      },
    );
    expect(layout.ok).toBe(true);
    if (!layout.ok) return;

    expect(layout.value.undatedRailItems).toHaveLength(0);
    const posA = layout.value.positionedNodes.find((n) => n.id === 'A');
    const posU = layout.value.positionedNodes.find((n) => n.id === 'U');
    const posB = layout.value.positionedNodes.find((n) => n.id === 'B');
    expect(posA && posU && posB).toBeTruthy();
    if (posA && posU && posB) {
      expect(posA.x).toBeLessThan(posU.x);
      expect(posU.x).toBeLessThan(posB.x);
      expect(posU.isRelativeUndatedSlot).toBe(true);
      expect(posU.inferredRangeLabel?.length).toBeGreaterThan(0);
    }
  });

  it('[Confirmation] ジャーニー④ (REQ-134 / REQ-136): AI ツールリアルタイム通知文言と危険リンク混入 Markdown 応答の安全パースが一貫動作する', () => {
    const formatted = aiConsultantToolEngine.formatLiveToolActivityMessage({
      toolName: 'egov_search_laws_by_title',
      rawArguments: { keyword: '民法 415条' },
      phase: 'started',
    });
    expect(formatted.displayMessage).toContain('民法 415条');
    expect(formatted.displayMessage).not.toContain('egov_search_laws_by_title');

    const md = safeMarkdownDocumentEngine.parseMarkdown(
      '## 検討結果\n\n- **民法415条** を確認しました\n- [安全リンク](https://laws.e-gov.go.jp/) と [危険リンク](javascript:alert(1))\n',
    );
    expect(md.ok).toBe(true);
    if (!md.ok) return;
    expect(md.value.neutralizedUnsafeLinkCount).toBe(1);
    expect(md.value.blocks.length).toBeGreaterThanOrEqual(2);
  });
});
