/**
 * Phase 4 (Red) テスト: D-29 ScopedSharePolicyEngine
 * SSOT: docs/interfaces/D29-scoped-share-policy-engine.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D29-C01..C03, D29-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { scopedSharePolicyEngine } from '../scopedSharePolicyEngine';

const VALID_SHARE_ID = 'share_1234567890abcdef_high_entropy';

describe('D-29: ScopedSharePolicyEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D29-C01: validateShareSpec・buildShareUrlWithFragment・parseShareFragmentKey は鍵を #key= フラグメント限定で往復する', () => {
      // Act
      const specRes = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: '弁護士相談パッケージ',
          mode: 'firestore-link',
          permission: 'view-only',
          maxViews: 10,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
        },
        '2026-04-01T00:00:00.000Z',
      );
      const urlRes = scopedSharePolicyEngine.buildShareUrlWithFragment(
        'https://shokoban.example.com',
        VALID_SHARE_ID,
        'Base64UrlEncodedKey_ABCDEF123456',
      );

      // Assert
      expect(specRes.ok && urlRes.ok).toBe(true);
      if (urlRes.ok) {
        const parsedUrl = new URL(urlRes.value);
        expect(parsedUrl.searchParams.get('share')).toBe(VALID_SHARE_ID);
        expect(parsedUrl.searchParams.has('key')).toBe(false);
        expect(parsedUrl.hash).toContain('key=Base64UrlEncodedKey_ABCDEF123456');

        const parsedKey = scopedSharePolicyEngine.parseShareFragmentKey(parsedUrl.hash);
        expect(parsedKey.ok).toBe(true);
        if (parsedKey.ok) {
          expect(parsedKey.value).toBe('Base64UrlEncodedKey_ABCDEF123456');
        }
      }
    });

    it('[Confirmation] D29-C02: derivePasscodeBoundKey は決定的 32 バイト鍵を導出し別パスコードで別鍵を返す', () => {
      // Arrange
      const baseKey = new Uint8Array(32).fill(7);
      const salt = new Uint8Array(16).fill(3);

      // Act
      const keyA1 = scopedSharePolicyEngine.derivePasscodeBoundKey(baseKey, 'secret-1234', salt);
      const keyA2 = scopedSharePolicyEngine.derivePasscodeBoundKey(baseKey, 'secret-1234', salt);
      const keyB = scopedSharePolicyEngine.derivePasscodeBoundKey(baseKey, 'other-9999', salt);

      // Assert
      expect(keyA1.ok && keyA2.ok && keyB.ok).toBe(true);
      if (keyA1.ok && keyA2.ok && keyB.ok) {
        expect(keyA1.value.byteLength).toBe(32);
        expect(Array.from(keyA1.value)).toEqual(Array.from(keyA2.value));
        expect(Array.from(keyA1.value)).not.toEqual(Array.from(keyB.value));
      }
    });

    it('[Confirmation] D29-C03: evaluateAccessState は有効状態に対して accessible=true, terminalReason=null を返す', () => {
      // Act
      const result = scopedSharePolicyEngine.evaluateAccessState(
        {
          revoked: false,
          viewCount: 2,
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
        },
        '2026-04-01T00:00:00.000Z',
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.accessible).toBe(true);
        expect(result.value.terminalReason).toBeNull();
      }
    });
  });

  describe('[Falsification] 破壊的テスト・範囲外maxViews・クエリ鍵混入・終端状態ロック', () => {
    it('[Falsification #2/#3/#11] D29-F01: maxViews範囲外・過去期限・短shareId・クエリ鍵混入は INVALID_INPUT を返す', () => {
      // Act
      const zeroViews = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: 'テスト',
          mode: 'offline-html',
          permission: 'view-only',
          maxViews: 0,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
        },
        '2026-04-01T00:00:00.000Z',
      );
      const overViews = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: 'テスト',
          mode: 'offline-html',
          permission: 'view-only',
          maxViews: 101,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
        },
        '2026-04-01T00:00:00.000Z',
      );
      const pastExpire = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: 'テスト',
          mode: 'offline-html',
          permission: 'view-only',
          maxViews: 5,
          expiresAtIso: '2026-04-01T00:00:00.000Z',
          passcodeRequired: false,
        },
        '2026-04-01T00:00:00.000Z',
      );
      const shortId = scopedSharePolicyEngine.buildShareUrlWithFragment(
        'https://shokoban.example.com',
        'short',
        'valid_key_1234',
      );
      const queryKeyLeak = scopedSharePolicyEngine.buildShareUrlWithFragment(
        'https://shokoban.example.com/?key=leaked',
        VALID_SHARE_ID,
        'valid_key_1234',
      );

      // Assert
      for (const failure of [zeroViews, overViews, pastExpire, shortId, queryKeyLeak]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #9] D29-F02: 失効済・閲覧上限到達・期限切れの各アクセス評価は TERMINAL_STATE_LOCKED を返す', () => {
      // Act
      const revoked = scopedSharePolicyEngine.evaluateAccessState(
        {
          revoked: true,
          viewCount: 0,
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
        },
        '2026-04-01T00:00:00.000Z',
      );
      const exhausted = scopedSharePolicyEngine.evaluateAccessState(
        {
          revoked: false,
          viewCount: 5,
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
        },
        '2026-04-01T00:00:00.000Z',
      );
      const expired = scopedSharePolicyEngine.evaluateAccessState(
        {
          revoked: false,
          viewCount: 0,
          maxViews: 5,
          expiresAtIso: '2026-04-01T00:00:00.000Z',
        },
        '2026-04-01T00:00:00.000Z',
      );

      // Assert
      for (const failure of [revoked, exhausted, expired]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('TERMINAL_STATE_LOCKED');
        }
      }
    });

    it('[Confirmation] D29-C04: watermarkText 120文字境界の正規化と buildPasscodeBindingSalt による決定論的パスコード結合鍵往復が成立する', () => {
      // Arrange
      const exact120 = '透'.repeat(120);
      const baseKey = new Uint8Array(32).fill(11);

      // Act
      const validWatermark = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: '弁護士共有',
          mode: 'firestore-link',
          permission: 'view-only',
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: true,
          watermarkText: `  ${exact120}  `,
        },
        '2026-04-01T00:00:00.000Z',
      );
      const blankWatermark = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: '弁護士共有',
          mode: 'firestore-link',
          permission: 'view-only',
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
          watermarkText: '   ',
        },
        '2026-04-01T00:00:00.000Z',
      );
      const salt1 = scopedSharePolicyEngine.buildPasscodeBindingSalt(VALID_SHARE_ID);
      const salt2 = scopedSharePolicyEngine.buildPasscodeBindingSalt(VALID_SHARE_ID);

      // Assert
      expect(validWatermark.ok && blankWatermark.ok && salt1.ok && salt2.ok).toBe(true);
      if (validWatermark.ok && blankWatermark.ok && salt1.ok && salt2.ok) {
        expect(validWatermark.value.watermarkText).toBe(exact120);
        expect(blankWatermark.value.watermarkText).toBeUndefined();
        expect(salt1.value.byteLength).toBeGreaterThanOrEqual(48);
        expect(Array.from(salt1.value)).toEqual(Array.from(salt2.value));

        const bound1 = scopedSharePolicyEngine.derivePasscodeBoundKey(
          baseKey,
          'pass-9876',
          salt1.value,
        );
        const bound2 = scopedSharePolicyEngine.derivePasscodeBoundKey(
          baseKey,
          'pass-9876',
          salt2.value,
        );
        expect(bound1.ok && bound2.ok).toBe(true);
        if (bound1.ok && bound2.ok) {
          expect(Array.from(bound1.value)).toEqual(Array.from(bound2.value));
        }
      }
    });

    it('[Falsification #2/#3/#11] D29-F03: 121文字 watermarkText・不正 shareId ソルト生成を拒否し、別 shareId では別結合鍵になる', () => {
      // Arrange
      const baseKey = new Uint8Array(32).fill(11);
      const otherShareId = 'share_fedcba0987654321_other_id';

      // Act
      const tooLongWatermark = scopedSharePolicyEngine.validateShareSpec(
        {
          shareId: VALID_SHARE_ID,
          caseId: 'case_001',
          title: '弁護士共有',
          mode: 'firestore-link',
          permission: 'view-only',
          maxViews: 5,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
          watermarkText: '透'.repeat(121),
        },
        '2026-04-01T00:00:00.000Z',
      );
      const invalidSalt = scopedSharePolicyEngine.buildPasscodeBindingSalt('bad$id');
      const saltA = scopedSharePolicyEngine.buildPasscodeBindingSalt(VALID_SHARE_ID);
      const saltB = scopedSharePolicyEngine.buildPasscodeBindingSalt(otherShareId);

      // Assert
      expect(tooLongWatermark.ok).toBe(false);
      if (!tooLongWatermark.ok) {
        expect(tooLongWatermark.error.code).toBe('INVALID_INPUT');
      }
      expect(invalidSalt.ok).toBe(false);
      if (!invalidSalt.ok) {
        expect(invalidSalt.error.code).toBe('INVALID_INPUT');
      }
      expect(saltA.ok && saltB.ok).toBe(true);
      if (saltA.ok && saltB.ok) {
        const keyA = scopedSharePolicyEngine.derivePasscodeBoundKey(
          baseKey,
          'same-pass',
          saltA.value,
        );
        const keyB = scopedSharePolicyEngine.derivePasscodeBoundKey(
          baseKey,
          'same-pass',
          saltB.value,
        );
        expect(keyA.ok && keyB.ok).toBe(true);
        if (keyA.ok && keyB.ok) {
          expect(Array.from(keyA.value)).not.toEqual(Array.from(keyB.value));
        }
      }
    });
  });

  describe('[Wave 6] 共有証跡添付検証 validateShareAttachments ＆ 権限解決 resolvePermissionCapabilities', () => {
    const validSha = 'a'.repeat(64);
    const makeAttachment = (
      id: string,
      mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' | 'text/plain',
      bytes: Uint8Array,
      overrides?: Partial<{
        readonly fileName: string;
        readonly byteSize: number;
        readonly contentBase64: string;
        readonly sha256: string;
        readonly title: string;
      }>,
    ) => ({
      evidenceId: id,
      title: overrides?.title ?? `証跡 ${id}`,
      fileName: overrides?.fileName ?? `${id}.bin`,
      mimeType,
      sha256: overrides?.sha256 ?? validSha,
      byteSize: overrides?.byteSize ?? bytes.byteLength,
      redactedForShare: false,
      contentBase64: overrides?.contentBase64 ?? Buffer.from(bytes).toString('base64'),
    });

    it('[Confirmation] D29-C05: validateShareAttachments は許可5MIME・byteSize実長一致・358,400バイト境界・空配列を受理する', () => {
      // Arrange
      const fiveAllowed = [
        makeAttachment('E-001', 'image/png', new Uint8Array([1, 2, 3, 4]), { fileName: 'a.png' }),
        makeAttachment('E-002', 'image/jpeg', new Uint8Array([5, 6, 7]), { fileName: 'b.jpg' }),
        makeAttachment('E-003', 'image/webp', new Uint8Array([8, 9]), { fileName: 'c.webp' }),
        makeAttachment('E-004', 'application/pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
          fileName: 'd.pdf',
        }),
        makeAttachment('E-005', 'text/plain', new TextEncoder().encode('hello'), {
          fileName: 'e.txt',
        }),
      ];
      const exactFirestoreLimit = [
        makeAttachment('E-010', 'image/png', new Uint8Array(358_400), { fileName: 'exact.png' }),
      ];

      // Act
      const emptyRes = scopedSharePolicyEngine.validateShareAttachments([]);
      const fiveRes = scopedSharePolicyEngine.validateShareAttachments(fiveAllowed);
      const exactRes = scopedSharePolicyEngine.validateShareAttachments(
        exactFirestoreLimit,
        358_400,
      );

      // Assert
      expect(emptyRes.ok && fiveRes.ok && exactRes.ok).toBe(true);
      if (emptyRes.ok && fiveRes.ok && exactRes.ok) {
        expect(emptyRes.value).toEqual([]);
        expect(fiveRes.value).toHaveLength(5);
        expect(exactRes.value[0]?.byteSize).toBe(358_400);
      }
    });

    it('[Confirmation] D29-C06: resolvePermissionCapabilities は view-only と download-allowed の4フラグを一意解決する', () => {
      // Act
      const viewOnly = scopedSharePolicyEngine.resolvePermissionCapabilities('view-only');
      const downloadAllowed =
        scopedSharePolicyEngine.resolvePermissionCapabilities('download-allowed');

      // Assert
      expect(viewOnly.ok && downloadAllowed.ok).toBe(true);
      if (viewOnly.ok && downloadAllowed.ok) {
        expect(viewOnly.value).toEqual({
          permission: 'view-only',
          canPreviewAttachments: true,
          canDownloadAttachments: false,
          canPrintOrSaveRaw: false,
          requireWatermarkOverlay: true,
        });
        expect(downloadAllowed.value).toEqual({
          permission: 'download-allowed',
          canPreviewAttachments: true,
          canDownloadAttachments: true,
          canPrintOrSaveRaw: true,
          requireWatermarkOverlay: false,
        });
      }
    });

    it('[Falsification #1/#3/#11] D29-F04: 危険MIME・パストラバーサルfileName・不正sha256・空ID/タイトル・未知permissionは INVALID_INPUT を返す', () => {
      // Arrange
      const sample = new Uint8Array([1, 2, 3, 4]);
      const badCases = [
        makeAttachment('E-001', 'text/html' as unknown as 'text/plain', sample),
        makeAttachment('E-001', 'image/svg+xml' as unknown as 'image/png', sample),
        makeAttachment('E-001', 'application/javascript' as unknown as 'text/plain', sample),
        makeAttachment('E-001', 'image/png', sample, { fileName: '../secret.png' }),
        makeAttachment('E-001', 'image/png', sample, { fileName: 'dir/file.png' }),
        makeAttachment('E-001', 'image/png', sample, { fileName: 'dir\\file.png' }),
        makeAttachment('E-001', 'image/png', sample, { fileName: 'bad\u0000name.png' }),
        makeAttachment('E-001', 'image/png', sample, { fileName: `${'a'.repeat(177)}.png` }),
        makeAttachment('E-001', 'image/png', sample, { sha256: 'NOT_HEX' }),
        makeAttachment('   ', 'image/png', sample),
        makeAttachment('E-001', 'image/png', sample, { title: '   ' }),
      ];

      // Act & Assert
      for (const bad of badCases) {
        const res = scopedSharePolicyEngine.validateShareAttachments([bad]);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
      const badPerm = scopedSharePolicyEngine.resolvePermissionCapabilities(
        'admin' as unknown as 'view-only',
      );
      expect(badPerm.ok).toBe(false);
      if (!badPerm.ok) expect(badPerm.error.code).toBe('INVALID_INPUT');
    });

    it('[Falsification #2/#3/#7] D29-F05: 申告byteSize詐称・不正Base64・不正maxTotalBytesはすべて INVALID_INPUT を返す', () => {
      // Arrange
      const actual100 = new Uint8Array(100);
      const validAtt = makeAttachment('E-001', 'image/png', actual100);

      // Act
      const spoofedSmaller = scopedSharePolicyEngine.validateShareAttachments([
        makeAttachment('E-001', 'image/png', actual100, { byteSize: 10 }),
      ]);
      const spoofedLarger = scopedSharePolicyEngine.validateShareAttachments([
        makeAttachment('E-001', 'image/png', actual100, { byteSize: 200 }),
      ]);
      const dataUri = scopedSharePolicyEngine.validateShareAttachments([
        makeAttachment('E-001', 'image/png', actual100, {
          contentBase64: `data:image/png;base64,${Buffer.from(actual100).toString('base64')}`,
        }),
      ]);
      const blankB64 = scopedSharePolicyEngine.validateShareAttachments([
        makeAttachment('E-001', 'image/png', actual100, { contentBase64: '' }),
      ]);
      const zeroLimit = scopedSharePolicyEngine.validateShareAttachments([validAtt], 0);
      const negLimit = scopedSharePolicyEngine.validateShareAttachments([validAtt], -1);
      const nanLimit = scopedSharePolicyEngine.validateShareAttachments([validAtt], Number.NaN);
      const infLimit = scopedSharePolicyEngine.validateShareAttachments(
        [validAtt],
        Number.POSITIVE_INFINITY,
      );

      // Assert
      for (const failure of [
        spoofedSmaller,
        spoofedLarger,
        dataUri,
        blankB64,
        zeroLimit,
        negLimit,
        nanLimit,
        infLimit,
      ]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #2/#4/#10] D29-F06: 重複 evidenceId は DUPLICATE_ENTITY、358,400バイト1バイト超過は SIZE_LIMIT_EXCEEDED を返す', () => {
      // Arrange
      const duplicateRes = scopedSharePolicyEngine.validateShareAttachments([
        makeAttachment('E-001', 'image/png', new Uint8Array([1, 2])),
        makeAttachment('E-001', 'image/png', new Uint8Array([3, 4])),
      ]);
      const overLimitRes = scopedSharePolicyEngine.validateShareAttachments(
        [
          makeAttachment('E-001', 'image/png', new Uint8Array(200_000)),
          makeAttachment('E-002', 'image/png', new Uint8Array(158_401)),
        ],
        358_400,
      );

      // Assert
      expect(duplicateRes.ok).toBe(false);
      if (!duplicateRes.ok) expect(duplicateRes.error.code).toBe('DUPLICATE_ENTITY');
      expect(overLimitRes.ok).toBe(false);
      if (!overLimitRes.ok) expect(overLimitRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    });
  });
});
