import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  FileUp,
  KeyRound,
  Lock,
  Moon,
  Share2,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import appCrestImg from '../assets/images/shokoban_app_icon_1796983560510.jpg';
import { vaultConfigPolicy } from '../domain/config/vaultConfigPolicy';
import { AUTO_LOCK_MINUTES_BOUNDS } from '../domain/config/vaultConfigPolicy.contract';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { OperationMode } from '../domain/contracts';
import { useVault } from '../store/vaultStore';
import type { HelpSectionId } from './HelpPage';
import { OPERATION_MODE_OPTIONS, parseOneOf } from './ui/enumSelectParsers';
import { VAULT_STORAGE_MODE_CATALOG } from './ui/selectCatalogs';

const ARGON2_PRESETS = vaultConfigPolicy.listArgon2Presets();
const DEFAULT_ARGON2_PRESET_ID = (ARGON2_PRESETS[1] ?? ARGON2_PRESETS[0]).id;

export interface VaultGateScreenProps {
  readonly gateMode: 'create-only' | 'unlock-only';
  readonly initialSubView?: 'primary' | 'recover' | 'restore';
  readonly onOpenHelp: (section?: HelpSectionId) => void;
  readonly onOpenLanding: () => void;
  readonly onOpenGuestShare: () => void;
  readonly embeddedInUnifiedShell?: boolean;
  readonly darkMode?: boolean;
  readonly onToggleDarkMode?: () => void;
}

export const VaultGateScreen: React.FC<VaultGateScreenProps> = ({
  gateMode,
  initialSubView = 'primary',
  onOpenHelp,
  onOpenLanding,
  onOpenGuestShare,
  embeddedInUnifiedShell = false,
  darkMode = false,
  onToggleDarkMode,
}) => {
  const {
    header,
    tasks,
    noticeBanner,
    clearNoticeBanner,
    createNewVault,
    unlockVault,
    recoverVaultWithKey,
    importFullEncryptedBackup,
    deleteLocalVault,
  } = useVault();

  const [subView, setSubView] = useState<'primary' | 'recover' | 'restore' | 'wipe'>(
    initialSubView,
  );
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [backupBytes, setBackupBytes] = useState<Uint8Array | null>(null);
  const [backupFileName, setBackupFileName] = useState('');
  const [wipeConfirmed, setWipeConfirmed] = useState(false);
  const [initialOperationMode, setInitialOperationMode] = useState<OperationMode>('local');
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(
    AUTO_LOCK_MINUTES_BOUNDS.defaultMinutes,
  );
  const [argon2PresetId, setArgon2PresetId] = useState<string>(DEFAULT_ARGON2_PRESET_ID);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchSubView = (next: 'primary' | 'recover' | 'restore' | 'wipe') => {
    setSubView(next);
    setErrorMsg(null);
    setPassphrase('');
    setConfirmPassphrase('');
    setWipeConfirmed(false);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await unlockVault(passphrase);
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (passphrase.length < 8) {
      setErrorMsg('マスターパスフレーズは8文字以上で設定してください。');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setErrorMsg('確認用パスフレーズが一致しません。');
      return;
    }
    const selectedArgon2 =
      ARGON2_PRESETS.find((preset) => preset.id === argon2PresetId) ?? ARGON2_PRESETS[0];
    const argon2Check = vaultConfigPolicy.resolveSafeArgon2Params(null, selectedArgon2.params);
    if (!argon2Check.ok) {
      setErrorMsg(argon2Check.error.message);
      return;
    }
    const lockCheck = vaultConfigPolicy.validateAutoLockMinutes(autoLockMinutes);
    const normalizedAutoLockMinutes = lockCheck.ok
      ? lockCheck.value
      : AUTO_LOCK_MINUTES_BOUNDS.defaultMinutes;
    setBusy(true);
    try {
      const res = await createNewVault({
        passphrase,
        operationMode: initialOperationMode,
        argon2Params: argon2Check.value,
        autoLockMinutes: normalizedAutoLockMinutes,
      });
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (passphrase.length < 8) {
      setErrorMsg('新しいマスターパスフレーズは8文字以上で設定してください。');
      return;
    }
    setBusy(true);
    try {
      const res = await recoverVaultWithKey(recoveryKeyInput.trim(), passphrase);
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (file: File) => {
    const buffer = await file.arrayBuffer();
    setBackupBytes(new Uint8Array(buffer));
    setBackupFileName(file.name);
  };

  const handleRestoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!backupBytes || backupBytes.byteLength === 0) {
      setErrorMsg('.shokoban-vault 暗号化バックアップファイルを選択してください。');
      return;
    }
    setBusy(true);
    try {
      const res = await importFullEncryptedBackup(backupBytes, passphrase);
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLocalVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wipeConfirmed) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await deleteLocalVault();
      if (!res.ok) {
        setErrorMsg(res.error.message);
      } else {
        switchSubView('primary');
      }
    } finally {
      setBusy(false);
    }
  };

  const modeLabel =
    header?.operationMode === 'byo-cloud'
      ? 'Mode B · BYOクラウド連携'
      : header?.operationMode === 'byo-firebase'
        ? 'Mode C-1 · BYO Firebase同期'
        : header?.operationMode === 'owner-firebase'
          ? 'Mode C-2 · オーナーFirebase同期'
          : 'Mode A · ローカル完結';

  return (
    <div
      className={`${
        embeddedInUnifiedShell ? 'min-h-full' : 'min-h-screen'
      } bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col`}
    >
      {/* Always-visible task progress bar during Argon2id KDF (only standalone; AppShell renders Row 2) */}
      {!embeddedInUnifiedShell && tasks.length > 0 && (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
          className="sticky top-0 bg-brand text-white px-4 py-2.5 border-b border-slate-700"
        >
          <div className="max-w-xl mx-auto flex flex-col gap-1.5">
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center gap-3 text-xs">
                <span className="truncate font-medium">{t.displayLabel}</span>
                <div className="flex-1 h-1.5 bg-white/20 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-sky-300 transition-all duration-200"
                    style={{ width: `${t.percent}%` }}
                  />
                </div>
                <span className="font-mono tabular-nums shrink-0">{t.percent}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Standalone Header only when not hosted inside Unified AppShell */}
      {!embeddedInUnifiedShell && (
        <header
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.globalNav }}
          className="sticky top-0 chrome-topbar border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-5">
            <button
              type="button"
              onClick={onOpenLanding}
              className="min-h-[44px] flex items-center gap-2 text-left shrink-0"
            >
              <img
                src={appCrestImg}
                alt="証拠番"
                className="h-7 w-7 rounded-md border border-slate-200 object-cover dark:border-slate-700 shrink-0"
              />
              <span className="text-sm font-bold tracking-tight text-brand dark:text-sky-300 whitespace-nowrap">
                証拠番（ShokoBan）
              </span>
            </button>

            <nav
              className="flex items-center gap-1.5 shrink-0"
              aria-label="グローバルナビゲーション"
            >
              <button
                type="button"
                onClick={onOpenLanding}
                className="hidden sm:inline-flex min-h-[44px] px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 items-center whitespace-nowrap"
              >
                トップ
              </button>
              <span
                aria-current="page"
                className="hidden sm:inline-flex min-h-[44px] items-center px-3 rounded-lg bg-brand/10 text-xs font-semibold text-brand dark:bg-sky-500/20 dark:text-sky-200 whitespace-nowrap"
              >
                {gateMode === 'unlock-only' ? '金庫を解錠' : '金庫を作成'}
              </span>
              <button
                type="button"
                onClick={() => onOpenHelp('guide')}
                className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>ヘルプ</span>
              </button>
              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  aria-label={
                    darkMode ? 'ライトモードへ緩やかに切替' : 'ダークモードへ緩やかに切替'
                  }
                  title={
                    darkMode
                      ? 'ライトモードへ切替（約5秒フェード）'
                      : 'ダークモードへ切替（約5秒フェード）'
                  }
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {darkMode ? (
                    <Sun className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 shrink-0" />
                  )}
                  <span className="hidden lg:inline">{darkMode ? 'ライト' : 'ダーク'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenGuestShare}
                className="hidden md:inline-flex min-h-[44px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>共有パックを開く</span>
              </button>
            </nav>
          </div>
        </header>
      )}

      {/* Single-Focus Centered Gate Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-5">
            {/* Subview header */}
            {subView === 'primary' ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-brand dark:text-sky-300">
                  {gateMode === 'unlock-only' ? (
                    <Unlock className="h-5 w-5 shrink-0" />
                  ) : (
                    <Lock className="h-5 w-5 shrink-0" />
                  )}
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    {gateMode === 'unlock-only' ? '暗号化金庫を解錠' : '暗号化金庫を作成して開始'}
                  </h1>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {gateMode === 'unlock-only'
                    ? `この端末に保存されている暗号化金庫（${modeLabel}）を解錠してワークスペースへ進みます。`
                    : 'パスフレーズを設定するだけで、端末内ゼロ知識暗号化（アカウント不要・無料）ですぐに使い始められます。'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => switchSubView('primary')}
                  className="min-h-[44px] -ml-2 px-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{gateMode === 'unlock-only' ? '解錠画面へ戻る' : '新規作成へ戻る'}</span>
                </button>
                <div
                  className={`flex items-center gap-2 ${
                    subView === 'wipe'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-brand dark:text-sky-300'
                  }`}
                >
                  {subView === 'recover' ? (
                    <KeyRound className="h-5 w-5 shrink-0" />
                  ) : subView === 'wipe' ? (
                    <Trash2 className="h-5 w-5 shrink-0" />
                  ) : (
                    <FileUp className="h-5 w-5 shrink-0" />
                  )}
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    {subView === 'recover'
                      ? '24語リカバリーキーで復旧'
                      : subView === 'wipe'
                        ? 'この端末の金庫を完全削除（初期化）'
                        : '暗号化バックアップから復元'}
                  </h1>
                </div>
              </div>
            )}

            {noticeBanner && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
                <span>{noticeBanner.message}</span>
                <button
                  type="button"
                  onClick={clearNoticeBanner}
                  className="min-h-[44px] px-2 underline shrink-0"
                >
                  閉じる
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            {/* Unlock-Only Form */}
            {subView === 'primary' && gateMode === 'unlock-only' && (
              <form onSubmit={handleUnlock} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="unlock-passphrase" className="block text-sm font-medium">
                    マスターパスフレーズ
                  </label>
                  <input
                    id="unlock-passphrase"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="設定したマスターパスフレーズを入力"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !passphrase}
                  className="w-full min-h-[48px] rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  {busy ? '鍵導出・復号中...' : '金庫を解錠して開く'}
                </button>
              </form>
            )}

            {/* Create-Only Form */}
            {subView === 'primary' && gateMode === 'create-only' && (
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="new-pass" className="block text-sm font-medium">
                    マスターパスフレーズ（8文字以上）
                  </label>
                  <input
                    id="new-pass"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="推測されにくい長い語句を設定"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="confirm-pass" className="block text-sm font-medium">
                    確認用（再入力）
                  </label>
                  <input
                    id="confirm-pass"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassphrase}
                    onChange={(e) => setConfirmPassphrase(e.target.value)}
                    placeholder="同じパスフレーズを再入力"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>
                <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs space-y-3">
                  <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300 select-none">
                    初期設定（運用モード・自動ロック時間・暗号強度）を調整する
                  </summary>
                  <div className="pt-2 space-y-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="space-y-1">
                      <label htmlFor="init-op-mode" className="block font-medium">
                        初期運用モード
                      </label>
                      <select
                        id="init-op-mode"
                        value={initialOperationMode}
                        onChange={(e) =>
                          setInitialOperationMode(
                            parseOneOf(e.target.value, OPERATION_MODE_OPTIONS, 'local'),
                          )
                        }
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {VAULT_STORAGE_MODE_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="init-auto-lock" className="block font-medium">
                        無操作時の自動完全ロック（{AUTO_LOCK_MINUTES_BOUNDS.min}〜
                        {AUTO_LOCK_MINUTES_BOUNDS.max}分）
                      </label>
                      <select
                        id="init-auto-lock"
                        value={autoLockMinutes}
                        onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        <option value={5}>5分（共有PC・外出先向け）</option>
                        <option value={15}>15分（標準）</option>
                        <option value={30}>30分</option>
                        <option value={60}>60分</option>
                        <option value={120}>120分（自宅PC向け）</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="init-argon2" className="block font-medium">
                        鍵導出の暗号強度（Argon2id プリセット）
                      </label>
                      <select
                        id="init-argon2"
                        value={argon2PresetId}
                        onChange={(e) => setArgon2PresetId(e.target.value)}
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {ARGON2_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}（{Math.round(preset.params.memoryKiB / 1024)} MiB /{' '}
                            {preset.params.iterations}回反復）
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </details>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  {busy ? '暗号化金庫を生成中...' : '暗号化金庫を作成して始める'}
                </button>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  ※
                  運用モード・自動ロック時間・Argon2id強度は、開始後の「金庫・セキュリティ」画面からいつでも変更できます。
                </p>
              </form>
            )}

            {/* 24-Word Recovery Subview */}
            {subView === 'recover' && (
              <form onSubmit={handleRecover} className="space-y-4">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  作成時に控えた <strong>24語リカバリーキー</strong>（または旧形式{' '}
                  <code className="font-mono">SKB-...</code>
                  ）でマスター鍵を復元し、新しいパスフレーズを設定します。
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="rec-key" className="block text-sm font-medium">
                    24語リカバリーキー
                  </label>
                  <textarea
                    id="rec-key"
                    rows={3}
                    required
                    value={recoveryKeyInput}
                    onChange={(e) => setRecoveryKeyInput(e.target.value)}
                    placeholder="スペース区切りの24語を入力"
                    className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="rec-new-pass" className="block text-sm font-medium">
                    新しいマスターパスフレーズ（8文字以上）
                  </label>
                  <input
                    id="rec-new-pass"
                    type="password"
                    required
                    minLength={8}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
                >
                  {busy ? '検証・復旧中...' : '金庫を復旧して解錠する'}
                </button>
              </form>
            )}

            {/* Encrypted Backup Restore Subview */}
            {subView === 'restore' && (
              <form onSubmit={handleRestoreSubmit} className="space-y-4">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  別端末または退避時に書き出した <code className="font-mono">.shokoban-vault</code>{' '}
                  バイナリ暗号化コンテナから、全事案・共通マスタ・添付ファイル原本を含めて金庫全体を復元します。
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="restore-file" className="block text-sm font-medium">
                    暗号化バックアップファイル（.shokoban-vault）
                  </label>
                  <input
                    id="restore-file"
                    type="file"
                    accept=".shokoban-vault,application/octet-stream"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleRestoreFile(f);
                    }}
                    className="block w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 dark:file:border-slate-700 dark:file:bg-slate-800"
                  />
                  {backupFileName && (
                    <div className="text-[11px] font-mono text-slate-500">
                      選択中: {backupFileName}
                      {backupBytes ? ` (${backupBytes.byteLength.toLocaleString()} bytes)` : ''}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="restore-pass" className="block text-sm font-medium">
                    バックアップ作成時のパスフレーズ
                  </label>
                  <input
                    id="restore-pass"
                    type="password"
                    required
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !backupBytes}
                  className="w-full min-h-[48px] rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-50"
                >
                  {busy ? '検証・復元中...' : 'バックアップを復号して復元'}
                </button>
              </form>
            )}
            {/* Local Vault Full Deletion Subview */}
            {subView === 'wipe' && (
              <form onSubmit={handleDeleteLocalVault} className="space-y-4">
                <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50/80 dark:bg-red-950/40 p-3.5 text-xs text-red-950 dark:text-red-100 space-y-2 leading-relaxed">
                  <div className="flex items-center gap-1.5 font-bold text-red-800 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>この操作は取り消せません</span>
                  </div>
                  <p>
                    このブラウザ内の暗号化金庫（すべての事案データ・共通マスタ・原本バイナリ・鍵ヘッダー）を完全に消去し、初期状態へ戻します。
                  </p>
                  <p>
                    パスフレーズ・24語リカバリーキーの両方を紛失した場合や、端末を初期化して新しく作り直したい場合に使用してください（外部クラウドへ書き出したバックアップファイルは削除されません）。
                  </p>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wipeConfirmed}
                    onChange={(e) => setWipeConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-red-400"
                  />
                  <span>
                    この端末に保存されているすべての暗号化データが復元不能に完全削除されることを理解しました
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={busy || !wipeConfirmed}
                  className="w-full min-h-[48px] rounded-lg bg-red-700 text-white text-sm font-semibold hover:bg-red-800 disabled:opacity-40"
                >
                  {busy ? 'ローカル金庫を削除中...' : 'この端末の金庫を完全削除する'}
                </button>
              </form>
            )}
          </section>

          {/* Quiet Secondary Links */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            {gateMode === 'unlock-only' && subView !== 'recover' && (
              <button
                type="button"
                onClick={() => switchSubView('recover')}
                className="min-h-[44px] hover:text-brand dark:hover:text-sky-300 underline underline-offset-4"
              >
                パスフレーズを忘れた（24語復旧）
              </button>
            )}
            {subView !== 'restore' && (
              <button
                type="button"
                onClick={() => switchSubView('restore')}
                className="min-h-[44px] hover:text-brand dark:hover:text-sky-300 underline underline-offset-4"
              >
                バックアップから復元
              </button>
            )}
            <button
              type="button"
              onClick={onOpenGuestShare}
              className="min-h-[44px] inline-flex items-center gap-1 hover:text-brand dark:hover:text-sky-300 underline underline-offset-4"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>共有パックを開く</span>
            </button>
            {gateMode === 'unlock-only' && subView !== 'wipe' && (
              <button
                type="button"
                onClick={() => switchSubView('wipe')}
                className="min-h-[44px] inline-flex items-center gap-1 text-red-700 dark:text-red-400 hover:underline underline-offset-4"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>この端末の金庫を完全削除して初期化</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
