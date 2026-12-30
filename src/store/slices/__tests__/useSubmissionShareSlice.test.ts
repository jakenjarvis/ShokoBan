/**
 * Phase 5: Red Tests — useSubmissionShareSlice ユニットテスト (REQ-142 / SLICE-C14)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務・実 React 19 フック実行。
 * - オフライン暗号化HTML/ZIP 共有パック生成・Mode A でのオンラインリンク拒否・即時失効・
 *   電子内容証明 DOCX エクスポートを検証する。
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CIPHER_SUITE_VERSION } from '../../../domain/contracts';

vi.mock('../../../adapters/export/browserDownload', () => ({
  triggerBrowserDownload: vi.fn(),
}));

import type { CaseRecord, GlobalVaultPayload, VaultKeyHeader } from '../../contracts';
import {
  type SubmissionShareSliceResult,
  useSubmissionShareSlice,
} from '../useSubmissionShareSlice';
import type { SyncSliceResult } from '../useSyncSlice';
import type { UiFeedbackSliceResult } from '../useUiFeedbackSlice';
import type { VaultCoreBridge } from '../vaultStoreTypes';

function makeCase(): CaseRecord {
  return {
    id: 'case_share_01',
    title: '共有検証事案',
    disputeType: 'security-deposit',
    summary: '山田太郎との敷金返還交渉',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
    revision: 1,
    actors: [],
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    claims: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

function makeHeader(operationMode: VaultKeyHeader['operationMode'] = 'local'): VaultKeyHeader {
  const dummyWrapped = {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: 'AA==',
    aesIvBase64: 'AA==',
    xchachaNonceBase64: 'AA==',
    ciphertextBase64: 'AA==',
    aadCanonical: 'aad',
    blockSize: 32,
  };
  return {
    version: 1,
    operationMode,
    tenantUid: 'tenant_share_01',
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
    argon2Params: { memoryKiB: 65536, iterations: 3, parallelism: 1, saltBase64: 'AA==' },
    wrappedMvkByKek: { keyId: 'mvk', envelope: dummyWrapped },
    wrappedMvkByRecovery: { keyId: 'rec', envelope: dummyWrapped },
    wrappedGlkByMvk: { keyId: 'glk', envelope: dummyWrapped },
    wrappedCaseKeysByMvk: {},
  };
}

function mountSubmissionShareSlice(opts: {
  operationMode?: VaultKeyHeader['operationMode'];
  initialCase?: CaseRecord | null;
}) {
  let activeCase = opts.initialCase === undefined ? makeCase() : opts.initialCase;
  const header = makeHeader(opts.operationMode ?? 'local');
  const revokeSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const exportDocxSpy = vi.fn(async () => ({
    ok: true as const,
    value: {
      plan: { pageCount: 1, totalLines: 10 },
      docx: {
        docxBytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        fileName: 'notice.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    },
  }));

  const commitActiveCase = vi.fn(async (updater: (c: CaseRecord) => CaseRecord) => {
    if (activeCase) {
      activeCase = updater(activeCase);
    }
  });

  const bridge = {
    isUnlocked: true,
    header,
    headerRef: { current: header },
    activeCase,
    firebaseUser: null,
    casesRef: { current: activeCase ? [activeCase] : [] },
    globalDataRef: {
      current: {
        revision: 1,
        actors: [],
        pseudonymRules: [],
        lawBookmarks: [],
        aiProfiles: [],
        activeAiProfileId: 'ai-browser-rules',
        evidences: [],
        documents: [],
        templates: [],
        autoLockMinutes: 15,
        fontSize: 'md',
        darkMode: false,
        defaultOutputPosition: 'neutral',
      } as GlobalVaultPayload,
    },
    runtime: {
      b06Firebase: { revokeScopedShare: revokeSpy },
      bindContextPorts: vi.fn(),
      o06SubmissionShare: { exportECertifiedMailDocx: exportDocxSpy },
    },
  } as unknown as VaultCoreBridge;

  const ui = {
    mergedPseudonymRules: [
      { id: 'r1', realValue: '山田太郎', aliasValue: '申立人A', scope: 'case', category: 'person' },
    ],
    runTrackedTask: vi.fn(
      async (_label: string, fn: (setPct: (p: number) => void) => Promise<unknown>) => fn(vi.fn()),
    ),
  } as unknown as UiFeedbackSliceResult;

  const sync = { commitActiveCase } as unknown as SyncSliceResult;

  const captured: { slice?: SubmissionShareSliceResult } = {};
  renderToStaticMarkup(
    React.createElement(SubmissionShareHarness, {
      bridge,
      ui,
      sync,
      onCapture: (slice) => {
        captured.slice = slice;
      },
    }),
  );
  if (!captured.slice) throw new Error('failed to mount useSubmissionShareSlice');
  return { slice: captured.slice, getCase: () => activeCase, exportDocxSpy };
}

function SubmissionShareHarness(props: {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
  readonly onCapture: (slice: SubmissionShareSliceResult) => void;
}) {
  props.onCapture(
    useSubmissionShareSlice({
      bridge: props.bridge,
      ui: props.ui,
      sync: props.sync,
      getDecryptedEvidenceBytes: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'INVALID_INPUT' as const, message: 'not needed' },
      })),
    }),
  );
  return null;
}

describe('useSubmissionShareSlice (SLICE-C14 / REQ-142)', () => {
  it('[Confirmation] SLICE-C14-OFFLINE: offline-html 共有パッケージを作成すると暗号化鍵付きレコードを返し、事案台帳には秘密鍵文字列を保存せず記録する', async () => {
    const h = mountSubmissionShareSlice({ operationMode: 'local' });

    const res = await h.slice.createScopedSharePackage({
      title: '弁護士相談用パック',
      permission: 'view-only',
      maxViews: 3,
      expiresInDays: 7,
      mode: 'offline-html',
      position: 'neutral',
      pseudonymized: true,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.shareUrlWithFragment).toBeTruthy();
    expect(h.getCase()?.shares).toHaveLength(1);
    expect(h.getCase()?.shares[0]?.shareUrlWithFragment).toBeUndefined();
    expect(h.getCase()?.shares[0]?.revoked).toBe(false);

    // Revoke immediately updates local share ledger
    await h.slice.revokeScopedShare(res.value.shareId);
    expect(h.getCase()?.shares[0]?.revoked).toBe(true);
  });

  it('[Falsification] SLICE-C14-MODEA: Mode A（完全ローカル）での firestore-link 共有発行は安全に拒否される', async () => {
    const h = mountSubmissionShareSlice({ operationMode: 'local' });

    const res = await h.slice.createScopedSharePackage({
      title: 'オンライン共有テスト',
      permission: 'view-only',
      maxViews: 1,
      expiresInDays: 3,
      mode: 'firestore-link',
      position: 'neutral',
      pseudonymized: false,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('INVALID_INPUT');
    }
    expect(h.getCase()?.shares).toHaveLength(0);
  });

  it('[Confirmation] SLICE-C14-DOCX: exportECertifiedMailDocx は O-06 へ委譲し、事案未選択時は INVALID_INPUT で拒否する', async () => {
    const h = mountSubmissionShareSlice({});
    const sampleDraft = {
      orientation: 'a4-portrait-horizontal' as const,
      fontSizePt: 10.5,
      marginsMm: { topMm: 20, bottomMm: 20, leftMm: 20, rightMm: 20 },
      stampMarginEdge: 'top' as const,
      title: '通知書',
      documentDateText: '令和8年5月1日',
      sender: { name: '差出人', address: '東京都千代田区1-1-1' },
      recipient: { name: '受取人', address: '東京都新宿区2-2-2' },
      bodyText: '通知本文',
    };
    const okRes = await h.slice.exportECertifiedMailDocx({
      draft: sampleDraft,
      displayMode: 'real-name',
    });
    expect(okRes.ok).toBe(true);
    expect(h.exportDocxSpy).toHaveBeenCalledTimes(1);

    const noCase = mountSubmissionShareSlice({ initialCase: null });
    const failRes = await noCase.slice.exportECertifiedMailDocx({
      draft: sampleDraft,
      displayMode: 'real-name',
    });
    expect(failRes.ok).toBe(false);
  });
});
