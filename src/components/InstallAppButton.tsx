import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isRunningStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
};

const isIosSafari = (): boolean => {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
  return isIOS && isSafari;
};

export const InstallAppButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(() => isRunningStandalone());

  useEffect(() => {
    if (installed) return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [installed]);

  if (installed || dismissed) return null;

  const canPromptAndroid = Boolean(deferredPrompt);
  const canHintIos = !canPromptAndroid && isIosSafari();

  if (!canPromptAndroid && !canHintIos) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (canHintIos) {
      setShowIosHint(prev => !prev);
    }
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center gap-2 rounded-2xl px-3.5 py-2.5 border border-yellow-400/35 bg-slate-900/95 backdrop-blur-md shadow-xl">
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex-1 flex items-center gap-2 text-left cursor-pointer"
        >
          <span className="w-7 h-7 rounded-xl bg-yellow-400/20 text-yellow-400 flex items-center justify-center shrink-0">
            {canPromptAndroid ? <Download className="w-4 h-4" /> : <Share className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-black text-white leading-tight">Install SafMove App</p>
            <p className="text-[10px] text-white/55 font-medium truncate">
              {canPromptAndroid ? 'Add to Home Screen for fast dispatch' : 'Tap Share → Add to Home Screen'}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss install banner"
          className="p-1 text-white/40 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {showIosHint && (
        <p className="text-[11px] text-center text-yellow-300/90 font-semibold px-3 py-1.5 rounded-xl bg-yellow-400/10 border border-yellow-400/25">
          On iPhone/iPad: tap the Safari <strong>Share</strong> icon, then <strong>Add to Home Screen</strong>.
        </p>
      )}
    </div>
  );
};
