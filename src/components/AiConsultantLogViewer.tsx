/**
 * Full E2EE AI Consultation Log Viewer.
 * Lists all sessions (active + archived), provides cross-session keyword search,
 * role/proposal inline filtering, tool trace / proposal / e-Gov law inspection,
 * live-pseudonym-aware Markdown export, resume-in-panel, and confirmed session delete.
 */
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  History,
  MessageSquarePlus,
  Play,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { AiConsultantSessionRecord } from '../store/contracts';
import { ensureAiConsultantSessions } from '../store/slices/useAiLegalSlice';
import { useVault } from '../store/vaultStore';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import { SafeMarkdownContent } from './ui/SafeMarkdownContent';
import { safeCopyToClipboard } from './ui/safeClipboard';

export interface AiConsultantLogViewerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onResumeSession?: (sessionId: string) => void;
}

type LogRoleFilter = 'all' | 'user' | 'assistant' | 'with-proposals';

export function AiConsultantLogViewer({
  open,
  onClose,
  onResumeSession,
}: AiConsultantLogViewerProps) {
  const {
    activeCase,
    livePseudonymMode,
    maskText,
    startNewAiConsultantSession,
    switchAiConsultantSession,
    deleteAiConsultantSessionById,
    formatAiSessionLogsMarkdown,
  } = useVault();
  const displayMode = livePseudonymMode ? 'pseudonym' : 'real-name';

  const ensured = useMemo(() => {
    if (!activeCase) return null;
    return ensureAiConsultantSessions(activeCase, activeCase.updatedAtIso);
  }, [activeCase]);

  const sessions: readonly AiConsultantSessionRecord[] = useMemo(() => {
    if (!ensured) return [];
    return [...ensured.sessions].sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  }, [ensured]);

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<LogRoleFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    readonly tone: 'info' | 'error';
    readonly message: string;
  } | null>(null);
  const [sourceModeByMsgId, setSourceModeByMsgId] = useState<Readonly<Record<string, boolean>>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const handleCopyMessage = async (msgId: string, rawContent: string) => {
    const res = await safeCopyToClipboard(maskText(rawContent));
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.errorMessage });
      return;
    }
    setCopiedMsgId(msgId);
    window.setTimeout(() => {
      setCopiedMsgId((current) => (current === msgId ? null : current));
    }, 1800);
  };

  if (!open || !activeCase || !ensured) {
    return null;
  }

  const effectiveSelectedId = sessions.some((s) => s.sessionId === selectedSessionId)
    ? selectedSessionId
    : ensured.activeSessionId;
  const selectedSession = sessions.find((s) => s.sessionId === effectiveSelectedId) ?? sessions[0];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const searchHits = normalizedQuery
    ? sessions.flatMap((session) => {
        const hits: Array<{
          readonly sessionId: string;
          readonly sessionTitle: string;
          readonly messageId: string;
          readonly role: 'user' | 'assistant';
          readonly snippet: string;
          readonly createdAtIso: string;
        }> = [];
        if (
          session.handoffSummary &&
          session.handoffSummary.toLowerCase().includes(normalizedQuery)
        ) {
          hits.push({
            sessionId: session.sessionId,
            sessionTitle: session.title,
            messageId: `${session.sessionId}-handoff`,
            role: 'assistant',
            snippet: session.handoffSummary.slice(0, 140),
            createdAtIso: session.createdAtIso,
          });
        }
        for (const msg of session.messages) {
          const hay = [
            msg.content,
            ...(msg.toolTrace?.map((t) => t.toolName) ?? []),
            ...(msg.proposals?.map((p) => p.proposal.summary) ?? []),
            ...(msg.egovVerifiedLawIds ?? []),
          ]
            .join('\n')
            .toLowerCase();
          if (hay.includes(normalizedQuery)) {
            hits.push({
              sessionId: session.sessionId,
              sessionTitle: session.title,
              messageId: msg.id,
              role: msg.role,
              snippet: msg.content.slice(0, 140),
              createdAtIso: msg.createdAtIso,
            });
          }
        }
        return hits;
      })
    : [];

  const filteredMessages = (selectedSession?.messages ?? []).filter((msg) => {
    if (roleFilter === 'user') return msg.role === 'user';
    if (roleFilter === 'assistant') return msg.role === 'assistant';
    if (roleFilter === 'with-proposals') return (msg.proposals?.length ?? 0) > 0;
    return true;
  });

  const handleExportMarkdown = (sessionId: string) => {
    const res = formatAiSessionLogsMarkdown(sessionId, displayMode);
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.error.message });
      return;
    }
    const blob = new Blob([res.value], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const modeTag = displayMode === 'pseudonym' ? 'pseudonym' : 'real';
    anchor.download = `shokoban-ai-log-${sessionId}-${modeTag}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    setFeedback({
      tone: 'info',
      message:
        displayMode === 'pseudonym'
          ? '仮名マスク済みの相談ログを Markdown 出力しました。'
          : '相談ログを Markdown 出力しました。',
    });
  };

  const handleStartNew = async () => {
    const id = await startNewAiConsultantSession();
    setSelectedSessionId(id);
    setFeedback({
      tone: 'info',
      message: '現在の相談をアーカイブし、新しいセッションを作成しました。',
    });
  };

  const handleResume = async (sessionId: string) => {
    await switchAiConsultantSession(sessionId);
    onResumeSession?.(sessionId);
    onClose();
  };

  const handleConfirmDelete = async (sessionId: string) => {
    await deleteAiConsultantSessionById(sessionId);
    setConfirmDeleteId(null);
    setSelectedSessionId('');
    setFeedback({
      tone: 'info',
      message: '相談セッションを金庫から削除しました。',
    });
  };

  return (
    <div
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
      className="fixed inset-0 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI相談ログビューア"
    >
      <div className="flex h-[88dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-brand dark:text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                AI相談ログビューア（全セッション保管・検索）
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                全 {sessions.length} セッション · 金庫内に E2EE 暗号化保管中 · 表示モード:
                {displayMode === 'pseudonym' ? ' 仮名保護' : ' 実名表示'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartNew}
              className={BUTTON_ROLE_CLASS.primaryCreate}
            >
              <MessageSquarePlus className="h-4 w-4" />
              新しい相談を開始
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className={BUTTON_ROLE_CLASS.quietUtility}
            >
              <X className="h-4 w-4" />
              閉じる
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-2 text-xs border-b flex items-center justify-between gap-2 ${
              feedback.tone === 'error'
                ? 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800'
                : 'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800'
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] underline shrink-0"
            >
              閉じる
            </button>
          </div>
        )}

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[290px_1fr]">
          {/* Session List */}
          <aside className="flex min-h-0 flex-col border-b border-slate-200 bg-slate-50/70 md:border-b-0 md:border-r dark:border-slate-800 dark:bg-slate-950/60">
            <div className="border-b border-slate-200 p-3 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="全セッションを横断検索..."
                  aria-label="全セッションを横断検索"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 space-y-1.5">
              {sessions.map((session) => {
                const isSelected = session.sessionId === selectedSession?.sessionId;
                const isActive = session.sessionId === ensured.activeSessionId;
                return (
                  <button
                    key={session.sessionId}
                    type="button"
                    onClick={() => {
                      setSelectedSessionId(session.sessionId);
                      setConfirmDeleteId(null);
                    }}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-brand bg-white shadow-xs dark:border-sky-400 dark:bg-slate-900'
                        : 'border-transparent hover:border-slate-300 hover:bg-white/70 dark:hover:border-slate-700 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {maskText(session.title)}
                      </span>
                      <span className="shrink-0 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        {isActive ? '進行中' : '保管'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{session.messages.length} 件</span>
                      {session.handoffSummary ? (
                        <span className="text-indigo-700 dark:text-indigo-300">引き継ぎ有</span>
                      ) : null}
                      <span>{session.updatedAtIso.slice(0, 10)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Main Log Detail / Search Results */}
          <section className="flex min-h-0 flex-col">
            {normalizedQuery ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    「{maskText(searchQuery.trim())}」の検索結果（{searchHits.length} 件）
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className={BUTTON_ROLE_CLASS.quietUtility}
                  >
                    検索をクリア
                  </button>
                </div>
                {searchHits.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    一致する発言・引き継ぎ要約・提案履歴は見つかりませんでした。
                  </p>
                ) : (
                  searchHits.map((hit) => (
                    <button
                      key={`${hit.sessionId}-${hit.messageId}`}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(hit.sessionId);
                        setSearchQuery('');
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-brand dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-sky-400"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {maskText(hit.sessionTitle)}（{hit.role === 'user' ? '利用者' : 'AI'}）
                        </span>
                        <span>{hit.createdAtIso.slice(0, 16).replace('T', ' ')}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-800 dark:text-slate-200">
                        {maskText(hit.snippet)}
                      </p>
                    </button>
                  ))
                )}
              </div>
            ) : selectedSession ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {maskText(selectedSession.title)}
                    </h3>
                    <div className={BUTTON_GROUP_TRACK.filterStrip}>
                      {(
                        [
                          { id: 'all', label: 'すべて' },
                          { id: 'user', label: '利用者' },
                          { id: 'assistant', label: 'AI回答' },
                          { id: 'with-proposals', label: '提案あり' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRoleFilter(f.id)}
                          className={BUTTON_ROLE_CLASS.filterToggleItem(roleFilter === f.id)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleResume(selectedSession.sessionId)}
                      className={BUTTON_ROLE_CLASS.workbenchLaunch}
                    >
                      <Play className="h-3.5 w-3.5" />
                      パネルで再開
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportMarkdown(selectedSession.sessionId)}
                      className={BUTTON_ROLE_CLASS.exportUtility}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Markdown出力
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedSession.sessionId)}
                      className={BUTTON_ROLE_CLASS.dangerAction}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      削除
                    </button>
                  </div>
                </div>

                {confirmDeleteId === selectedSession.sessionId ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-100">
                    <span>
                      「{maskText(selectedSession.title)}
                      」を完全に削除しますか？（この操作は取り消せません）
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className={BUTTON_ROLE_CLASS.quietUtility}
                      >
                        キャンセル
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(selectedSession.sessionId)}
                        className={BUTTON_ROLE_CLASS.dangerAction}
                      >
                        削除を実行
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
                  {selectedSession.handoffSummary ? (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/35">
                      <p className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                        前セッションからの引き継ぎ要約（Compaction）
                      </p>
                      <pre className="mt-1.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-indigo-950 dark:text-indigo-100">
                        {maskText(selectedSession.handoffSummary)}
                      </pre>
                    </div>
                  ) : null}

                  {filteredMessages.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      該当する発言記録はありません。
                    </p>
                  ) : (
                    filteredMessages.map((msg) => (
                      <article
                        key={msg.id}
                        className={`rounded-lg border p-3 ${
                          msg.role === 'user'
                            ? 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {msg.role === 'user' ? '利用者' : 'AI相談補助'}
                            {msg.deliveryStatus === 'failed' ? '（送信失敗）' : ''}
                            {msg.deliveryStatus === 'sending' ? '（送信中）' : ''}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {msg.role === 'assistant' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSourceModeByMsgId((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="min-h-[28px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {sourceModeByMsgId[msg.id] ? (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    プレビュー
                                  </>
                                ) : (
                                  <>
                                    <Code2 className="h-3 w-3" />
                                    ソース
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              className="min-h-[28px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                  コピー済
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  コピー
                                </>
                              )}
                            </button>
                            <span>{msg.createdAtIso.slice(0, 19).replace('T', ' ')}</span>
                          </div>
                        </div>
                        {msg.role === 'assistant' ? (
                          sourceModeByMsgId[msg.id] ? (
                            <pre className="mt-2 whitespace-pre-wrap break-words rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
                              {maskText(msg.content)}
                            </pre>
                          ) : (
                            <div className="mt-2 text-xs">
                              <SafeMarkdownContent markdown={maskText(msg.content)} />
                            </div>
                          )
                        ) : (
                          <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-900 dark:text-slate-100">
                            {maskText(msg.content)}
                          </p>
                        )}
                        {msg.deliveryError ? (
                          <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                            エラー: {maskText(msg.deliveryError)}
                          </p>
                        ) : null}
                        {msg.toolTrace && msg.toolTrace.length > 0 ? (
                          <div className="mt-2 rounded border border-slate-200 bg-slate-50/80 p-2 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-300">
                            <span className="font-semibold">ツール履歴:</span>{' '}
                            {msg.toolTrace.map((t) => `${t.toolName}(${t.status})`).join(' / ')}
                          </div>
                        ) : null}
                        {msg.proposals && msg.proposals.length > 0 ? (
                          <div className="mt-2 rounded border border-sky-200 bg-sky-50/70 p-2 text-[11px] text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                            <span className="font-semibold">提案記録:</span>
                            <ul className="mt-1 list-inside list-disc space-y-0.5">
                              {msg.proposals.map((rec) => (
                                <li key={rec.proposal.proposalId}>
                                  {maskText(rec.proposal.summary)}（{rec.status}）
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0 ? (
                          <p className="mt-1.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                            e-Gov 確認済み法令ID: {msg.egovVerifiedLawIds.join(', ')}
                          </p>
                        ) : null}
                      </article>
                    ))
                  )}
                </div>
              </>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
