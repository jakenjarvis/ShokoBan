import { Download, Info, Share, Smartphone, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import type { PwaPlatformKind } from '../domain/config/pwaInstallPolicy.contract';
import { WORKSPACE_LAYER_Z_INDEX } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import { usePWAInstall } from '../hooks/usePWAInstall';

export interface PwaInstallControlProps {
  readonly variant: 'sidebar' | 'compact' | 'welcome';
}

function platformBadgeLabel(platform: PwaPlatformKind): string {
  switch (platform) {
    case 'android':
      return 'Android 対応';
    case 'ios':
      return 'iPhone (iOS) 対応';
    case 'ipados':
      return 'iPad (iPadOS) 対応';
    case 'desktop':
      return 'デスクトップ PWA 対応';
    default:
      return 'PWA インストール対応';
  }
}

const VARIANT_BUTTON_CLASSES: Readonly<Record<PwaInstallControlProps['variant'], string>> = {
  compact:
    'min-h-[44px] px-3 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 shrink-0',
  welcome:
    'w-full min-h-[44px] px-4 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-semibold flex items-center justify-center gap-2 transition-colors',
  sidebar:
    'w-full min-h-[44px] px-3 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 flex items-center justify-center gap-1.5 font-medium transition-colors',
};

export const PwaInstallControl: React.FC<PwaInstallControlProps> = ({ variant }) => {
  const { guidance, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  if (guidance.status === 'installed' || guidance.status === 'unavailable') {
    return null;
  }

  const isAppleTouch = guidance.platform === 'ios' || guidance.platform === 'ipados';
  const TriggerIcon = isAppleTouch
    ? Share
    : guidance.platform === 'android'
      ? Smartphone
      : Download;

  const handlePrimaryClick = async () => {
    if (guidance.status === 'native-prompt') {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        setGuideOpen(false);
      } else {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handlePrimaryClick()}
        className={VARIANT_BUTTON_CLASSES[variant]}
        aria-haspopup="dialog"
        aria-expanded={guideOpen}
      >
        <TriggerIcon className="w-3.5 h-3.5 shrink-0" />
        <span>{guidance.buttonLabel}</span>
      </button>

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.modal }}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl text-left">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="space-y-1 min-w-0">
                <span className="inline-block px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-900/60 text-sky-900 dark:text-sky-200 text-[11px] font-semibold">
                  {platformBadgeLabel(guidance.platform)}
                </span>
                <h2
                  id="pwa-install-guide-title"
                  className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug"
                >
                  {guidance.guideTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="インストール案内を閉じる"
                className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <ol className="space-y-2.5 list-none p-0 m-0">
                {guidance.steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-md bg-brand text-white font-mono text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                      {index + 1}
                    </span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <Info className="w-4 h-4 text-brand dark:text-sky-400 shrink-0 mt-0.5" />
                <p>{guidance.note}</p>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2">
              {guidance.status === 'native-prompt' && (
                <button
                  type="button"
                  onClick={() => void handlePrimaryClick()}
                  className="min-h-[44px] px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>今すぐインストール</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
