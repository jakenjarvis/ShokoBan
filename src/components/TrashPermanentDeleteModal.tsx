/**
 * ゴミ箱からの完全消去・現物目視確認 ＋ マスターパスフレーズ再認証モーダル (REQ-110)
 * - テキスト確認のみで削除させず、対象の実体（原本画像/PDF復号プレビュー・メタデータ・ハッシュ、または本文・金額・日付・関連線数）を目視確認させる
 * - ライブ仮名モード時は未黒塗り原本サムネイル保護（漏洩ガード #3）としてぼかし保護を既定適用し、明示切替でのみ一時表示する
 * - ゼロピル規律・border-l-4禁止・44pxタッチ領域準拠・Object URL 確実解放
 */
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  KeyRound,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { FullTrashEntityKind } from '../store/slices/useWorkspaceSlice';
import { useVault } from '../store/vaultStore';
import { buildTrashVisualInspectionSummary } from './ui/unifiedShellStyles';

export interface TrashPermanentDeleteModalProps {
  readonly open: boolean;
  readonly entityKind: FullTrashEntityKind | null;
  readonly entityId: string | null;
  readonly onClose: () => void;
  readonly onDeleted?: (entityId: string) => void;
}

function formatByteSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const TrashPermanentDeleteModal: React.FC<TrashPermanentDeleteModalProps> = ({
  open,
  entityKind,
  entityId,
  onClose,
  onDeleted,
}) => {
  const {
    activeCase,
    maskText,
    livePseudonymMode,
    getDecryptedEvidenceBytes,
    permanentlyDeleteTrashItemWithPassphrase,
  } = useVault();

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [revealUnderPseudonym, setRevealUnderPseudonym] = useState(false);
  const [visuallyConfirmed, setVisuallyConfirmed] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!open || !activeCase || !entityKind || !entityId) return null;
    return buildTrashVisualInspectionSummary(activeCase, entityKind, entityId, maskText);
  }, [open, activeCase, entityKind, entityId, maskText]);

  useEffect(() => {
    if (!open || !entityId || !entityKind) {
      setVisuallyConfirmed(false);
      setPassphrase('');
      setErrorMsg(null);
      setRevealUnderPseudonym(false);
      setPreviewError(null);
    }
  }, [open, entityId, entityKind]);

  useEffect(() => {
    if (!open || entityKind !== 'evidence' || !entityId) {
      setPreviewUrl(null);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    let allocatedUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);

    void (async () => {
      try {
        const res = await getDecryptedEvidenceBytes(entityId);
        if (cancelled) return;
        if (!res.ok) {
          setPreviewError(res.error.message);
          return;
        }
        const { bytes, mimeType } = res.value;
        const safeCopy = new Uint8Array(bytes.byteLength);
        safeCopy.set(bytes);
        const blob = new Blob([safeCopy], { type: mimeType || 'application/octet-stream' });
        allocatedUrl = URL.createObjectURL(blob);
        setPreviewUrl(allocatedUrl);
      } catch {
        if (!cancelled) {
          setPreviewError('原本バイナリの復号プレビュー生成に失敗しました。');
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (allocatedUrl) {
        URL.revokeObjectURL(allocatedUrl);
      }
    };
  }, [open, entityKind, entityId, getDecryptedEvidenceBytes]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open || !summary || !entityKind || !entityId) {
    return null;
  }

  const shouldBlurMedia = livePseudonymMode && !revealUnderPseudonym;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visuallyConfirmed || !passphrase.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await permanentlyDeleteTrashItemWithPassphrase({
        entityKind,
        entityId,
        passphrase,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setPassphrase('');
      onDeleted?.(entityId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
      className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <button
        type="button"
        aria-label="完全消去確認モーダルを閉じる"
        disabled={submitting}
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs cursor-default"
      />
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label="ゴミ箱からの完全消去（現物目視確認とパスフレーズ認証）"
        className="relative w-full max-w-2xl max-h-[90dvh] flex flex-col bg-white dark:bg-slate-900 border border-red-300 dark:border-red-900 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-red-900 dark:text-red-200 truncate">
                完全消去の最終確認（現物目視確認 ＋ パスフレーズ検証）
              </h2>
              <p className="text-[11px] text-red-800/80 dark:text-red-300/80">
                消去対象の実物を必ず目視確認してください。実行後は暗号化データを含め一切復元できません。
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            aria-label="閉じる"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Inspection Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-xs">
          {/* Actual Target Summary Card */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                {summary.entityKind === 'evidence' ? (
                  <FileCheck2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-brand dark:text-sky-400 shrink-0" />
                )}
                <span className="font-mono font-bold text-brand dark:text-sky-300">
                  {summary.entityId}
                </span>
                <span className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  {summary.kindLabel}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                接続中の関連線: {summary.relatedEdgeCount}件
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                消去しようとしている対象（タイトル）
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white break-words">
                {summary.title}
              </div>
            </div>

            {/* Structured Metadata Grid */}
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
              {summary.fileName && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">ファイル名</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100 break-all">
                    {livePseudonymMode
                      ? `${summary.mimeType ?? 'file'}（仮名モード保護中）`
                      : summary.fileName}
                  </dd>
                </div>
              )}
              {summary.sizeBytes !== undefined && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">ファイル容量 / 形式</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatByteSize(summary.sizeBytes)} · {summary.mimeType ?? '—'}
                  </dd>
                </div>
              )}
              {summary.sha256Prefix && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">SHA-256 先頭</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100">
                    {summary.sha256Prefix}…
                  </dd>
                </div>
              )}
              {summary.amountYen !== undefined && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">金額</dt>
                  <dd className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    ¥{summary.amountYen.toLocaleString('ja-JP')}
                  </dd>
                </div>
              )}
              {summary.dateLabel && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">日付</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {summary.dateLabel}
                  </dd>
                </div>
              )}
              {summary.deletedAtIso && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
                  <dt className="text-slate-500">ゴミ箱へ移動した日時</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {summary.deletedAtIso.slice(0, 19).replace('T', ' ')}
                  </dd>
                </div>
              )}
            </dl>

            {/* Decrypted Visual Preview for Evidence (Image / PDF / Audio / Video) */}
            {summary.entityKind === 'evidence' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    原本ファイルの復号プレビュー（現物確認）
                  </span>
                  {livePseudonymMode && (
                    <button
                      type="button"
                      onClick={() => setRevealUnderPseudonym((prev) => !prev)}
                      className="min-h-[36px] px-2.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-[11px] font-medium text-amber-900 dark:text-amber-200 inline-flex items-center gap-1"
                    >
                      {revealUnderPseudonym ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> ぼかし保護へ戻す
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> 一時的に原本を表示して確認
                        </>
                      )}
                    </button>
                  )}
                </div>

                {previewLoading ? (
                  <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-slate-500">
                    暗号化原本を復号してプレビューを生成中...
                  </div>
                ) : previewError ? (
                  <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">
                    プレビュー表示不可：{previewError}
                    （メタデータおよびハッシュ・OCR抜粋で現物をご確認ください）
                  </div>
                ) : previewUrl && summary.previewKind === 'image' ? (
                  <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 flex items-center justify-center max-h-64 overflow-hidden">
                    <img
                      src={previewUrl}
                      alt={`${summary.entityId} 現物プレビュー`}
                      className={`max-h-60 object-contain transition ${shouldBlurMedia ? 'blur-md opacity-70' : ''}`}
                    />
                    {shouldBlurMedia && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30 text-white text-xs font-semibold px-3 text-center">
                        ライブ仮名モード中（未黒塗り原本保護）— 上のボタンで一時表示できます
                      </div>
                    )}
                  </div>
                ) : previewUrl && summary.previewKind === 'pdf' ? (
                  <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden h-56">
                    <iframe
                      title={`${summary.entityId} PDF現物プレビュー`}
                      src={previewUrl}
                      className={`w-full h-full ${shouldBlurMedia ? 'blur-md pointer-events-none' : ''}`}
                    />
                    {shouldBlurMedia && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/40 text-white text-xs font-semibold px-3 text-center">
                        ライブ仮名モード中（PDF原本保護）— 上のボタンで一時表示できます
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                    形式 <code className="font-mono">{summary.mimeType ?? 'unknown'}</code>{' '}
                    の原本データです。上のファイル名・容量・SHA-256と下の抜粋をご確認ください。
                  </div>
                )}
              </div>
            )}

            {/* Text / OCR Excerpt */}
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {summary.entityKind === 'evidence'
                  ? 'OCRテキスト・メモ抜粋'
                  : '記録内容（現物抜粋）'}
              </div>
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap max-h-36 overflow-y-auto leading-relaxed">
                {summary.bodyExcerpt || '（本文・OCRテキストなし）'}
              </div>
            </div>
          </div>

          {/* Explicit Visual Confirmation Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/20 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={visuallyConfirmed}
              onChange={(e) => setVisuallyConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-red-400"
            />
            <span className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
              上に表示された現物（<span className="font-mono font-bold">{summary.entityId}</span>
              ）を目視確認しました。完全消去を実行すると暗号化データおよび関連リンクを含めて復元できなくなることを理解しました。
            </span>
          </label>

          {/* Master Passphrase Verification */}
          <div className="space-y-1.5">
            <label
              htmlFor="trash-perm-delete-passphrase"
              className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200"
            >
              <KeyRound className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
              <span>本人確認用：マスターパスフレーズを入力</span>
            </label>
            <input
              id="trash-perm-delete-passphrase"
              type="password"
              required
              autoComplete="current-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="金庫のマスターパスフレーズを入力して承認"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0" />
              <span>
                Argon2id
                で本人確認した後にのみ完全消去を実行します（AIからはこの操作を実行できません）。
              </span>
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap justify-end gap-2 shrink-0 pb-safe">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            キャンセル（ゴミ箱に残す）
          </button>
          <button
            type="submit"
            disabled={submitting || !visuallyConfirmed || !passphrase.trim()}
            className="min-h-[44px] px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{submitting ? '検証・完全消去中...' : '現物を確認済み・完全消去を実行'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
