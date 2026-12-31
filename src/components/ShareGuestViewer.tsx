import { Download, Eye, FileKey2, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import appCrestImg from '../assets/images/shokoban_app_icon_1796983560510.jpg';
import { base64Codec } from '../domain/common/base64';
import type { DisplayFontSizeKey } from '../domain/config/vaultConfigPolicy.contract';
import type { CascadeEnvelope } from '../domain/contracts';
import { CANONICAL_CIPHER_SUITE_VERSION, CIPHER_SUITE_VERSION } from '../domain/contracts';
import { cascadeAeadCipher } from '../domain/crypto/cascadeAeadCipher';
import { PAYLOAD_BLOCK_SIZE_BYTES } from '../domain/crypto/cascadeAeadCipher.contract';
import { scopedSharePolicyEngine } from '../domain/share/scopedSharePolicyEngine';
import type {
  SharedEvidenceAttachment,
  SharePermissionMode,
} from '../domain/share/scopedSharePolicyEngine.contract';
import { browserRuntimeClockPort } from '../store/runtime/clockBridge';
import {
  createBrowserFirebaseSdkPort,
  createFirebaseVaultGateway,
  defaultCryptoWorkerClient,
  triggerBrowserDownload,
} from '../store/runtime/uiAdapterBridge';
import { vaultKeyLifecycleService } from '../store/services/vaultKeyLifecycleService';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { StandaloneTopBar } from './pure/StandaloneTopBar';

const guestShareFirebaseGateway = createFirebaseVaultGateway({
  sdk: createBrowserFirebaseSdkPort(),
  clock: browserRuntimeClockPort,
});

function toCascadeEnvelope(docData: Record<string, unknown>): CascadeEnvelope | null {
  if (
    typeof docData.saltBase64 !== 'string' ||
    typeof docData.aesIvBase64 !== 'string' ||
    typeof docData.xchachaNonceBase64 !== 'string' ||
    typeof docData.ciphertextBase64 !== 'string' ||
    typeof docData.aadCanonical !== 'string'
  ) {
    return null;
  }
  const rawSuite =
    typeof docData.suite === 'string' ? docData.suite : CANONICAL_CIPHER_SUITE_VERSION;
  const normalizedSuite =
    rawSuite === CANONICAL_CIPHER_SUITE_VERSION
      ? CANONICAL_CIPHER_SUITE_VERSION
      : CIPHER_SUITE_VERSION;
  return {
    suite: normalizedSuite,
    saltBase64: docData.saltBase64,
    aesIvBase64: docData.aesIvBase64,
    xchachaNonceBase64: docData.xchachaNonceBase64,
    ciphertextBase64: docData.ciphertextBase64,
    aadCanonical: docData.aadCanonical,
    blockSize: Number(docData.blockSize ?? PAYLOAD_BLOCK_SIZE_BYTES),
  };
}

function sanitizeDownloadFileName(rawName: string): string {
  const cleaned = rawName
    .replace(/[/\\]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/[^a-zA-Z0-9._\-\u3000-\u9FFF\uF900-\uFAFF]/g, '_')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'shokoban_attachment';
}

interface DecryptedSharePackage {
  readonly title: string;
  readonly position: string;
  readonly permission?: SharePermissionMode;
  readonly exportedAtIso: string;
  readonly summary: string;
  readonly watermarkText?: string;
  readonly attachments?: readonly SharedEvidenceAttachment[];
  readonly evidences: readonly {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly sha256: string;
    readonly recordedAtIso: string;
  }[];
  readonly timelineEvents: readonly {
    readonly id: string;
    readonly occurredAt: string | null;
    readonly precision: string;
    readonly title: string;
    readonly description: string;
  }[];
  readonly lawRefs: readonly {
    readonly id: string;
    readonly lawTitle: string;
    readonly articleNum: string;
    readonly attribution: string;
  }[];
}

interface PreparedAttachmentPreview {
  readonly attachment: SharedEvidenceAttachment;
  readonly bytes: Uint8Array;
  readonly objectUrl: string | null;
  readonly textContent: string | null;
}

export interface ShareGuestViewerProps {
  readonly shareId: string | null;
  readonly onExit: () => void;
  readonly embeddedInUnifiedShell?: boolean;
  readonly darkMode: boolean;
  readonly fontSize: DisplayFontSizeKey;
  readonly onToggleDarkMode: () => void;
  readonly onChangeFontSize: (nextFontSize: DisplayFontSizeKey) => void;
}

export const ShareGuestViewer: React.FC<ShareGuestViewerProps> = ({
  shareId,
  onExit,
  embeddedInUnifiedShell = false,
  darkMode,
  fontSize,
  onToggleDarkMode,
  onChangeFontSize,
}) => {
  const [initialHashKey] = useState<string>(() => {
    if (typeof window === 'undefined') {
      return '';
    }
    const m = /^#key=(.+)$/.exec(window.location.hash);
    return m ? decodeURIComponent(m[1]) : '';
  });
  const [shareKeyInput, setShareKeyInput] = useState<string>(initialHashKey);
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [passcodeRequired, setPasscodeRequired] = useState<boolean>(false);
  const [outerPermission, setOuterPermission] = useState<SharePermissionMode>('view-only');
  const [fetchedEnvelope, setFetchedEnvelope] = useState<CascadeEnvelope | null>(null);
  const [offlineEnvelope, setOfflineEnvelope] = useState<CascadeEnvelope | null>(null);
  const [decrypted, setDecrypted] = useState<DecryptedSharePackage | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 認証済暗号ペイロード内の permission を最優先採用（外側メタの改ざんを無効化）
  const effectiveCapabilities = useMemo(() => {
    const candidatePermission: SharePermissionMode =
      decrypted?.permission === 'view-only' || decrypted?.permission === 'download-allowed'
        ? decrypted.permission
        : outerPermission === 'download-allowed'
          ? 'download-allowed'
          : 'view-only';
    const res = scopedSharePolicyEngine.resolvePermissionCapabilities(candidatePermission);
    return res.ok
      ? res.value
      : {
          permission: 'view-only' as const,
          canPreviewAttachments: true,
          canDownloadAttachments: false,
          canPrintOrSaveRaw: false,
          requireWatermarkOverlay: true,
        };
  }, [decrypted?.permission, outerPermission]);

  const preparedAttachments = useMemo<readonly PreparedAttachmentPreview[]>(() => {
    if (!decrypted?.attachments || decrypted.attachments.length === 0) {
      return [];
    }
    const results: PreparedAttachmentPreview[] = [];
    for (const att of decrypted.attachments) {
      const decoded = base64Codec.decodeBase64(att.contentBase64);
      if (!decoded.ok) {
        continue;
      }
      const bytes = decoded.value;
      if (att.mimeType === 'text/plain') {
        results.push({
          attachment: att,
          bytes,
          objectUrl: null,
          textContent: new TextDecoder().decode(bytes),
        });
      } else {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const url = URL.createObjectURL(new Blob([copy], { type: att.mimeType }));
        results.push({
          attachment: att,
          bytes,
          objectUrl: url,
          textContent: null,
        });
      }
    }
    return results;
  }, [decrypted?.attachments]);

  useEffect(() => {
    return () => {
      for (const item of preparedAttachments) {
        if (item.objectUrl) {
          URL.revokeObjectURL(item.objectUrl);
        }
      }
    };
  }, [preparedAttachments]);

  useEffect(() => {
    if (!decrypted || effectiveCapabilities.canDownloadAttachments) {
      return;
    }
    const blockContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    document.addEventListener('contextmenu', blockContextMenu);
    return () => {
      document.removeEventListener('contextmenu', blockContextMenu);
    };
  }, [decrypted, effectiveCapabilities.canDownloadAttachments]);

  const decryptEnvelope = useCallback(
    async (
      envelope: CascadeEnvelope,
      keyText: string,
      passcode: string,
      explicitShareId?: string | null,
    ) => {
      setErrorMsg(null);
      setLoading(true);
      try {
        const keyRes = vaultKeyLifecycleService.decodeRecoveryKeyWithLegacyFallback(keyText);
        if (!keyRes.ok) {
          setErrorMsg(keyRes.error.message);
          return;
        }

        const parts = envelope.aadCanonical.split('|');
        const hasSuitePrefix = parts.length >= 7;
        const resolvedShareId = explicitShareId || (hasSuitePrefix ? parts[5] : parts[4]) || '';
        const aad = vaultKeyLifecycleService.buildAad(
          (hasSuitePrefix ? parts[1] : parts[0]) || '',
          ((hasSuitePrefix ? parts[2] : parts[1]) as 'case' | 'global') || 'case',
          (hasSuitePrefix ? parts[3] : parts[2]) || '',
          (hasSuitePrefix ? parts[4] : parts[3]) || 'scoped-share',
          resolvedShareId,
          Number((hasSuitePrefix ? parts[6] : parts[5]) || '1') || 1,
        );

        let effectiveKey = keyRes.value;
        const trimmedPasscode = passcode.trim();
        if (trimmedPasscode.length > 0) {
          const saltRes = scopedSharePolicyEngine.buildPasscodeBindingSalt(resolvedShareId);
          if (!saltRes.ok) {
            cascadeAeadCipher.zeroize(keyRes.value);
            setErrorMsg(saltRes.error.message);
            return;
          }
          const boundRes = scopedSharePolicyEngine.derivePasscodeBoundKey(
            keyRes.value,
            trimmedPasscode,
            saltRes.value,
          );
          if (!boundRes.ok) {
            cascadeAeadCipher.zeroize(keyRes.value);
            setErrorMsg(boundRes.error.message);
            return;
          }
          effectiveKey = boundRes.value;
        }

        const dec = await defaultCryptoWorkerClient.decryptJsonAsync<DecryptedSharePackage>(
          envelope,
          effectiveKey,
          aad,
        );
        cascadeAeadCipher.zeroize(keyRes.value);
        if (effectiveKey !== keyRes.value) {
          cascadeAeadCipher.zeroize(effectiveKey);
        }

        if (!dec.ok) {
          setErrorMsg(
            trimmedPasscode.length > 0
              ? '共有鍵または別経路パスコードが一致しないか、共有パッケージが改ざんされています。'
              : '共有鍵が一致しないか、別経路パスコードの入力が必要です。',
          );
          return;
        }
        setDecrypted(dec.value);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!shareId || !initialHashKey) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const fetchedRes = await guestShareFirebaseGateway.fetchAndIncrementScopedShare(shareId);
        if (!active) return;
        if (!fetchedRes.ok) {
          setErrorMsg('共有パッケージが見つからないか、有効期限切れまたは失効済みです。');
          return;
        }
        const fetched = fetchedRes.value;
        setOuterPermission(fetched.permission);
        setFetchedEnvelope(fetched.envelope);
        setPasscodeRequired(fetched.passcodeRequired);
        if (fetched.passcodeRequired) {
          return;
        }
        await decryptEnvelope(fetched.envelope, initialHashKey, '', shareId);
      } catch {
        if (active)
          setErrorMsg(
            '共有パッケージの取得に失敗しました（失効・閲覧回数上限の可能性があります）。',
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [shareId, initialHashKey, decryptEnvelope]);

  const handleOfflineHtmlFile = async (file: File) => {
    setErrorMsg(null);
    const rawText = await file.text();
    let jsonCandidate: string | null = null;
    if (file.name.toLowerCase().endsWith('.json') || rawText.trim().startsWith('{')) {
      jsonCandidate = rawText;
    } else {
      const match = /<script[^>]*id="shokoban-encrypted-envelope"[^>]*>([\s\S]*?)<\/script>/i.exec(
        rawText,
      );
      if (match) {
        jsonCandidate = match[1]
          .replace(/\\u003c/g, '<')
          .replace(/\\u003e/g, '>')
          .replace(/\\u0026/g, '&');
      }
    }
    if (!jsonCandidate) {
      setErrorMsg(
        '証拠番のオフライン暗号化共有HTML（.html）またはJSON（.json）として認識できませんでした。',
      );
      return;
    }
    try {
      const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
      const wrapped =
        parsed && typeof parsed.envelope === 'object' && parsed.envelope !== null
          ? (parsed.envelope as Record<string, unknown>)
          : parsed;
      const env = toCascadeEnvelope(wrapped);
      if (!env) {
        setErrorMsg('暗号化エンベロープの必須フィールドが不足しています。');
        return;
      }
      if (parsed.permission === 'download-allowed' || parsed.permission === 'view-only') {
        setOuterPermission(parsed.permission);
      }
      setPasscodeRequired(Boolean(parsed.passcodeRequired));
      setOfflineEnvelope(env);
    } catch {
      setErrorMsg('埋め込み暗号化データの解析に失敗しました。');
    }
  };

  const handleManualDecrypt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcodeRequired && passcodeInput.trim().length === 0) {
      setErrorMsg('この共有パッケージは別経路パスコードの入力が必須です。');
      return;
    }
    if (offlineEnvelope) {
      await decryptEnvelope(offlineEnvelope, shareKeyInput, passcodeInput, null);
      return;
    }
    if (fetchedEnvelope) {
      await decryptEnvelope(fetchedEnvelope, shareKeyInput, passcodeInput, shareId);
      return;
    }
    if (shareId) {
      setLoading(true);
      try {
        const fetchedRes = await guestShareFirebaseGateway.fetchAndIncrementScopedShare(shareId);
        if (!fetchedRes.ok) {
          setErrorMsg('共有パッケージが見つからないか失効済みです。');
          return;
        }
        const fetched = fetchedRes.value;
        setOuterPermission(fetched.permission);
        setFetchedEnvelope(fetched.envelope);
        setPasscodeRequired(fetched.passcodeRequired);
        if (fetched.passcodeRequired && passcodeInput.trim().length === 0) {
          setErrorMsg('この共有パッケージは別経路パスコードの入力が必須です。');
          return;
        }
        await decryptEnvelope(fetched.envelope, shareKeyInput, passcodeInput, shareId);
      } finally {
        setLoading(false);
      }
    }
  };

  const isViewOnly = !effectiveCapabilities.canDownloadAttachments;

  return (
    <div
      className={`${
        embeddedInUnifiedShell ? 'min-h-full' : 'min-h-screen'
      } bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col`}
    >
      {!embeddedInUnifiedShell && (
        <StandaloneTopBar
          brandTitleFull="証拠番（ShokoBan）"
          brandTitleCompact="証拠番"
          brandIconSrc={appCrestImg}
          brandIconAlt="証拠番"
          onBrandClick={onExit}
          sectionLabel="限定E2EE共有ビューア"
          darkMode={darkMode}
          fontSize={fontSize}
          onToggleDarkMode={onToggleDarkMode}
          onChangeFontSize={onChangeFontSize}
          secondaryAction={{
            label: '金庫画面へ戻る',
            compactLabel: '戻る',
            ariaLabel: '金庫画面へ戻る',
            onClick: onExit,
            icon: null,
          }}
          primaryAction={null}
          testIdPrefix="share-guest-topbar"
        />
      )}

      <main className="flex-1 p-4 sm:p-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <section className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-5 h-5 shrink-0 text-brand dark:text-sky-400" />
              <div className="min-w-0">
                <h1 className="text-lg font-bold">証拠番 スコープ限定E2EE共有ビューア</h1>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  URLフラグメント鍵はサーバーへ送信されず、ブラウザ内のみで復号します
                </p>
              </div>
            </div>
            {embeddedInUnifiedShell && (
              <button
                type="button"
                onClick={onExit}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                金庫画面へ戻る
              </button>
            )}
          </section>

          {!decrypted ? (
            <form
              onSubmit={handleManualDecrypt}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
            >
              {errorMsg && (
                <div className="p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
                  {errorMsg}
                </div>
              )}

              {passcodeRequired && (
                <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
                  この共有パッケージは二要素暗号化（共有鍵＋別経路パスコード）で保護されています。発信者から別経路で受け取ったパスコードを入力して復号してください。
                </div>
              )}

              {!shareId && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="offline-html-input"
                    className="block text-sm font-medium flex items-center gap-2"
                  >
                    <FileKey2 className="w-4 h-4" />
                    オフライン暗号化共有ファイル（.html / ZIP内の .json）
                  </label>
                  <input
                    id="offline-html-input"
                    type="file"
                    accept=".html,.htm,.json"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleOfflineHtmlFile(f);
                    }}
                    className="block w-full text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="share-key-input"
                  className="block text-sm font-medium flex items-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  共有復号鍵（24語フレーズ または SKB-...）
                </label>
                <input
                  id="share-key-input"
                  type="text"
                  required
                  value={shareKeyInput}
                  onChange={(e) => setShareKeyInput(e.target.value)}
                  placeholder="別経路で受け取った共有鍵を入力"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="share-passcode-input"
                  className="block text-sm font-medium flex items-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  別経路パスコード（{passcodeRequired ? '必須' : '設定時のみ入力'}）
                </label>
                <input
                  id="share-passcode-input"
                  type="password"
                  required={passcodeRequired}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={
                    passcodeRequired
                      ? '別経路で受け取ったパスコードを入力'
                      : 'パスコードが設定されている場合のみ入力'
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={loading || (!shareId && !offlineEnvelope)}
                className="min-h-[44px] px-5 rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
              >
                {loading ? 'ブラウザ内で復号中...' : '共有パッケージを復号して閲覧'}
              </button>
            </form>
          ) : (
            <div className={`space-y-6 ${isViewOnly ? 'select-none' : ''}`}>
              {(decrypted.watermarkText || effectiveCapabilities.requireWatermarkOverlay) && (
                <div className="px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 text-xs font-mono text-amber-950 dark:text-amber-100 select-none flex flex-wrap items-center justify-between gap-2">
                  <span>
                    閲覧透かし: {decrypted.watermarkText || '閲覧限定共有（複製・再配布禁止）'}
                  </span>
                  <span className="font-semibold">
                    権限: {isViewOnly ? '閲覧のみ（DL禁止）' : '閲覧およびダウンロード許可'}
                  </span>
                </div>
              )}

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
                <div className="text-xs text-slate-500 font-mono">
                  出力立場: {decrypted.position} · 権限:{' '}
                  {isViewOnly ? 'view-only（閲覧限定）' : 'download-allowed（DL許可）'} · 生成日時:{' '}
                  {decrypted.exportedAtIso.slice(0, 19).replace('T', ' ')} UTC
                </div>
                <h2 className="text-xl font-bold">{decrypted.title}</h2>
                {decrypted.summary && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                    {decrypted.summary}
                  </p>
                )}
              </section>

              {/* Wave 6 (REQ-077): Safe E2EE Evidence Attachment Previews & Permission Enforcement */}
              {preparedAttachments.length > 0 && (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-brand dark:text-sky-400" />
                      <span>添付証跡プレビュー（{preparedAttachments.length}件）</span>
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      {isViewOnly
                        ? '閲覧限定モード：右クリック・選択・ダウンロードボタンを無効化しています'
                        : 'ダウンロード許可モード：各証跡を検証済みSHA-256付きで保存できます'}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {preparedAttachments.map((item) => {
                      const { attachment, bytes, objectUrl, textContent } = item;
                      return (
                        <div
                          key={attachment.evidenceId}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <HumanFirstEntityTitle
                                  title={attachment.title}
                                  kindLabel="添付証跡"
                                  entityId={attachment.evidenceId}
                                  displayMode="inline"
                                  showSubtleId={true}
                                />
                                {attachment.redactedForShare && (
                                  <span className="text-[11px] font-mono text-amber-800 dark:text-amber-300">
                                    [黒塗り焼込済]
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {attachment.fileName} · {attachment.mimeType} ·{' '}
                                {(attachment.byteSize / 1024).toFixed(1)} KB · SHA-256:{' '}
                                {attachment.sha256.slice(0, 16)}…
                              </div>
                            </div>

                            {effectiveCapabilities.canDownloadAttachments && (
                              <button
                                type="button"
                                onClick={() =>
                                  triggerBrowserDownload(
                                    bytes,
                                    sanitizeDownloadFileName(attachment.fileName),
                                    attachment.mimeType,
                                  )
                                }
                                className="min-h-[44px] px-3.5 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                              >
                                <Download className="w-3.5 h-3.5" /> 証跡をダウンロード
                              </button>
                            )}
                          </div>

                          {attachment.mimeType.startsWith('image/') && objectUrl && (
                            <div className="relative rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
                              <img
                                src={objectUrl}
                                alt={attachment.title}
                                draggable={false}
                                className="max-h-96 mx-auto object-contain"
                              />
                            </div>
                          )}

                          {attachment.mimeType === 'application/pdf' && objectUrl && (
                            <iframe
                              title={`添付PDF ${attachment.evidenceId}`}
                              src={isViewOnly ? `${objectUrl}#toolbar=0&navpanes=0` : objectUrl}
                              className="w-full h-96 rounded border border-slate-200 dark:border-slate-800"
                            />
                          )}

                          {attachment.mimeType === 'text/plain' && textContent !== null && (
                            <pre className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-xs whitespace-pre-wrap max-h-72 overflow-y-auto">
                              {textContent}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h3 className="text-sm font-bold">証跡一覧（{decrypted.evidences.length}件）</h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {decrypted.evidences.map((ev) => (
                    <div
                      key={ev.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <HumanFirstEntityTitle
                        title={ev.title}
                        kindLabel="原本証跡"
                        entityId={ev.id}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      <span className="font-mono text-slate-500">
                        SHA-256: {ev.sha256.slice(0, 20)}...
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
                <h3 className="text-sm font-bold">時系列（{decrypted.timelineEvents.length}件）</h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {decrypted.timelineEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 space-y-1">
                      <div className="font-mono text-[11px] text-slate-500">
                        {ev.occurredAt || '日時不明'}
                      </div>
                      <HumanFirstEntityTitle
                        title={ev.title}
                        kindLabel="出来事"
                        entityId={ev.id}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                        {ev.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {decrypted.lawRefs.length > 0 && (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2 text-xs">
                  <h3 className="text-sm font-bold">参照法令</h3>
                  {decrypted.lawRefs.map((l) => (
                    <div
                      key={l.id}
                      className="py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0 flex flex-wrap items-center gap-2"
                    >
                      <HumanFirstEntityTitle
                        title={`${l.lawTitle} ${l.articleNum}`}
                        kindLabel="法令"
                        entityId={l.id}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      <span className="text-slate-500">（{l.attribution}）</span>
                    </div>
                  ))}
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
