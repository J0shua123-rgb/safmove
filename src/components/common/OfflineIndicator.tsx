import React, { useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [retrying, setRetrying] = useState(false);

  if (isOnline) return null;

  const handleRetry = () => {
    if (retrying) return;
    setRetrying(true);
    window.dispatchEvent(new CustomEvent('safmove:retry_connection'));
    window.setTimeout(() => setRetrying(false), 1200);
  };

  return (
    <div
      id="pwa-offline-banner"
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[1500] flex items-center gap-3 rounded-2xl bg-slate-900/95 backdrop-blur-md px-4 py-2 text-xs font-semibold text-slate-100 shadow-2xl border border-amber-400/35 max-w-[92vw]"
    >
      <WifiOff className="w-4 h-4 text-amber-400 flex-shrink-0" />
      <span className="truncate">
        <span className="font-bold text-amber-400">Reconnecting…</span> Cached map &amp; data stay available.
      </span>
      <button
        type="button"
        onClick={handleRetry}
        disabled={retrying}
        className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 px-2.5 py-1 text-[11px] font-bold text-amber-300 transition-colors flex-shrink-0 disabled:opacity-60"
      >
        <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
        Retry
      </button>
    </div>
  );
};
