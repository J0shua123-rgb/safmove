import React, { useState, useEffect } from 'react';
import { DriverProfile } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { resolveRealDriverName, DriverAvatar } from './DriverDashboard';

const YELLOW = '#FACC15';
const DARK_BG = 'linear-gradient(160deg,#020617 0%,#0f172a 50%,#020617 100%)';

interface DriverPendingScreenProps {
  driver: DriverProfile;
  onApproved: (updatedDriver: DriverProfile) => void;
  onReapply: () => void;
  onSignOut: () => void;
}

export const DriverPendingScreen: React.FC<DriverPendingScreenProps> = ({
  driver,
  onApproved,
  onReapply,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [currentStatus, setCurrentStatus] = useState<string>(driver.status || 'pending');
  const [rejectionReason, setRejectionReason] = useState<string | undefined>(driver.rejectionReason);

  const realName = resolveRealDriverName(driver.fullName);

  // ── 1. Realtime Subscription for Live Approval ─────────────────────────────
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !driver.id) return;

    console.log('📡 Subscribing to live driver status updates for:', driver.id);
    const channel = supabase
      .channel(`driver_approval_guard_${driver.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'drivers',
          filter: `id=eq.${driver.id}`,
        },
        (payload) => {
          const updated = payload.new as any;
          console.log('⚡ Driver status updated in Realtime:', updated.status);
          setCurrentStatus(updated.status);
          if (updated.status === 'approved' || updated.status === 'verified') {
            setStatusMessage('🎉 Congratulations! Your application has been approved.');
            setTimeout(() => {
              onApproved({
                ...driver,
                ...updated,
                status: 'approved',
              });
            }, 1200);
          } else if (updated.status === 'rejected') {
            setRejectionReason(
              updated.rejectionReason ?? updated.rejection_reason ?? 'Application rejected by admin dispatch.'
            );
          }
        }
      )
      .subscribe();

    // Fallback polling every 5s so approval unlocks immediately even if Realtime drops
    const poll = window.setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const { data } = await supabase!
          .from('drivers')
          .select('*')
          .or(`id.eq.${driver.id},user_id.eq.${driver.id}`)
          .order('registeredAt', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!data) return;
        const nextStatus = (data.status || 'pending').toLowerCase();
        setCurrentStatus(nextStatus);
        if (nextStatus === 'approved' || nextStatus === 'verified') {
          window.clearInterval(poll);
          setStatusMessage('🎉 Congratulations! Your application has been approved.');
          onApproved({ ...driver, ...data, status: 'approved' });
        } else if (nextStatus === 'rejected') {
          setRejectionReason(
            data.rejectionReason ?? data.rejection_reason ?? 'Application rejected by admin dispatch.'
          );
        }
      } catch {
        // ignore transient poll errors
      }
    }, 5000);

    return () => {
      window.clearInterval(poll);
      if (supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [driver, onApproved]);

  // ── 2. Manual Check Status Handler ──────────────────────────────────────────
  const handleCheckStatus = async () => {
    if (checking) return;
    setChecking(true);
    setStatusMessage('');

    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('drivers')
          .select('*')
          .or(`id.eq.${driver.id},user_id.eq.${driver.id}`)
          .order('registeredAt', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error) {
          console.error('❌ Error checking driver approval status:', error);
          setStatusMessage('Network check failed. Please try again.');
        } else if (data) {
          setCurrentStatus(data.status);
          setRejectionReason(data.rejectionReason ?? data.rejection_reason);

          if (data.status === 'approved' || data.status === 'verified') {
            setStatusMessage('✅ Approved! Unlocking your Driver Dashboard…');
            setTimeout(() => {
              onApproved({
                ...driver,
                ...data,
                status: 'approved',
              });
            }, 800);
            return;
          } else if (data.status === 'rejected') {
            setStatusMessage('Application has been reviewed and rejected.');
          } else {
            setStatusMessage('Review still pending. Our Ashaiman admin team will verify shortly.');
          }
        } else {
          setStatusMessage('Application record not found in Supabase.');
        }
      }
    } catch (err: any) {
      console.error('❌ Exception in handleCheckStatus:', err);
      setStatusMessage('Could not connect to Supabase.');
    } finally {
      setChecking(false);
    }
  };

  const isRejected = currentStatus === 'rejected';

  return (
    <div
      id="driver-pending-screen"
      className="flex flex-col items-center justify-center min-h-screen px-6 py-10 text-center"
      style={{ background: DARK_BG, fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}
    >
      {/* ── Visual Radar or Alert Indicator ─────────────────────────────────── */}
      <div className="relative flex items-center justify-center w-36 h-36 mb-6">
        {isRejected ? (
          <div
            className="w-24 h-24 rounded-full flex items-center justify-center shadow-2xl border-2 border-red-500"
            style={{ background: 'rgba(239,68,68,0.15)', boxShadow: '0 0 35px rgba(239,68,68,0.35)' }}
          >
            <span className="text-4xl">⚠️</span>
          </div>
        ) : (
          <>
            <div
              className="absolute inset-0 rounded-full animate-ping opacity-20"
              style={{ background: YELLOW }}
            />
            <div
              className="absolute inset-3 rounded-full animate-pulse opacity-30"
              style={{ background: 'rgba(250,204,21,0.25)' }}
            />
            <div
              className="absolute inset-6 rounded-full border border-dashed border-yellow-400/50 animate-spin"
              style={{ animationDuration: '8s' }}
            />
            <div
              className="relative w-20 h-20 rounded-full flex items-center justify-center shadow-2xl"
              style={{
                background: 'rgba(250,204,21,0.15)',
                border: `2.5px solid ${YELLOW}`,
                boxShadow: '0 0 30px rgba(250,204,21,0.3)',
              }}
            >
              <span className="text-3xl animate-bounce">📡</span>
            </div>
            <span className="absolute -top-1 -right-1 text-2xl">🏍️</span>
          </>
        )}
      </div>

      {/* ── Status Pill ──────────────────────────────────────────────────────── */}
      <div
        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full mb-3 shadow-md"
        style={
          isRejected
            ? { background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.35)' }
            : { background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.35)' }
        }
      >
        <span
          className={`w-2 h-2 rounded-full ${isRejected ? 'bg-red-500' : 'bg-yellow-400 animate-pulse'}`}
        />
        <span
          className="text-xs font-black tracking-wider uppercase"
          style={{ color: isRejected ? '#ef4444' : YELLOW }}
        >
          {isRejected ? 'Application Not Approved' : 'Application Pending Admin Review'}
        </span>
      </div>

      <h1 className="text-2xl md:text-3xl font-black text-white mb-2 leading-tight">
        {isRejected ? 'Verification Notice' : 'Ashaiman Okada Partner Review'}
      </h1>

      <p className="text-sm md:text-base text-white/75 max-w-sm mb-6 font-medium">
        {isRejected
          ? 'Your driver credentials could not be verified by the dispatch team.'
          : 'Your account is currently locked until an administrator reviews your Ghana Card and Okada license.'}
      </p>

      {/* ── Rejection Reason Banner (If Rejected) ────────────────────────────── */}
      {isRejected && (
        <div
          className="rounded-2xl p-4 w-full max-w-sm text-left mb-6 space-y-2 border border-red-500/30"
          style={{ background: 'rgba(239,68,68,0.08)' }}
        >
          <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
            <span>⚠️</span>
            <span>Reason for Rejection:</span>
          </div>
          <p className="text-sm text-white/90 font-medium">
            {rejectionReason || 'Documents could not be validated. Please verify your Ghana Card or license.'}
          </p>
        </div>
      )}

      {/* ── Driver Snapshot Card ────────────────────────────────────────────── */}
      <div
        className="rounded-2xl p-4 w-full max-w-sm text-left mb-6 space-y-3"
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <div className="flex items-center gap-3">
          <DriverAvatar
            name={realName}
            avatarUrl={driver.avatarUrl}
            size="md"
            isOnline={false}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-white truncate">{realName}</p>
            <p className="text-xs text-white/50 font-medium truncate">
              {driver.motorcycleModel || 'Motorcycle'} · {driver.motorcyclePlate || 'Pending Plate'}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-white/60">
            <span>Base Station:</span>
            <span className="font-bold text-white truncate ml-2">📍 {driver.currentZone || 'Ashaiman'}</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Vehicle Type:</span>
            <span className="font-bold text-emerald-400">Okada Motorcycle</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Live Radar Status:</span>
            <span className="font-bold text-amber-400">Locked (Pending Approval)</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Admin Queue:</span>
            <span className="font-bold text-white/80">Ashaiman Central Dispatch</span>
          </div>
        </div>
      </div>

      {/* ── Status Message Feedback ─────────────────────────────────────────── */}
      {statusMessage && (
        <div
          className="max-w-sm w-full p-3 rounded-xl mb-4 text-xs font-bold text-center"
          style={{
            background: statusMessage.includes('Approved') || statusMessage.includes('Congratulations')
              ? 'rgba(16,185,129,0.18)'
              : 'rgba(250,204,21,0.15)',
            border: statusMessage.includes('Approved')
              ? '1px solid rgba(16,185,129,0.4)'
              : '1px solid rgba(250,204,21,0.35)',
            color: statusMessage.includes('Approved') ? '#34d399' : YELLOW,
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* ── Action Buttons ──────────────────────────────────────────────────── */}
      <div className="w-full max-w-sm space-y-3">
        {isRejected ? (
          <button
            id="dr-reapply-btn"
            type="button"
            onClick={onReapply}
            className="w-full py-4 rounded-2xl font-black text-sm transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            style={{
              background: YELLOW,
              color: '#111827',
              boxShadow: '0 8px 30px rgba(250,204,21,0.4)',
            }}
          >
            <span>🔄 Update &amp; Re-Submit Application</span>
          </button>
        ) : (
          <button
            id="dr-check-approval-btn"
            type="button"
            disabled={checking}
            onClick={handleCheckStatus}
            className="w-full py-4 rounded-2xl font-black text-sm transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-lg disabled:opacity-70"
            style={{
              background: YELLOW,
              color: '#111827',
              boxShadow: '0 8px 30px rgba(250,204,21,0.4)',
            }}
          >
            {checking ? (
              <>
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.3" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                <span>Checking Live Supabase Approval…</span>
              </>
            ) : (
              <>
                <span>🔄</span>
                <span>Check Live Approval Status</span>
              </>
            )}
          </button>
        )}

        <button
          id="dr-signout-btn"
          type="button"
          onClick={onSignOut}
          className="w-full py-3.5 rounded-2xl font-bold text-xs text-white/70 hover:text-white transition-all active:scale-95 flex items-center justify-center gap-2 border border-white/10"
          style={{ background: 'rgba(255,255,255,0.05)' }}
        >
          <span>🚪 Sign Out &amp; Return to Home</span>
        </button>
      </div>

      <p className="text-[11px] text-white/35 font-medium mt-6">
        SafMove Ashaiman Dispatch · Central Safety Oversight
      </p>
    </div>
  );
};
