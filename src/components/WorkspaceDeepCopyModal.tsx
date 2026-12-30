/**
 * WorkspaceDeepCopyModal: ワークスペースの完全コピー（ディープコピー）確認モーダル。
 * - D-04 crossCaseMigrationPlanner.planWorkspaceDeepCopy により、ファイル件数・推定増加容量・注意書きを事前算出
 * - すべての原本ファイルと文書バイナリを新しい独立事案鍵で複製するため容量が膨れ上がる注意書きを最上段に明示
 * - ゴミ箱（既定OFF）・AI相談履歴（既定ON）の含有オプション、外部共有リンク常時リセット表示
 * - ゼロピル規律・インラインモーダル完結・内部管理ID非露出
 */
import { AlertTriangle, Copy, FolderPlus, KeyRound, ShieldCheck, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { Result } from '../domain/contracts';
import { crossCaseMigrationPlanner } from '../domain/migration/crossCaseMigrationPlanner';
import type { WorkspaceDeepCopyBlobInput } from '../domain/migration/crossCaseMigrationPlanner.contract';
import type {
  CaseRecord,
  WorkspaceDeepCopyOptions,
  WorkspaceDeepCopyOutcome,
} from '../store/contracts';
import { BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';

export interface WorkspaceDeepCopyModalProps {
  readonly open: boolean;
  readonly sourceCase: CaseRecord | null;
  readonly existingCaseIds: readonly string[];
  readonly maskText: (raw: string) => string;
  readonly onClose: () => void;
  readonly onConfirmDeepCopy: (
    options: WorkspaceDeepCopyOptions,
  ) => Promise<Result<WorkspaceDeepCopyOutcome>>;
}

function formatBytesJa(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

export const WorkspaceDeepCopyModal: React.FC<WorkspaceDeepCopyModalProps> = ({
  open,
  sourceCase,
  existingCaseIds,
  maskText,
  onClose,
  onConfirmDeepCopy,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [includeTrash, setIncludeTrash] = useState(false);
  const [includeAiChatHistory, setIncludeAiChatHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open && sourceCase) {
      setNewTitle(`${sourceCase.title}（コピー）`);
      setIncludeTrash(false);
      setIncludeAiChatHistory(true);
      setErrorMsg(null);
      setBusy(false);
    }
  }, [open, sourceCase]);

  const blobInputs: readonly WorkspaceDeepCopyBlobInput[] = useMemo(() => {
    if (!sourceCase) return [];
    const items: WorkspaceDeepCopyBlobInput[] = [];
    for (const ev of sourceCase.evidences) {
      const blobKey = ev.storageBlobKey ?? `blob:${sourceCase.id}:evidence:${ev.id}`;
      items.push({
        blobKey,
        assetKind: 'evidence',
        assetId: ev.id,
        expectedDigest: ev.hashes,
        byteLength: Math.max(0, ev.sizeBytes ?? 0),
        isTrashed: Boolean(ev.softDeleted),
      });
    }
    for (const doc of sourceCase.documents) {
      if (doc.officeBlobKey && doc.officeFileHash) {
        items.push({
          blobKey: doc.officeBlobKey,
          assetKind: 'document',
          assetId: doc.id,
          expectedDigest: doc.officeFileHash,
          byteLength: Math.max(0, doc.officeFileSizeBytes ?? 0),
          isTrashed: Boolean(doc.softDeleted),
        });
      }
    }
    return items;
  }, [sourceCase]);

  const previewPlan = useMemo(() => {
    if (!sourceCase) return null;
    const candidateTitle = newTitle.trim() || `${sourceCase.title}（コピー）`;
    const res = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
      sourceCaseId: sourceCase.id,
      sourceCaseTitle: maskText(sourceCase.title),
      newCaseId: `${sourceCase.id}-copy-preview`,
      newTitle: candidateTitle,
      existingCaseIds,
      includeTrash,
      includeAiChatHistory,
      blobs: blobInputs,
    });
    return res.ok ? res.value : null;
  }, [
    sourceCase,
    newTitle,
    existingCaseIds,
    includeTrash,
    includeAiChatHistory,
    blobInputs,
    maskText,
  ]);

  if (!open || !sourceCase) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setErrorMsg('複製後のワークスペース名を入力してください。');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await onConfirmDeepCopy({
        sourceCaseId: sourceCase.id,
        newTitle: trimmed,
        includeTrash,
        includeAiChatHistory,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ワークスペースの完全コピー"
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto overscroll-contain text-xs">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Copy className="w-4 h-4 text-brand dark:text-sky-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              ワークスペースの完全コピー（独立複製）
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Mandatory Prominent Storage Growth Warning */}
          <div className="p-3.5 rounded-lg border-2 border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 space-y-2">
            <div className="flex items-start gap-2 text-amber-950 dark:text-amber-100">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
              <div className="space-y-1">
                <div className="font-bold text-xs">
                  ご注意：すべてのファイルが完全に複製されるため保存容量が大きく増加します
                </div>
                <p className="text-[11px] leading-relaxed">
                  {previewPlan?.storageGrowthWarning ??
                    '元ワークスペースの暗号データおよびアップロード済みの全ファイルを新しい事案鍵で完全に独立コピーします。端末およびクラウドの保存容量が約2倍に増加します。'}
                </p>
              </div>
            </div>
            {previewPlan && (
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-amber-200 dark:border-amber-800/80 text-[11px] font-mono tabular-nums text-amber-950 dark:text-amber-200">
                <div>
                  <div className="text-[10px] font-sans text-amber-800 dark:text-amber-300">
                    原本ファイル数
                  </div>
                  <div className="font-bold">{previewPlan.evidenceFileCount} 件</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-amber-800 dark:text-amber-300">
                    添付文書数
                  </div>
                  <div className="font-bold">{previewPlan.documentBlobCount} 件</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-amber-800 dark:text-amber-300">
                    推定増加容量
                  </div>
                  <div className="font-bold">+{formatBytesJa(previewPlan.estimatedAddedBytes)}</div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              コピー元ワークスペース：
              <strong className="text-slate-800 dark:text-slate-200">
                {maskText(sourceCase.title)}
              </strong>{' '}
              <span className="font-mono text-[10px]">({sourceCase.id})</span>
            </div>
          </div>

          {/* New Workspace Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="deep-copy-new-title"
              className="block font-semibold text-slate-800 dark:text-slate-200"
            >
              複製後のワークスペース名
            </label>
            <input
              id="deep-copy-new-title"
              type="text"
              required
              disabled={busy}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="例：敷金返還請求（控訴審引き継ぎ）"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Copy Options */}
          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
            <div className="font-semibold text-slate-800 dark:text-slate-200">複製オプション</div>
            <label className="flex items-start gap-2.5 cursor-pointer min-h-[44px] py-1">
              <input
                type="checkbox"
                disabled={busy}
                checked={includeAiChatHistory}
                onChange={(e) => setIncludeAiChatHistory(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  AI相談履歴（全セッションログ）を引き継ぐ
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  既定ON。引き継ぎ不要な場合はチェックを外して新規相談から開始できます。
                </div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 cursor-pointer min-h-[44px] py-1">
              <input
                type="checkbox"
                disabled={busy}
                checked={includeTrash}
                onChange={(e) => setIncludeTrash(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  ゴミ箱内の削除済みアイテム・ファイルも含める
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  既定OFF。ゴミ箱内ファイルを除外すると容量増加を抑えられます。
                </div>
              </div>
            </label>
          </div>

          {/* Cryptographic Isolation & Share Reset Guarantees */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <KeyRound className="w-3.5 h-3.5 text-brand dark:text-sky-400 shrink-0" />
              <span>暗号鍵の完全分離と安全仕様</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                新しい事案専用暗号鍵を新規発行し、全原本ファイルについて SHA-256 / SHA-512
                二重ハッシュを検証したうえで独立再暗号化します（元事案を削除しても複製先は安全に独立存続します）。
              </li>
              <li>
                <span className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  外部共有リンク（限定共有パック）は安全のため常にリセット（空）されます。
                </span>
              </li>
              <li>
                処理途中でエラーが発生した場合は複製途中データを破棄し、元事案は無傷のまま保持されます。
              </li>
            </ul>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200">
              {maskText(errorMsg)}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className={BUTTON_ROLE_CLASS.quietUtility}
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={busy || !newTitle.trim()}
              className={BUTTON_ROLE_CLASS.primaryCreate}
            >
              <FolderPlus className="w-4 h-4 shrink-0" />
              <span>{busy ? '完全コピーを実行中...' : '容量増加を確認して完全コピーを作成'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
