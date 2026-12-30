/**
 * Phase 4 (Red) テスト: B-14 OfflineShareHtmlBuilder
 * SSOT: docs/interfaces/B14-offline-share-html-builder.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-14)
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  type AadContext,
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type CsprngPort,
} from '../../../domain/common/contracts';
import { cascadeAeadCipher } from '../../../domain/crypto/cascadeAeadCipher';
import { scopedSharePolicyEngine } from '../../../domain/share/scopedSharePolicyEngine';
import { b14OfflineShareHtmlBuilder } from '../b14OfflineShareHtmlBuilder';

const SHARE_KEY_BASE32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function encodeShareKeyBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += SHARE_KEY_BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += SHARE_KEY_BASE32[(value << (5 - bits)) & 31];
  }
  const groups = out.match(/.{1,4}/g) ?? [out];
  return `SKB-${groups.join('-')}`;
}

function makeEnvelope(aadCanonical = 'aad:share_001'): CascadeEnvelope {
  return {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: 'AAAAAAAAAAAAAAAAAAAAAA==',
    aesIvBase64: 'AAAAAAAAAAAAAAAA',
    xchachaNonceBase64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    ciphertextBase64: btoa('encrypted-share-payload'),
    aadCanonical,
    blockSize: 4096,
  };
}

function makeDeterministicRng(seed = 7): CsprngPort {
  let state = seed;
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        state = (state * 1103515245 + 12345) & 0x7fffffff;
        out[i] = (state >>> 16) & 0xff;
      }
      return out;
    },
  };
}

function extractStandaloneDecryptFn(
  html: string,
): (envelope: CascadeEnvelope, shareKeyText: string, passcode: string) => Promise<string> {
  const scriptMatches = Array.from(html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi));
  const logicScript = scriptMatches.find((m) => !m[0].includes('application/json'))?.[1];
  if (!logicScript) {
    throw new Error('Inline decryptor script not found in generated HTML.');
  }
  const factory = new Function(
    'window',
    'document',
    'crypto',
    `${logicScript}\nreturn window.__shokobanOfflineDecrypt;`,
  ) as (
    win: Record<string, unknown>,
    doc: { getElementById: () => null },
    c: Crypto,
  ) =>
    | ((envelope: CascadeEnvelope, shareKeyText: string, passcode: string) => Promise<string>)
    | undefined;
  const fakeWin: Record<string, unknown> = {};
  const fn = factory(fakeWin, { getElementById: () => null }, globalThis.crypto);
  if (typeof fn !== 'function') {
    throw new Error('Standalone decryptor function __shokobanOfflineDecrypt was not exposed.');
  }
  return fn;
}

describe('B-14: OfflineShareHtmlBuilder', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B14-C01: buildSelfContainedHtml は外部CDNゼロ・暗号文エンベロープ埋込済の完全自己完結HTMLを生成する', () => {
      // Act
      const result = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '事案A 弁護士相談用パッケージ',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: true,
        envelope: makeEnvelope(),
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toContain('<!DOCTYPE html>');
        expect(result.value).toContain(
          '<script id="shokoban-encrypted-envelope" type="application/json">',
        );
        expect(result.value).not.toMatch(/https?:\/\/(?:cdn|unpkg|cdnjs|fonts\.googleapis)/i);
        expect(result.value).not.toContain('innerHTML');
      }
    });

    it('[Confirmation] B14-C02: 内蔵単体復号スクリプトが外部通信ゼロで実 CascadeEnvelope（SK単独・パスコード結合双方）を完全復号する', async () => {
      // Arrange
      const rng = makeDeterministicRng(42);
      const rawSk = rng.randomBytes(32);
      const encodedSk = encodeShareKeyBase32(rawSk);
      const shareId = 'shr_standalone_test_0001';
      const aadCtx: AadContext = {
        tenantUid: 'tenant_local',
        scope: 'case',
        caseId: 'case_001',
        recordType: 'scoped-share',
        recordId: shareId,
        keyVersion: 1,
      };
      const payloadObj = {
        title: '弁護士初回相談まとめ（仮名済）',
        position: 'plaintiff',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        summary: '契約書 E-001 と振込履歴 TX-002 の要点整理',
        evidences: [{ id: 'E-001', title: '業務委託契約書', sha256: 'abc123' }],
        timelineEvents: [],
        lawRefs: [],
      };
      const plainBytes = new TextEncoder().encode(JSON.stringify(payloadObj));

      // 1) Share key only
      const encPlainRes = cascadeAeadCipher.encryptCascade(plainBytes, rawSk, aadCtx, rng, {
        blockSize: 256,
      });
      expect(encPlainRes.ok).toBe(true);
      if (!encPlainRes.ok) return;
      const commonPlainEnv: CascadeEnvelope = encPlainRes.value;

      // 2) Share key + Passcode binding
      const saltRes = scopedSharePolicyEngine.buildPasscodeBindingSalt(shareId);
      expect(saltRes.ok).toBe(true);
      if (!saltRes.ok) return;
      const boundRes = scopedSharePolicyEngine.derivePasscodeBoundKey(
        rawSk,
        'my-secret-pass-2026',
        saltRes.value,
      );
      expect(boundRes.ok).toBe(true);
      if (!boundRes.ok) return;
      const encPassRes = cascadeAeadCipher.encryptCascade(plainBytes, boundRes.value, aadCtx, rng, {
        blockSize: 256,
      });
      expect(encPassRes.ok).toBe(true);
      if (!encPassRes.ok) return;
      const commonPassEnv: CascadeEnvelope = encPassRes.value;

      // Act
      const htmlRes = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: payloadObj.title,
        exportedAtIso: payloadObj.exportedAtIso,
        permission: 'view-only',
        passcodeRequired: true,
        envelope: commonPassEnv,
      });
      expect(htmlRes.ok).toBe(true);
      if (!htmlRes.ok) return;

      const decryptFn = extractStandaloneDecryptFn(htmlRes.value);
      const decPlainText = await decryptFn(commonPlainEnv, encodedSk, '');
      const decPassText = await decryptFn(commonPassEnv, encodedSk, 'my-secret-pass-2026');

      // Assert
      expect(JSON.parse(decPlainText)).toEqual(payloadObj);
      expect(JSON.parse(decPassText)).toEqual(payloadObj);
      expect(htmlRes.value).not.toContain(encodedSk);
      expect(htmlRes.value).not.toContain('my-secret-pass-2026');
    });

    it('[Confirmation] B14-C03: buildOfflineShareZip は index.html・envelope JSON・手順書を格納した完全オフラインZIPを生成する', async () => {
      // Arrange
      const envelope = makeEnvelope(
        'shokoban-cascade-v1|tenant|case|case_1|scoped-share|shr_zip_0001|1',
      );

      // Act
      const zipRes = await b14OfflineShareHtmlBuilder.buildOfflineShareZip({
        shareTitle: 'ZIP相談パッケージ',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'download-allowed',
        passcodeRequired: false,
        envelope,
      });

      // Assert
      expect(zipRes.ok).toBe(true);
      if (!zipRes.ok) return;
      expect(zipRes.value.archiveFileName).toMatch(/\.zip$/);
      const loaded = await JSZip.loadAsync(zipRes.value.zipBytes);
      const indexHtml = await loaded.file('index.html')?.async('string');
      const envelopeJson = await loaded.file('envelope.shokoban-share.json')?.async('string');
      const readme = await loaded.file('README_HOW_TO_OPEN.txt')?.async('string');
      expect(indexHtml).toContain('<!DOCTYPE html>');
      expect(indexHtml).not.toContain('innerHTML');
      expect(envelopeJson).toBeTruthy();
      expect(JSON.parse(envelopeJson ?? '{}')).toEqual(envelope);
      expect(readme).toContain('index.html');
    });
  });

  describe('[Falsification] 破壊的テスト・空入力・</script> XSS ブレークアウト完全防御', () => {
    it('[Falsification #1] B14-F01: 空shareTitle・空ciphertextBase64・不正exportedAtIsoは INVALID_INPUT を返す', () => {
      // Act
      const emptyTitle = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '  ',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: makeEnvelope(),
      });
      const emptyCipher = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '有効タイトル',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: { ...makeEnvelope(), ciphertextBase64: '' },
      });
      const badIso = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '有効タイトル',
        exportedAtIso: 'not-iso',
        permission: 'download-allowed',
        passcodeRequired: false,
        envelope: makeEnvelope(),
      });

      // Assert
      for (const failure of [emptyTitle, emptyCipher, badIso]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #11] B14-F02: タイトルおよびエンベロープ内の </script><script>alert(1)</script>・--> XSS注入を完全エスケープする', () => {
      // Arrange
      const xssVector = '</script><script>alert(1)</script><!-- -->';

      // Act
      const result = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: `相談資料 ${xssVector}`,
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: makeEnvelope(`aad:${xssVector}`),
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).not.toContain('<script>alert(1)</script>');
        expect(result.value).toContain('\\u003c/script\\u003e');
        expect(result.value).toContain('&lt;/script&gt;');
      }
    });

    it('[Falsification #1/#11] B14-F03: buildOfflineShareZip の不正入力拒否および単体復号の改ざん/誤鍵拒否', async () => {
      // Arrange
      const rng = makeDeterministicRng(99);
      const rawSk = rng.randomBytes(32);
      const wrongSk = rng.randomBytes(32);
      const encodedWrong = encodeShareKeyBase32(wrongSk);

      const encRes = cascadeAeadCipher.encryptCascade(
        new TextEncoder().encode('{"secret":"confidential"}'),
        rawSk,
        {
          tenantUid: 't1',
          scope: 'case',
          caseId: 'c1',
          recordType: 'scoped-share',
          recordId: 'shr_tamper_test_0001',
          keyVersion: 1,
        },
        rng,
        { blockSize: 256 },
      );
      expect(encRes.ok).toBe(true);
      if (!encRes.ok) return;
      const commonEnv: CascadeEnvelope = encRes.value;

      // Act
      const invalidZip = await b14OfflineShareHtmlBuilder.buildOfflineShareZip({
        shareTitle: '',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: commonEnv,
      });
      const htmlRes = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '改ざん検証テスト',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: commonEnv,
      });

      // Assert
      expect(invalidZip.ok).toBe(false);
      if (!invalidZip.ok) expect(invalidZip.error.code).toBe('INVALID_INPUT');
      expect(htmlRes.ok).toBe(true);
      if (!htmlRes.ok) return;

      const decryptFn = extractStandaloneDecryptFn(htmlRes.value);
      await expect(decryptFn(commonEnv, encodedWrong, '')).rejects.toThrow();
    });
  });

  describe('[Wave 6] 単体復号HTMLの証跡添付プレビュー ＆ view-only / download-allowed 権限制御', () => {
    interface FakeDomElement {
      readonly tagName: string;
      id: string;
      className: string;
      textContent: string;
      value: string;
      src: string;
      href: string;
      download: string;
      alt: string;
      title: string;
      type: string;
      style: Record<string, string>;
      readonly children: FakeDomElement[];
      readonly firstChild: FakeDomElement | null;
      readonly listeners: Record<string, Array<(ev: { preventDefault: () => void }) => void>>;
      appendChild(child: FakeDomElement): FakeDomElement;
      removeChild(child: FakeDomElement): FakeDomElement;
      addEventListener(event: string, cb: (ev: { preventDefault: () => void }) => void): void;
      setAttribute(name: string, value: string): void;
      click(): void;
      readonly attributes: Record<string, string>;
    }

    function createFakeDom(envelopeJsonText: string, shareKeyValue: string, passcodeValue = '') {
      const elementsById = new Map<string, FakeDomElement>();
      const createdElements: FakeDomElement[] = [];
      let innerHtmlSetCount = 0;
      const createEl = (tag: string): FakeDomElement => {
        const el: FakeDomElement = {
          tagName: tag.toUpperCase(),
          id: '',
          className: '',
          textContent: '',
          value: '',
          src: '',
          href: '',
          download: '',
          alt: '',
          title: '',
          type: '',
          style: {},
          children: [],
          get firstChild() {
            return this.children[0] ?? null;
          },
          listeners: {},
          attributes: {},
          appendChild(child) {
            this.children.push(child);
            return child;
          },
          removeChild(child) {
            const idx = this.children.indexOf(child);
            if (idx >= 0) this.children.splice(idx, 1);
            return child;
          },
          addEventListener(event, cb) {
            this.listeners[event] ??= [];
            this.listeners[event].push(cb);
          },
          setAttribute(name, value) {
            this.attributes[name] = value;
            if (name === 'download') this.download = value;
          },
          click() {
            for (const cb of this.listeners.click ?? []) {
              cb({ preventDefault: () => undefined });
            }
          },
        };
        Object.defineProperty(el, 'innerHTML', {
          get: () => '',
          set: () => {
            innerHtmlSetCount += 1;
          },
        });
        createdElements.push(el);
        return el;
      };

      const register = (id: string, tag: string, initial?: Partial<FakeDomElement>) => {
        const el = createEl(tag);
        el.id = id;
        if (initial?.textContent !== undefined) el.textContent = initial.textContent;
        if (initial?.value !== undefined) el.value = initial.value;
        elementsById.set(id, el);
        return el;
      };

      register('shokoban-encrypted-envelope', 'script', { textContent: envelopeJsonText });
      register('share-key-input', 'input', { value: shareKeyValue });
      register('share-passcode-input', 'input', { value: passcodeValue });
      const btn = register('unlock-btn', 'button');
      const statusEl = register('status-output', 'pre');
      const resultEl = register('decrypted-viewer', 'section');
      const body = createEl('body');

      const doc = {
        body,
        getElementById: (id: string) => elementsById.get(id) ?? null,
        createElement: (tag: string) => createEl(tag),
      };

      return {
        doc,
        btn,
        statusEl,
        resultEl,
        createdElements,
        getInnerHtmlSetCount: () => innerHtmlSetCount,
      };
    }

    function runStandaloneViewerScript(
      html: string,
      envelope: CascadeEnvelope,
      shareKeyText: string,
      passcode = '',
    ) {
      const scriptMatches = Array.from(
        html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi),
      );
      const dataScript = scriptMatches.find((m) => m[0].includes('application/json'))?.[1];
      const logicScript = scriptMatches.find((m) => !m[0].includes('application/json'))?.[1];
      if (!logicScript) throw new Error('Inline viewer script missing');

      const dom = createFakeDom(
        dataScript ?? JSON.stringify({ permission: 'view-only', envelope }),
        shareKeyText,
        passcode,
      );
      let blobCounter = 0;
      const fakeUrl = {
        createObjectURL: () => `blob:offline-mock-${++blobCounter}`,
        revokeObjectURL: () => undefined,
      };
      const fakeWin: Record<string, unknown> = {};
      const runner = new Function('window', 'document', 'crypto', 'URL', logicScript);
      runner(fakeWin, dom.doc, globalThis.crypto, fakeUrl);
      return {
        dom,
        triggerDecrypt: async () => {
          dom.btn.click();
          await new Promise((resolve) => setTimeout(resolve, 60));
        },
      };
    }

    function encryptSharePayload(payload: unknown) {
      const rng = makeDeterministicRng(77);
      const rawSk = rng.randomBytes(32);
      const encodedSk = encodeShareKeyBase32(rawSk);
      const encRes = cascadeAeadCipher.encryptCascade(
        new TextEncoder().encode(JSON.stringify(payload)),
        rawSk,
        {
          tenantUid: 'tenant_local',
          scope: 'case',
          caseId: 'case_001',
          recordType: 'scoped-share',
          recordId: 'shr_wave6_viewer_0001',
          keyVersion: 1,
        },
        rng,
        { blockSize: 256 },
      );
      if (!encRes.ok) throw new Error('encrypt failed');
      return {
        encodedSk,
        envelope: encRes.value,
      };
    }

    it('[Confirmation] B14-C04: view-only 権限で許可5MIME安全描画・PDFツールバー抑止・透かし表示・ダウンロード0件・innerHTML 0件を強制する', async () => {
      // Arrange
      const validSha = 'a'.repeat(64);
      const payload = {
        title: '弁護士共有パッケージ',
        permission: 'view-only',
        watermarkText: '閲覧専用・甲氏事件',
        summary: '概要テキスト',
        attachments: [
          {
            evidenceId: 'E-001',
            title: '領収書画像',
            fileName: 'receipt.png',
            mimeType: 'image/png',
            sha256: validSha,
            byteSize: 4,
            redactedForShare: true,
            contentBase64: Buffer.from([1, 2, 3, 4]).toString('base64'),
          },
          {
            evidenceId: 'E-002',
            title: '契約書PDF',
            fileName: 'contract.pdf',
            mimeType: 'application/pdf',
            sha256: validSha,
            byteSize: 4,
            redactedForShare: false,
            contentBase64: Buffer.from('%PDF').toString('base64'),
          },
          {
            evidenceId: 'E-003',
            title: 'メモテキスト',
            fileName: 'memo.txt',
            mimeType: 'text/plain',
            sha256: validSha,
            byteSize: 9,
            redactedForShare: false,
            contentBase64: Buffer.from('plain<ok>', 'utf-8').toString('base64'),
          },
        ],
      };
      const { encodedSk, envelope } = encryptSharePayload(payload);
      const htmlRes = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: payload.title,
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope,
      });
      expect(htmlRes.ok).toBe(true);
      if (!htmlRes.ok) return;

      // Act
      const { dom, triggerDecrypt } = runStandaloneViewerScript(htmlRes.value, envelope, encodedSk);
      await triggerDecrypt();

      // Assert
      expect(dom.getInnerHtmlSetCount()).toBe(0);
      expect(htmlRes.value).not.toContain('innerHTML');
      const imgs = dom.createdElements.filter((e) => e.tagName === 'IMG');
      const iframes = dom.createdElements.filter((e) => e.tagName === 'IFRAME');
      const pres = dom.createdElements.filter((e) => e.tagName === 'PRE');
      const downloadLinks = dom.createdElements.filter(
        (e) => e.tagName === 'A' && Boolean(e.download),
      );
      const allText = dom.createdElements.map((e) => e.textContent).join('\n');

      expect(imgs.length).toBeGreaterThanOrEqual(1);
      expect(iframes.length).toBeGreaterThanOrEqual(1);
      expect(iframes[0]?.src).toContain('#toolbar=0&navpanes=0');
      expect(pres.some((p) => p.textContent.includes('plain<ok>'))).toBe(true);
      expect(downloadLinks).toHaveLength(0);
      expect(allText).toContain('閲覧専用・甲氏事件');
      expect(dom.createdElements.some((e) => (e.listeners.contextmenu?.length ?? 0) > 0)).toBe(
        true,
      );
    });

    it('[Confirmation] B14-C05: download-allowed ではファイル名サニタイズ付ダウンロードを生成し、認証済内側 permission=view-only が外側改ざんより優先される', async () => {
      // Arrange: Case 1 = download-allowed with traversal filename
      const validSha = 'b'.repeat(64);
      const dlPayload = {
        title: 'DL許可共有',
        permission: 'download-allowed',
        attachments: [
          {
            evidenceId: 'E-001',
            title: '証跡',
            fileName: '../../evil/dir/report.png',
            mimeType: 'image/png',
            sha256: validSha,
            byteSize: 4,
            redactedForShare: false,
            contentBase64: Buffer.from([1, 2, 3, 4]).toString('base64'),
          },
        ],
      };
      const dlEnc = encryptSharePayload(dlPayload);
      const dlHtml = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: dlPayload.title,
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'download-allowed',
        passcodeRequired: false,
        envelope: dlEnc.envelope,
      });

      // Arrange: Case 2 = outer tampered to download-allowed, inner authenticated view-only
      const innerViewOnlyPayload = {
        title: '内側閲覧専用共有',
        permission: 'view-only',
        attachments: dlPayload.attachments,
      };
      const voEnc = encryptSharePayload(innerViewOnlyPayload);
      const tamperedOuterHtml = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: innerViewOnlyPayload.title,
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'download-allowed',
        passcodeRequired: false,
        envelope: voEnc.envelope,
      });

      expect(dlHtml.ok && tamperedOuterHtml.ok).toBe(true);
      if (!dlHtml.ok || !tamperedOuterHtml.ok) return;

      // Act
      const dlRun = runStandaloneViewerScript(dlHtml.value, dlEnc.envelope, dlEnc.encodedSk);
      await dlRun.triggerDecrypt();

      const voRun = runStandaloneViewerScript(
        tamperedOuterHtml.value,
        voEnc.envelope,
        voEnc.encodedSk,
      );
      await voRun.triggerDecrypt();

      // Assert
      const dlAnchors = dlRun.dom.createdElements.filter(
        (e) => e.tagName === 'A' && Boolean(e.download),
      );
      expect(dlAnchors.length).toBeGreaterThanOrEqual(1);
      expect(dlAnchors[0]?.download).not.toContain('..');
      expect(dlAnchors[0]?.download).not.toContain('/');
      expect(dlAnchors[0]?.download).not.toContain('\\');

      const voAnchors = voRun.dom.createdElements.filter(
        (e) => e.tagName === 'A' && Boolean(e.download),
      );
      expect(voAnchors).toHaveLength(0);
      const voText = voRun.dom.createdElements.map((e) => e.textContent).join('\n');
      expect(voText).toContain('閲覧専用');
    });

    it('[Falsification #11] B14-F04: 復号ペイロード内の text/html および image/svg+xml 添付は一切プレビュー描画されない', async () => {
      // Arrange
      const validSha = 'c'.repeat(64);
      const maliciousPayload = {
        title: '悪性添付テスト',
        permission: 'view-only',
        attachments: [
          {
            evidenceId: 'E-901',
            title: 'HTML攻撃',
            fileName: 'xss.html',
            mimeType: 'text/html',
            sha256: validSha,
            byteSize: 25,
            redactedForShare: false,
            contentBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
          },
          {
            evidenceId: 'E-902',
            title: 'SVG攻撃',
            fileName: 'xss.svg',
            mimeType: 'image/svg+xml',
            sha256: validSha,
            byteSize: 25,
            redactedForShare: false,
            contentBase64: Buffer.from('<svg onload="alert(1)"/>').toString('base64'),
          },
        ],
      };
      const enc = encryptSharePayload(maliciousPayload);
      const htmlRes = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: maliciousPayload.title,
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'view-only',
        passcodeRequired: false,
        envelope: enc.envelope,
      });
      expect(htmlRes.ok).toBe(true);
      if (!htmlRes.ok) return;

      // Act
      const run = runStandaloneViewerScript(htmlRes.value, enc.envelope, enc.encodedSk);
      await run.triggerDecrypt();

      // Assert
      expect(run.dom.getInnerHtmlSetCount()).toBe(0);
      expect(run.dom.createdElements.filter((e) => e.tagName === 'IMG')).toHaveLength(0);
      expect(run.dom.createdElements.filter((e) => e.tagName === 'IFRAME')).toHaveLength(0);
    });

    it('[Falsification #1/#3] B14-F05: 未知 permission を buildSelfContainedHtml / buildOfflineShareZip に渡すと INVALID_INPUT を返す', async () => {
      // Act
      const badHtml = b14OfflineShareHtmlBuilder.buildSelfContainedHtml({
        shareTitle: '有効タイトル',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'admin' as unknown as 'view-only',
        passcodeRequired: false,
        envelope: makeEnvelope(),
      });
      const badZip = await b14OfflineShareHtmlBuilder.buildOfflineShareZip({
        shareTitle: '有効タイトル',
        exportedAtIso: '2026-04-01T00:00:00.000Z',
        permission: 'admin' as unknown as 'view-only',
        passcodeRequired: false,
        envelope: makeEnvelope(),
      });

      // Assert
      expect(badHtml.ok).toBe(false);
      if (!badHtml.ok) expect(badHtml.error.code).toBe('INVALID_INPUT');
      expect(badZip.ok).toBe(false);
      if (!badZip.ok) expect(badZip.error.code).toBe('INVALID_INPUT');
    });
  });
});
