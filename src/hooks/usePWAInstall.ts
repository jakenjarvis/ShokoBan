import { useCallback, useEffect, useMemo, useState } from 'react';
import { pwaInstallPolicy } from '../domain/config/pwaInstallPolicy';
import type { PwaInstallGuidance } from '../domain/config/pwaInstallPolicy.contract';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

function readIsStandalone(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navigatorStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return matchStandalone || navigatorStandalone;
}

function readBrowserIdentity(): { readonly userAgent: string; readonly maxTouchPoints: number } {
  if (typeof navigator === 'undefined') {
    return { userAgent: '', maxTouchPoints: 0 };
  }
  const rawTouchPoints =
    typeof navigator.maxTouchPoints === 'number' &&
    Number.isInteger(navigator.maxTouchPoints) &&
    navigator.maxTouchPoints >= 0
      ? navigator.maxTouchPoints
      : 0;
  return {
    userAgent: typeof navigator.userAgent === 'string' ? navigator.userAgent : '',
    maxTouchPoints: rawTouchPoints,
  };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => readIsStandalone());

  useEffect(() => {
    setIsInstalled(readIsStandalone());

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const onDisplayModeChange = () => {
      setIsInstalled(readIsStandalone());
    };
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    mediaQuery?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      mediaQuery?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const guidance: PwaInstallGuidance = useMemo(() => {
    const { userAgent, maxTouchPoints } = readBrowserIdentity();
    const resolved = pwaInstallPolicy.resolveInstallGuidance({
      userAgent,
      maxTouchPoints,
      isStandalone: isInstalled,
      hasNativeInstallPrompt: deferredPrompt !== null,
    });
    if (resolved.ok) {
      return resolved.value;
    }
    return {
      status: 'unavailable',
      platform: 'unknown',
      browser: 'other',
    };
  }, [deferredPrompt, isInstalled]);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) {
      return 'unavailable';
    }
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      return outcome;
    } catch {
      setDeferredPrompt(null);
      return 'unavailable';
    }
  }, [deferredPrompt]);

  return {
    guidance,
    canInstall: guidance.status === 'native-prompt' || guidance.status === 'manual-guide',
    isInstalled: guidance.status === 'installed',
    promptInstall,
  };
}
