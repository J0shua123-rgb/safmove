/**
 * SafMove Admin Portal — Ashaiman Operations Command Center
 * ──────────────────────────────────────────────────────────
 * Production-grade admin dashboard for SafMove's Ashaiman
 * Okada ride-hailing & parcel delivery operations.
 *
 * Route: /admin  (hash: #/secret-admin-portal)
 * Auth Guard: queries public.profiles → is_admin === true
 *
 * Tabs:
 *  1. 📋 Driver Verification Queue
 *  2. 🛵 Live Operations & Fleet Radar
 *  3. 🛡️ SOS Emergency & Incident Control
 *  4. 💰 Financials & MoMo Reconciliation
 *  5. 👥 User & Driver Directory
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  ClipboardList,
  Bike,
  AlertTriangle,
  DollarSign,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Activity,
  Wifi,
  WifiOff,
  Bell,
  Eye,
  X,
  MapPin,
  TrendingUp,
  Navigation,
  User,
  FileText,
  CreditCard,
  BadgeCheck,
  Ban,
  LogOut,
  RefreshCw,
  Search,
  ChevronRight,
  SlidersHorizontal,
  CircleDot,
  Star,
  ArrowUpRight,
  Lock,
  BarChart3,
  Wallet,
  Receipt,
  CheckCheck,
  Package,
  Pencil,
} from 'lucide-react';
import { supabase, isSupabaseConfigured, SafMoveAPI } from '../../lib/supabase';
import { DriverProfile, TripOrder, SOSAlert } from '../../types';

// ─── Ashaiman hub definitions ──────────────────────────────────────────────────
const ASHAIMAN_HUBS = [
  { id: 'night_market', name: 'Night Market', lat: 5.6983, lng: -0.0305, color: '#EAB308' },
  { id: 'tulaku', name: 'Tulaku Junction', lat: 5.7050, lng: -0.0210, color: '#10B981' },
  { id: 'zenu', name: 'Zenu', lat: 5.6940, lng: -0.0260, color: '#6366F1' },
  { id: 'overhead', name: 'Ashaiman Overhead', lat: 5.7010, lng: -0.0180, color: '#F59E0B' },
  { id: 'official_town', name: 'Official Town', lat: 5.6960, lng: -0.0350, color: '#EC4899' },
  { id: 'lebanon_zone2', name: 'Lebanon Zone 2', lat: 5.6920, lng: -0.0290, color: '#14B8A6' },
];

// ─── SafMove design tokens ─────────────────────────────────────────────────────
const BG_DARK = '#0F172A';
const ACCENT = '#EAB308';
const SUCCESS = '#10B981';
const DANGER = '#EF4444';
const GLASS_BG = 'rgba(30,41,59,0.85)';
const GLASS_BORDER = 'rgba(148,163,184,0.12)';

// ─── Types ────────────────────────────────────────────────────────────────────

type AdminTab = 'verifications' | 'fleet' | 'safety' | 'financials' | 'directory';

interface HubStats {
  id: string;
  name: string;
  color: string;
  activeDrivers: number;
  demand: 'Low' | 'Normal' | 'High' | 'Surge';
  fareMultiplier: number;
}

// ─── Utility helpers ──────────────────────────────────────────────────────────

function formatGHS(amount: number) {
  return `GH₵ ${amount.toFixed(2)}`;
}

function formatTime(iso: string | null | undefined) {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleTimeString('en-GH', { hour: '2-digit', minute: '2-digit' }); }
  catch { return '—'; }
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleDateString('en-GH', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return '—'; }
}

function isValidGhanaCard(card: string): boolean {
  return /^GHA-\d{9}-\d$/.test(card || '');
}

function isDriverOnline(d: DriverProfile): boolean {
  return d.isOnline === true || (d as any).is_online === true;
}

function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending: '#F59E0B',
    approved: '#10B981',
    rejected: '#EF4444',
    suspended: '#6B7280',
    in_progress: '#6366F1',
    completed: '#10B981',
    cancelled: '#EF4444',
    requested: '#F59E0B',
    accepted: '#3B82F6',
    arriving: '#8B5CF6',
    active: '#EF4444',
    resolved: '#10B981',
    searching: '#F59E0B',
  };
  return map[status] || '#6B7280';
}

function StatusBadge({ status }: { status: string }) {
  const color = getStatusColor(status);
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return (
    <span style={{
      background: `${color}22`, color,
      border: `1px solid ${color}44`, borderRadius: 8,
      padding: '2px 10px', fontSize: 11, fontWeight: 700,
      letterSpacing: '0.03em', textTransform: 'uppercase',
    }}>
      {label}
    </span>
  );
}

// ─── Glass Card ───────────────────────────────────────────────────────────────

function GlassCard({ children, style, onClick }: { children: React.ReactNode; style?: React.CSSProperties; onClick?: () => void }) {
  return (
    <div style={{
      background: GLASS_BG, border: `1px solid ${GLASS_BORDER}`,
      borderRadius: 16, backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)', ...style,
    }} onClick={onClick}>
      {children}
    </div>
  );
}

// ─── Metric Card ──────────────────────────────────────────────────────────────

function MetricCard({ icon: Icon, label, value, sub, color = ACCENT, pulse = false }: {
  icon: React.ElementType; label: string; value: string | number;
  sub?: string; color?: string; pulse?: boolean;
}) {
  return (
    <GlassCard style={{ padding: '20px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: `${color}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative' }}>
          {pulse && <span style={{ position: 'absolute', inset: -4, borderRadius: '50%', border: `2px solid ${color}`, animation: 'ping 1.2s cubic-bezier(0,0,0.2,1) infinite' }} />}
          <Icon size={22} color={color} />
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>{label}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#F1F5F9', lineHeight: 1 }}>{value}</div>
          {sub && <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>{sub}</div>}
        </div>
      </div>
    </GlassCard>
  );
}

// ─── Loading Spinner ──────────────────────────────────────────────────────────

function Spinner({ size = 24, color = ACCENT }: { size?: number; color?: string }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', border: `3px solid ${color}33`, borderTopColor: color, animation: 'spin 0.7s linear infinite' }} />
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ icon: Icon, title, sub }: { icon: React.ElementType; title: string; sub?: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '48px 24px', color: '#64748B' }}>
      <Icon size={40} color='#334155' style={{ margin: '0 auto 12px', display: 'block' }} />
      <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 4 }}>{title}</div>
      {sub && <div style={{ fontSize: 13 }}>{sub}</div>}
    </div>
  );
}

// ─── Request Timeout Guard ───────────────────────────────────────────────────

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Check network or Supabase RLS policies.`));
    }, ms);
    Promise.resolve(promise).then(
      (value) => { window.clearTimeout(timer); resolve(value); },
      (err) => { window.clearTimeout(timer); reject(err); }
    );
  });
}

// ─── Inline Error Banner ──────────────────────────────────────────────────────

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        background: `${DANGER}14`,
        border: `1px solid ${DANGER}44`,
        borderRadius: 12,
        padding: '12px 16px',
        marginBottom: 18,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#FCA5A5', fontSize: 13, fontWeight: 600, minWidth: 0, flex: 1 }}>
        <AlertTriangle size={17} color={DANGER} style={{ flexShrink: 0 }} />
        <span style={{ wordBreak: 'break-word' }}>{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        style={{
          background: `${DANGER}22`,
          border: `1px solid ${DANGER}55`,
          borderRadius: 8,
          padding: '6px 14px',
          cursor: 'pointer',
          color: '#FCA5A5',
          fontSize: 12,
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
          fontFamily: 'inherit',
        }}
      >
        <RefreshCw size={13} /> Retry
      </button>
    </div>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={onClose}
    >
      <div onClick={e => e.stopPropagation()}>
        <GlassCard style={{ maxWidth: 680, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <h3 style={{ color: '#F1F5F9', fontSize: 18, fontWeight: 800, margin: 0 }}>{title}</h3>
            <button onClick={onClose} style={{ background: 'rgba(100,116,139,0.2)', border: 'none', borderRadius: 8, padding: 6, cursor: 'pointer', color: '#94A3B8', display: 'flex', alignItems: 'center' }}>
              <X size={18} />
            </button>
          </div>
          {children}
        </GlassCard>
      </div>
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ msg, type }: { msg: string; type: 'success' | 'error' | 'info' }) {
  const colors = { success: SUCCESS, error: DANGER, info: ACCENT };
  return (
    <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 10000, background: 'rgba(15,23,42,0.96)', border: `1px solid ${colors[type]}44`, borderRadius: 14, padding: '14px 20px', color: '#F1F5F9', fontSize: 14, fontWeight: 600, boxShadow: `0 8px 32px ${colors[type]}22`, display: 'flex', alignItems: 'center', gap: 10, maxWidth: 380, animation: 'slideUp 0.3s ease' }}>
      {type === 'success' && <CheckCircle2 size={18} color={SUCCESS} />}
      {type === 'error' && <XCircle size={18} color={DANGER} />}
      {type === 'info' && <Bell size={18} color={ACCENT} />}
      {msg}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB 1 — Driver Verification Queue
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function DriverVerificationQueue({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [pendingDrivers, setPendingDrivers] = useState<DriverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDriver, setSelectedDriver] = useState<DriverProfile | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [processing, setProcessing] = useState<string | null>(null);

  const fetchPending = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      setErrorMsg(null);
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('drivers')
          .select('*')
          .eq('status', 'pending')
          .order('registeredAt', { ascending: false });
        if (error) throw error;
        setPendingDrivers((data ?? []) as DriverProfile[]);
        return;
      }
      // Offline fallback
      const all = await SafMoveAPI.getDrivers();
      setPendingDrivers(all.filter((d: DriverProfile) => d.status === 'pending'));
    } catch (err: any) {
      console.error('DriverVerificationQueue fetch error:', err);
      setErrorMsg(`Could not load pending driver applications: ${err?.message || 'Network or permission error.'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load shows spinner
    fetchPending(true);
    if (!isSupabaseConfigured || !supabase) return;
    // Realtime: re-fetch silently (no spinner) on any drivers change
    const channel = supabase
      .channel('admin_pending_drivers_v2')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        () => fetchPending(false)
      )
      .subscribe();
    return () => { supabase?.removeChannel(channel); };
  }, [fetchPending]);

  const handleApprove = async (driver: DriverProfile) => {
    setProcessing(driver.id);
    try {
      if (isSupabaseConfigured && supabase) {
        const { data: updatedRow, error } = await supabase
          .from('drivers')
          .update({ status: 'approved' })
          .eq('id', driver.id)
          .select('id, status')
          .maybeSingle();
        if (error) throw error;
        if (!updatedRow) {
          throw new Error(
            'Update matched 0 rows in Supabase. Your RLS UPDATE policy on public.drivers may be blocking this admin account.'
          );
        }
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'approved');
      }
      // Optimistically remove from pending queue so the UI updates immediately
      setPendingDrivers((prev) => prev.filter((d) => d.id !== driver.id));
      setSelectedDriver(null);
      onToast(`✅ ${driver.fullName} approved & added to the Ashaiman fleet`, 'success');
      await fetchPending(false);
    } catch (err: any) {
      onToast(`Failed to approve driver: ${err?.message ?? 'unknown error'}`, 'error');
    } finally { setProcessing(null); }
  };

  const handleReject = async (driver: DriverProfile) => {
    if (!rejectionReason.trim()) { onToast('Please enter a rejection reason.', 'error'); return; }
    setProcessing(driver.id);
    try {
      if (isSupabaseConfigured && supabase) {
        // Direct Supabase mutation — correct column name is rejection_reason
        const { data: updatedRow, error } = await supabase
          .from('drivers')
          .update({
            status: 'rejected',
            rejection_reason: rejectionReason.trim(),
          })
          .eq('id', driver.id)
          .select('id, status')
          .maybeSingle();
        if (error) throw error;
        if (!updatedRow) {
          throw new Error(
            'Update matched 0 rows in Supabase. Your RLS UPDATE policy on public.drivers may be blocking this admin account.'
          );
        }
        // Also update local cache so offline view stays consistent
        SafMoveAPI.updateDriverStatus(driver.id, 'rejected', rejectionReason.trim()).catch(() => { });
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'rejected', rejectionReason.trim());
      }
      setPendingDrivers((prev) => prev.filter((d) => d.id !== driver.id));
      onToast(`❌ ${driver.fullName} rejected — reason saved to database`, 'info');
      setRejectingId(null);
      setRejectionReason('');
      setSelectedDriver(null);
      await fetchPending(false);
    } catch (err: any) {
      onToast(`Failed to reject driver: ${err?.message ?? 'unknown error'}`, 'error');
    } finally { setProcessing(null); }
  };

  const filtered = pendingDrivers.filter(d => {
    const q = searchQuery.toLowerCase();
    return !q || `${d.fullName} ${d.phone} ${d.ghanaCardNumber} ${d.motorcyclePlate} ${d.currentZone}`.toLowerCase().includes(q);
  });

  return (
    <div style={{ paddingBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: 0 }}>Driver Verification Queue</h2>
          <p style={{ color: '#64748B', fontSize: 13, margin: '4px 0 0' }}>
            {loading ? 'Loading…' : `${pendingDrivers.length} applicant${pendingDrivers.length !== 1 ? 's' : ''} awaiting review`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} color='#64748B' style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder='Search applicants…' style={{ background: 'rgba(30,41,59,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '8px 12px 8px 34px', color: '#F1F5F9', fontSize: 13, outline: 'none', width: 220 }} />
          </div>
          <button onClick={() => fetchPending(true)} style={{ background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: ACCENT, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => fetchPending(true)} />}
      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} /></div>}
      {!loading && !errorMsg && filtered.length === 0 && <EmptyState icon={ClipboardList} title='No pending applications' sub='All drivers have been reviewed. New applications appear here in real-time.' />}

      {!loading && filtered.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
          {filtered.map(driver => (
            <GlassCard key={driver.id} style={{ padding: 20, cursor: 'pointer', transition: 'border-color 0.2s' }} onClick={() => setSelectedDriver(driver)}>
              <div style={{ display: 'flex', gap: 14, marginBottom: 14 }}>
                <div style={{ width: 56, height: 56, borderRadius: 14, background: `${ACCENT}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', border: `2px solid ${ACCENT}44` }}>
                  {driver.avatarUrl ? <img src={driver.avatarUrl} alt={driver.fullName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={26} color={ACCENT} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#F1F5F9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{driver.fullName}</div>
                  <div style={{ color: '#64748B', fontSize: 12, marginTop: 2 }}>{driver.phone}</div>
                  <div style={{ marginTop: 4 }}><StatusBadge status='pending' /></div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: 12 }}>
                <div>
                  <div style={{ color: '#64748B', marginBottom: 1 }}>Ghana Card</div>
                  <div style={{ color: isValidGhanaCard(driver.ghanaCardNumber) ? SUCCESS : DANGER, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                    {isValidGhanaCard(driver.ghanaCardNumber) ? <BadgeCheck size={12} /> : <AlertTriangle size={12} />}
                    {driver.ghanaCardNumber || 'Not provided'}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748B', marginBottom: 1 }}>License</div>
                  <div style={{ color: '#CBD5E1', fontWeight: 600 }}>{driver.driverLicenseNumber || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748B', marginBottom: 1 }}>Bike</div>
                  <div style={{ color: '#CBD5E1', fontWeight: 600 }}>{driver.motorcycleModel || '—'}</div>
                </div>
                <div>
                  <div style={{ color: '#64748B', marginBottom: 1 }}>Plate</div>
                  <div style={{ color: ACCENT, fontWeight: 700 }}>{driver.motorcyclePlate || '—'}</div>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ color: '#64748B', marginBottom: 1 }}>Base Station</div>
                  <div style={{ color: '#CBD5E1', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <MapPin size={11} color={ACCENT} />{driver.currentZone || 'Ashaiman'}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${GLASS_BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: 11, color: '#64748B' }}>Applied {formatDate(driver.registeredAt)}</div>
                <button onClick={e => { e.stopPropagation(); setSelectedDriver(driver); }} style={{ background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 8, padding: '5px 12px', cursor: 'pointer', color: ACCENT, fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Eye size={12} /> Review
                </button>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Inspection Modal */}
      <Modal open={!!selectedDriver} onClose={() => { setSelectedDriver(null); setRejectingId(null); setRejectionReason(''); }} title='Driver Application Review'>
        {selectedDriver && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: 18, background: `${ACCENT}22`, border: `2px solid ${ACCENT}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                {selectedDriver.avatarUrl ? <img src={selectedDriver.avatarUrl} alt={selectedDriver.fullName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={32} color={ACCENT} />}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 20, color: '#F1F5F9' }}>{selectedDriver.fullName}</div>
                <div style={{ color: '#64748B', fontSize: 13 }}>{selectedDriver.phone} · {selectedDriver.email || 'No email'}</div>
                <div style={{ marginTop: 6 }}><StatusBadge status='pending' /></div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                { label: 'Ghana Card', value: selectedDriver.ghanaCardNumber, valid: isValidGhanaCard(selectedDriver.ghanaCardNumber) },
                { label: 'DVLA License', value: selectedDriver.driverLicenseNumber },
                { label: 'Bike Make/Model', value: selectedDriver.motorcycleModel },
                { label: 'License Plate', value: selectedDriver.motorcyclePlate },
                { label: 'Guarantor Name', value: selectedDriver.guarantorName },
                { label: 'Guarantor Phone', value: selectedDriver.guarantorPhone },
                { label: 'Base Station', value: selectedDriver.currentZone },
                { label: 'Registered', value: formatDate(selectedDriver.registeredAt) },
              ].map(item => (
                <div key={item.label} style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 10, padding: '10px 14px', border: `1px solid ${GLASS_BORDER}` }}>
                  <div style={{ color: '#64748B', fontSize: 11, fontWeight: 600, marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{item.label}</div>
                  <div style={{ color: item.valid === false ? DANGER : item.valid === true ? SUCCESS : '#CBD5E1', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>
                    {item.valid === true && <BadgeCheck size={13} />}
                    {item.valid === false && <AlertTriangle size={13} />}
                    {item.value || '—'}
                  </div>
                </div>
              ))}
            </div>
            {!isValidGhanaCard(selectedDriver.ghanaCardNumber) && (
              <div style={{ background: `${DANGER}15`, border: `1px solid ${DANGER}44`, borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: DANGER, fontWeight: 600 }}>
                <AlertTriangle size={16} /> Ghana Card format invalid — expected GHA-XXXXXXXXX-X
              </div>
            )}
            {rejectingId === selectedDriver.id && (
              <div>
                <label style={{ display: 'block', color: '#94A3B8', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Rejection Reason (required)</label>
                <textarea value={rejectionReason} onChange={e => setRejectionReason(e.target.value)} placeholder='e.g. Invalid Ghana Card photo, Unreadable license plate…' rows={3} style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.8)', border: `1px solid ${DANGER}55`, borderRadius: 10, padding: '10px 14px', color: '#F1F5F9', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button onClick={() => handleApprove(selectedDriver)} disabled={processing === selectedDriver.id} style={{ flex: 1, minWidth: 120, background: `${SUCCESS}22`, border: `1px solid ${SUCCESS}55`, borderRadius: 10, padding: '11px 20px', cursor: processing ? 'not-allowed' : 'pointer', color: SUCCESS, fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, opacity: processing ? 0.7 : 1, fontFamily: 'inherit' }}>
                {processing === selectedDriver.id ? <Spinner size={16} color={SUCCESS} /> : <CheckCircle2 size={16} />} Approve Driver
              </button>
              {rejectingId !== selectedDriver.id ? (
                <button onClick={() => setRejectingId(selectedDriver.id)} style={{ flex: 1, minWidth: 120, background: `${DANGER}15`, border: `1px solid ${DANGER}44`, borderRadius: 10, padding: '11px 20px', cursor: 'pointer', color: DANGER, fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, fontFamily: 'inherit' }}>
                  <XCircle size={16} /> Reject Driver
                </button>
              ) : (
                <button onClick={() => handleReject(selectedDriver)} disabled={!rejectionReason.trim() || processing === selectedDriver.id} style={{ flex: 1, minWidth: 120, background: DANGER, border: 'none', borderRadius: 10, padding: '11px 20px', cursor: !rejectionReason.trim() ? 'not-allowed' : 'pointer', color: '#fff', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, opacity: !rejectionReason.trim() ? 0.5 : 1, fontFamily: 'inherit' }}>
                  {processing === selectedDriver.id ? <Spinner size={16} color='#fff' /> : <Ban size={16} />} Confirm Rejection
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB 2 — Live Operations & Fleet Radar
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function LiveOperations(_props: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const PAGE_SIZE = 20;
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [trips, setTrips] = useState<TripOrder[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SOSAlert[]>([]);
  const [tripPage, setTripPage] = useState(0);
  const [tripStatusFilter, setTripStatusFilter] = useState<string>('all');
  const [hasMoreTrips, setHasMoreTrips] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hubStats, setHubStats] = useState<HubStats[]>(() =>
    ASHAIMAN_HUBS.map(h => ({ ...h, activeDrivers: 0, demand: 'Normal' as const, fareMultiplier: 1.0 }))
  );

  // Compute hub stats from real driver + trip data — zero fakes
  const computeHubStats = useCallback(
    (allDrivers: DriverProfile[], allTrips: TripOrder[], prevStats: HubStats[]): HubStats[] => {
      return ASHAIMAN_HUBS.map(hub => {
        const hubKeyword = hub.name.split(' ')[0].toLowerCase();
        // Drivers: approved + online + zone matches hub keyword
        const hubOnlineDrivers = allDrivers.filter(
          dr =>
            dr.status === 'approved' &&
            isDriverOnline(dr) &&
            (dr.currentZone || '').toLowerCase().includes(hubKeyword)
        );
        // Trips: in_progress or requested, pickup or dropoff near hub
        const hubTrips = allTrips.filter(tr => {
          if (tr.status !== 'in_progress' && tr.status !== 'requested') return false;
          const pickup = (tr.pickupLocation?.name || '').toLowerCase();
          const dropoff = (tr.dropoffLocation?.name || '').toLowerCase();
          return pickup.includes(hubKeyword) || dropoff.includes(hubKeyword);
        });
        const tripCount = hubTrips.length;
        const driverCount = hubOnlineDrivers.length;
        const demand: HubStats['demand'] =
          tripCount > 5 ? 'Surge' :
            tripCount > 2 ? 'High' :
              driverCount > 3 ? 'Normal' : 'Low';
        return {
          ...hub,
          // Always real count — 0 if none online at this hub
          activeDrivers: driverCount,
          demand,
          fareMultiplier: prevStats.find(h => h.id === hub.id)?.fareMultiplier ?? 1.0,
        };
      });
    },
    []
  );

  const loadData = useCallback(async (isInitial = false) => {
    if (isInitial) setInitialLoading(true);
    try {
      setErrorMsg(null);
      let allDrivers: DriverProfile[] = [];
      let allTrips: TripOrder[] = [];
      let allAlerts: SOSAlert[] = [];

      if (isSupabaseConfigured && supabase) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        const from = tripPage * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        let tripQuery = supabase
          .from('trips')
          .select('*')
          .order('createdAt', { ascending: false })
          .range(from, to);
        if (tripStatusFilter !== 'all') {
          tripQuery = tripQuery.eq('status', tripStatusFilter);
        }

        const [drRes, trRes, sosRes] = await withTimeout(
          Promise.all([
            supabase.from('drivers').select('*').range(0, 199),
            tripQuery,
            supabase.from('sos_alerts').select('*').order('timestamp', { ascending: false }).range(0, 49),
          ]),
          10_000,
          'Live operations fetch'
        );
        if (drRes.error) throw drRes.error;
        if (trRes.error) throw trRes.error;
        if (sosRes.error) throw sosRes.error;
        allDrivers = (drRes.data ?? []) as DriverProfile[];
        allTrips = (trRes.data ?? []) as TripOrder[];
        allAlerts = (sosRes.data ?? []) as SOSAlert[];
        setHasMoreTrips(allTrips.length === PAGE_SIZE);
      } else {
        // Offline fallback — reads from local storage, NO random data
        allDrivers = await SafMoveAPI.getDrivers();
        const localTrips = await SafMoveAPI.getTrips();
        const filteredLocal = tripStatusFilter === 'all'
          ? localTrips
          : localTrips.filter(t => t.status === tripStatusFilter);
        allTrips = filteredLocal.slice(tripPage * PAGE_SIZE, (tripPage + 1) * PAGE_SIZE);
        setHasMoreTrips(filteredLocal.length > (tripPage + 1) * PAGE_SIZE);
        allAlerts = await SafMoveAPI.getSOSAlerts();
      }

      setDrivers(allDrivers);
      setTrips(allTrips);
      setSosAlerts(allAlerts);
      setHubStats(prev => computeHubStats(allDrivers, allTrips, prev));
    } catch (err: any) {
      console.error('LiveOperations fetch error:', err);
      setErrorMsg(`Could not load live fleet operations: ${err?.message || 'Network or permission error.'}`);
    } finally {
      setInitialLoading(false);
    }
  }, [computeHubStats, tripPage, tripStatusFilter]);

  useEffect(() => {
    loadData(true); // initial load → shows spinner

    // Poll every 10 s silently (no spinner)
    const interval = setInterval(() => loadData(false), 10_000);

    // Realtime subscriptions for instant updates
    if (isSupabaseConfigured && supabase) {
      const ch = supabase
        .channel('admin_fleet_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadData(false))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => loadData(false))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, () => loadData(false))
        .subscribe();
      return () => { clearInterval(interval); supabase?.removeChannel(ch); };
    }

    return () => clearInterval(interval);
  }, [loadData]);

  const loading = initialLoading;

  const approvedDrivers = drivers.filter(d => d.status === 'approved');
  const onlineDrivers = approvedDrivers.filter(isDriverOnline);
  const activeTrips = trips.filter(t => t.status === 'in_progress');
  const activeSosCount = sosAlerts.filter(a => a.status === 'active').length;
  const demandColor = (d: HubStats['demand']) => d === 'Surge' ? DANGER : d === 'High' ? ACCENT : d === 'Normal' ? SUCCESS : '#64748B';

  return (
    <div style={{ paddingBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: 0 }}>Live Operations & Fleet Radar</h2>
        <button onClick={() => loadData(true)} style={{ background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: ACCENT, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => loadData(true)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 24 }}>
        <MetricCard icon={Bike} label='Active Trips' value={loading ? '…' : activeTrips.length} sub='In progress right now' color='#6366F1' />
        <MetricCard icon={Activity} label='Drivers Online' value={loading ? '…' : onlineDrivers.length} sub={`of ${approvedDrivers.length} approved`} color={SUCCESS} />
        <MetricCard icon={Users} label='Fleet Offline' value={loading ? '…' : approvedDrivers.length - onlineDrivers.length} sub='Approved but offline' color='#64748B' />
        <MetricCard icon={AlertTriangle} label='Active SOS' value={loading ? '…' : activeSosCount} sub={activeSosCount > 0 ? 'Immediate attention needed' : 'All clear'} color={activeSosCount > 0 ? DANGER : SUCCESS} />
      </div>

      {/* Hub Demand Monitor (fare-free phase) */}
      <GlassCard style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <Navigation size={18} color={ACCENT} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Ashaiman Station Demand Monitor</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {hubStats.map(hub => (
            <div key={hub.id} style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 12, padding: '14px 16px', border: `1px solid ${hub.color}33` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: hub.color, boxShadow: `0 0 8px ${hub.color}` }} />
                  <span style={{ color: '#F1F5F9', fontWeight: 700, fontSize: 14 }}>{hub.name}</span>
                </div>
                <span style={{ background: `${demandColor(hub.demand)}22`, color: demandColor(hub.demand), border: `1px solid ${demandColor(hub.demand)}44`, borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{hub.demand}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
                <span>{hub.activeDrivers} driver{hub.activeDrivers === 1 ? '' : 's'} online</span>
                <span style={{ color: hub.activeDrivers > 0 ? SUCCESS : '#64748B', fontWeight: 700 }}>
                  {hub.activeDrivers > 0 ? 'Active' : 'Standby'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Active Trip Feed (paginated + status filter) */}
      <GlassCard style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <CircleDot size={18} color={SUCCESS} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Active Trip Feed</h3>
          <select
            aria-label="Filter trips by status"
            value={tripStatusFilter}
            onChange={(e) => { setTripPage(0); setTripStatusFilter(e.target.value); }}
            style={{ marginLeft: 'auto', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 8, padding: '5px 10px', color: '#F1F5F9', fontSize: 12, fontWeight: 600, fontFamily: 'inherit' }}
          >
            <option value='all'>All statuses</option>
            <option value='requested'>Requested</option>
            <option value='accepted'>Accepted</option>
            <option value='arriving'>Arriving</option>
            <option value='in_progress'>In Progress</option>
            <option value='completed'>Completed</option>
            <option value='cancelled'>Cancelled</option>
          </select>
          <span style={{ background: `${SUCCESS}22`, color: SUCCESS, border: `1px solid ${SUCCESS}44`, borderRadius: 20, padding: '2px 10px', fontSize: 12, fontWeight: 700 }}>LIVE</span>
        </div>
        {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spinner /></div>}
        {!loading && !errorMsg && trips.length === 0 && <EmptyState icon={Bike} title='No trips recorded' sub='Active rides will appear here in real-time' />}
        {!loading && trips.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                  {['Trip ID', 'Passenger', 'Route', 'Status', 'Time'].map(h => (
                    <th key={h} style={{ color: '#64748B', fontWeight: 700, textAlign: 'left', padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trips.map(trip => (
                  <tr key={trip.id} style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                    <td style={{ padding: '10px 12px', color: ACCENT, fontWeight: 700, fontFamily: 'monospace' }}>{trip.id}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ color: '#CBD5E1', fontWeight: 600 }}>{trip.userName}</div>
                      <div style={{ fontSize: 11, color: '#64748B' }}>{trip.userPhone}</div>
                    </td>
                    <td style={{ padding: '10px 12px', maxWidth: 240 }}>
                      <div style={{ color: '#94A3B8', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>↑ {trip.pickupLocation?.name || (trip.pickupLocation as any)?.address || '—'}</div>
                      <div style={{ color: '#94A3B8', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>↓ {trip.dropoffLocation?.name || (trip.dropoffLocation as any)?.address || '—'}</div>
                    </td>
                    <td style={{ padding: '10px 12px' }}><StatusBadge status={trip.status} /></td>
                    <td style={{ padding: '10px 12px', color: '#64748B', fontSize: 12 }}>{formatTime(trip.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 12, borderTop: `1px solid ${GLASS_BORDER}`, fontSize: 12, color: '#94A3B8' }}>
          <span>Page {tripPage + 1}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              disabled={tripPage === 0 || loading}
              onClick={() => setTripPage(p => Math.max(0, p - 1))}
              style={{ background: 'rgba(30,41,59,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 8, padding: '5px 12px', color: '#F1F5F9', cursor: tripPage === 0 ? 'not-allowed' : 'pointer', opacity: tripPage === 0 ? 0.45 : 1, fontFamily: 'inherit', fontWeight: 600 }}
            >
              Prev
            </button>
            <button
              type="button"
              disabled={!hasMoreTrips || loading}
              onClick={() => setTripPage(p => p + 1)}
              style={{ background: 'rgba(30,41,59,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 8, padding: '5px 12px', color: '#F1F5F9', cursor: !hasMoreTrips ? 'not-allowed' : 'pointer', opacity: !hasMoreTrips ? 0.45 : 1, fontFamily: 'inherit', fontWeight: 600 }}
            >
              Next
            </button>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB 3 — SOS Emergency & Incident Control
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function SOSControl({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [alerts, setAlerts] = useState<SOSAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const fetchAlerts = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      setErrorMsg(null);
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('sos_alerts')
          .select('*')
          .order('timestamp', { ascending: false });
        if (error) throw error;
        setAlerts((data ?? []) as SOSAlert[]);
        return;
      }
      setAlerts(await SafMoveAPI.getSOSAlerts());
    } catch (err: any) {
      console.error('SOSControl fetch error:', err);
      setErrorMsg(`Could not load SOS incidents: ${err?.message || 'Network or permission error.'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const playChime = useCallback(() => {
    try {
      if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.5);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.6);
    } catch { /* no-op */ }
  }, []);

  useEffect(() => {
    fetchAlerts(true);
    if (!isSupabaseConfigured || !supabase) {
      const interval = setInterval(() => fetchAlerts(false), 5000);
      return () => clearInterval(interval);
    }
    const channel = supabase.channel('admin_sos_alerts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, (payload: any) => {
        fetchAlerts(false);
        if (payload.new?.status === 'active') playChime();
      }).subscribe();
    return () => { supabase?.removeChannel(channel); };
  }, [fetchAlerts, playChime]);

  const handleResolve = async (alert: SOSAlert) => {
    setProcessing(alert.id);
    try {
      await SafMoveAPI.resolveSOS(alert.id, 'Verified and secured by Ashaiman Dispatch Command');
      onToast(`✅ SOS ${alert.id} marked resolved`, 'success');
      await fetchAlerts();
    } catch { onToast('Failed to resolve SOS. Retry.', 'error'); }
    finally { setProcessing(null); }
  };

  const handleSuspendUser = async (alert: SOSAlert) => {
    try {
      const allDrivers = await SafMoveAPI.getDrivers();
      const driver = allDrivers.find((d: DriverProfile) => d.phone === alert.personPhone || d.fullName === alert.personName);
      if (driver) {
        await SafMoveAPI.updateDriverStatus(driver.id, 'suspended', 'Account suspended due to SOS incident');
        onToast(`⛔ ${alert.personName} account suspended`, 'info');
      } else {
        onToast(`⚠️ User flagged for manual review — ${alert.personName}`, 'info');
      }
    } catch { onToast('Failed to suspend user account.', 'error'); }
  };

  const activeAlerts = alerts.filter(a => a.status === 'active');
  const resolvedAlerts = alerts.filter(a => a.status === 'resolved');

  return (
    <div style={{ paddingBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: 0 }}>SOS Emergency & Incident Control</h2>
          <p style={{ color: '#64748B', fontSize: 13, margin: '4px 0 0' }}>
            {activeAlerts.length > 0
              ? <span style={{ color: DANGER, fontWeight: 700 }}>🚨 {activeAlerts.length} ACTIVE EMERGENCY{activeAlerts.length > 1 ? 'S' : ''}</span>
              : 'All clear — no active emergencies'}
          </p>
        </div>
        <button onClick={() => fetchAlerts(true)} style={{ background: `${DANGER}15`, border: `1px solid ${DANGER}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: DANGER, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => fetchAlerts(true)} />}
      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} color={DANGER} /></div>}

      {!loading && !errorMsg && activeAlerts.length === 0 && (
        <GlassCard style={{ padding: 32, marginBottom: 24, textAlign: 'center' }}>
          <ShieldCheck size={44} color={SUCCESS} style={{ margin: '0 auto 12px', display: 'block' }} />
          <div style={{ color: SUCCESS, fontWeight: 800, fontSize: 18, marginBottom: 4 }}>All Clear</div>
          <div style={{ color: '#64748B', fontSize: 14 }}>No active emergencies. Ashaiman operations are safe.</div>
        </GlassCard>
      )}

      {!loading && activeAlerts.map(alert => (
        <div key={alert.id} style={{ background: `${DANGER}08`, border: `2px solid ${DANGER}`, borderRadius: 16, padding: 24, marginBottom: 16, animation: 'pulseBorder 1.5s ease-in-out infinite', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 14, height: 14, borderRadius: '50%', background: DANGER, animation: 'ping 1s ease infinite', boxShadow: `0 0 12px ${DANGER}` }} />
                <span style={{ color: DANGER, fontWeight: 900, fontSize: 18 }}>🚨 ACTIVE SOS — {alert.id}</span>
              </div>
              <span style={{ color: '#64748B', fontSize: 12 }}>{formatTime(alert.timestamp)} · {formatDate(alert.timestamp)}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
              {[
                { label: 'Triggered By', value: `${alert.triggeredBy === 'driver' ? '🛵 Driver' : '👤 Passenger'} · ${alert.personName}` },
                { label: 'Contact', value: alert.personPhone },
                { label: 'Location', value: alert.currentLocationName },
                { label: 'GPS Coords', value: `${alert.lat?.toFixed(4)}, ${alert.lng?.toFixed(4)}` },
                { label: 'Trip ID', value: alert.tripId || '—' },
                { label: 'Police Notified', value: alert.policeNotified ? '✅ Yes' : '⚠️ Pending' },
              ].map(item => (
                <div key={item.label} style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 10, padding: '10px 14px', border: `1px solid ${DANGER}22` }}>
                  <div style={{ color: '#64748B', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 3 }}>{item.label}</div>
                  <div style={{ color: '#F1F5F9', fontWeight: 700, fontSize: 13 }}>{item.value}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button onClick={() => handleResolve(alert)} disabled={processing === alert.id} style={{ background: `${SUCCESS}22`, border: `1px solid ${SUCCESS}55`, borderRadius: 10, padding: '10px 20px', cursor: processing ? 'not-allowed' : 'pointer', color: SUCCESS, fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7, opacity: processing ? 0.7 : 1, fontFamily: 'inherit' }}>
                {processing === alert.id ? <Spinner size={16} color={SUCCESS} /> : <CheckCheck size={16} />} Mark Resolved
              </button>
              <button onClick={() => handleSuspendUser(alert)} style={{ background: '#7C3AED22', border: '1px solid #7C3AED44', borderRadius: 10, padding: '10px 20px', cursor: 'pointer', color: '#A78BFA', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7, fontFamily: 'inherit' }}>
                <Ban size={16} /> Suspend User
              </button>
              <a href={`https://www.google.com/maps?q=${alert.lat},${alert.lng}`} target='_blank' rel='noopener noreferrer' style={{ background: '#3B82F622', border: '1px solid #3B82F644', borderRadius: 10, padding: '10px 20px', cursor: 'pointer', color: '#60A5FA', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7, textDecoration: 'none' }}>
                <MapPin size={16} /> Open GPS
              </a>
            </div>
          </div>
        </div>
      ))}

      {!loading && resolvedAlerts.length > 0 && (
        <GlassCard style={{ padding: 24 }}>
          <h3 style={{ color: '#94A3B8', fontSize: 15, fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} color={SUCCESS} /> Resolved Incidents ({resolvedAlerts.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {resolvedAlerts.slice(0, 8).map(alert => (
              <div key={alert.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'rgba(15,23,42,0.6)', borderRadius: 10, border: `1px solid ${GLASS_BORDER}`, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ color: '#94A3B8', fontWeight: 700, fontSize: 13 }}>{alert.id}</div>
                  <div style={{ color: '#64748B', fontSize: 12 }}>{alert.personName} · {alert.currentLocationName}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 12, color: '#64748B' }}>{formatDate(alert.timestamp)}</span>
                  <StatusBadge status='resolved' />
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB 4 — Financials & MoMo Ledger
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function FinancialsLedger({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [trips, setTrips] = useState<TripOrder[]>([]);
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settled, setSettled] = useState<Set<string>>(() => {
    try { const r = localStorage.getItem('safmove_settled_drivers_v1'); return r ? new Set(JSON.parse(r)) : new Set(); }
    catch { return new Set(); }
  });

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      setErrorMsg(null);
      if (isSupabaseConfigured && supabase) {
        const [trRes, drRes] = await Promise.all([
          supabase.from('trips').select('*'),
          supabase.from('drivers').select('*').eq('status', 'approved'),
        ]);
        if (trRes.error) throw trRes.error;
        if (drRes.error) throw drRes.error;
        setTrips((trRes.data ?? []) as TripOrder[]);
        setDrivers((drRes.data ?? []) as DriverProfile[]);
      } else {
        const [t, d] = await Promise.all([SafMoveAPI.getTrips(), SafMoveAPI.getDrivers()]);
        setTrips(t);
        setDrivers(d.filter((dr: DriverProfile) => dr.status === 'approved'));
      }
    } catch (err: any) {
      console.error('FinancialsLedger fetch error:', err);
      setErrorMsg(`Could not load financial ledger: ${err?.message || 'Network or permission error.'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
    if (!isSupabaseConfigured || !supabase) return;
    const ch = supabase
      .channel('admin_financials_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadData(false))
      .subscribe();
    return () => { supabase?.removeChannel(ch); };
  }, [loadData]);

  const COMMISSION = 0.15;
  const cashTrips = trips.filter(t => t.paymentMethod === 'cash');
  const momoTrips = trips.filter(t => t.paymentMethod === 'momo');
  const cashRevenue = cashTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
  const momoRevenue = momoTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
  const totalRevenue = cashRevenue + momoRevenue;
  const platformCut = totalRevenue * COMMISSION;

  const driverSettlements = drivers.filter(d => d.status === 'approved').map(driver => {
    const driverCashTrips = cashTrips.filter(t => t.driverId === driver.id);
    const earned = driverCashTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
    return { driver, trips: driverCashTrips.length, earned, commission: earned * COMMISSION };
  }).filter(ds => ds.trips > 0).sort((a, b) => b.commission - a.commission);

  const pendingSettlementsTotal = driverSettlements.filter(ds => !settled.has(ds.driver.id)).reduce((s, ds) => s + ds.commission, 0);

  const handleMarkSettled = (driverId: string, driverName: string) => {
    const next = new Set(settled); next.add(driverId); setSettled(next);
    try { localStorage.setItem('safmove_settled_drivers_v1', JSON.stringify(Array.from(next))); } catch { /* no-op */ }
    onToast(`✅ Commission settlement recorded for ${driverName}`, 'success');
  };

  const handleMarkUnsettled = (driverId: string) => {
    const next = new Set(settled); next.delete(driverId); setSettled(next);
    try { localStorage.setItem('safmove_settled_drivers_v1', JSON.stringify(Array.from(next))); } catch { /* no-op */ }
  };

  return (
    <div style={{ paddingBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: 0 }}>Financials & MoMo Reconciliation</h2>
        <button onClick={() => loadData(true)} style={{ background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: ACCENT, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => loadData(true)} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14, marginBottom: 24 }}>
        <MetricCard icon={Wallet} label='Total Revenue' value={formatGHS(totalRevenue)} sub={`${trips.length} total trips`} color={ACCENT} />
        <MetricCard icon={DollarSign} label='Cash Trips' value={formatGHS(cashRevenue)} sub={`${cashTrips.length} cash rides`} color='#F59E0B' />
        <MetricCard icon={CreditCard} label='MTN MoMo / Telecel' value={formatGHS(momoRevenue)} sub={`${momoTrips.length} digital payments`} color='#FACC15' />
        <MetricCard icon={TrendingUp} label='Platform Cut (15%)' value={formatGHS(platformCut)} sub='SafMove commission' color={SUCCESS} />
        <MetricCard icon={Receipt} label='Pending Settlements' value={formatGHS(pendingSettlementsTotal)} sub='Cash commissions owed' color={DANGER} />
      </div>

      <GlassCard style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <BarChart3 size={18} color={ACCENT} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Revenue Split</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {[
            { label: '💵 Cash Trips', value: cashRevenue, color: '#F59E0B' },
            { label: '📱 MTN MoMo / Telecel', value: momoRevenue, color: ACCENT },
          ].map(item => (
            <div key={item.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13, color: '#94A3B8' }}>
                <span>{item.label}</span>
                <span style={{ color: ACCENT, fontWeight: 700 }}>{totalRevenue > 0 ? ((item.value / totalRevenue) * 100).toFixed(0) : 0}%</span>
              </div>
              <div style={{ height: 8, background: 'rgba(30,41,59,0.8)', borderRadius: 100, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${totalRevenue > 0 ? (item.value / totalRevenue) * 100 : 50}%`, background: item.color, borderRadius: 100, transition: 'width 0.5s ease' }} />
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <FileText size={18} color={ACCENT} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Driver Settlement Ledger</h3>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748B' }}>15% commission on cash trips</span>
        </div>

        {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spinner /></div>}
        {!loading && !errorMsg && driverSettlements.length === 0 && <EmptyState icon={Wallet} title='No driver settlements' sub='Cash trip commissions will appear here as drivers complete rides' />}

        {!loading && driverSettlements.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                  {['Driver', 'Cash Trips', 'Total Earned', 'Commission Owed (15%)', 'Status', 'Action'].map(h => (
                    <th key={h} style={{ color: '#64748B', fontWeight: 700, textAlign: 'left', padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {driverSettlements.map(({ driver, trips: tripCount, earned, commission }) => {
                  const isSettled = settled.has(driver.id);
                  return (
                    <tr key={driver.id} style={{ borderBottom: `1px solid ${GLASS_BORDER}`, opacity: isSettled ? 0.65 : 1 }}>
                      <td style={{ padding: '12px 12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 32, height: 32, borderRadius: 8, background: `${ACCENT}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                            {driver.avatarUrl ? <img src={driver.avatarUrl} alt='' style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }} /> : <User size={16} color={ACCENT} />}
                          </div>
                          <div>
                            <div style={{ color: '#CBD5E1', fontWeight: 700 }}>{driver.fullName}</div>
                            <div style={{ color: '#64748B', fontSize: 11 }}>{driver.motorcyclePlate}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '12px 12px', color: '#94A3B8' }}>{tripCount}</td>
                      <td style={{ padding: '12px 12px', color: ACCENT, fontWeight: 700 }}>{formatGHS(earned)}</td>
                      <td style={{ padding: '12px 12px', color: DANGER, fontWeight: 800 }}>{formatGHS(commission)}</td>
                      <td style={{ padding: '12px 12px' }}>
                        {isSettled
                          ? <span style={{ color: SUCCESS, fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><CheckCircle2 size={13} /> Settled</span>
                          : <span style={{ color: '#F59E0B', fontWeight: 700, fontSize: 12 }}>⏳ Pending</span>}
                      </td>
                      <td style={{ padding: '12px 12px' }}>
                        {!isSettled
                          ? <button onClick={() => handleMarkSettled(driver.id, driver.fullName)} style={{ background: `${SUCCESS}22`, border: `1px solid ${SUCCESS}55`, borderRadius: 8, padding: '5px 12px', cursor: 'pointer', color: SUCCESS, fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, fontFamily: 'inherit' }}><CheckCheck size={13} /> Mark Settled</button>
                          : <button onClick={() => handleMarkUnsettled(driver.id)} style={{ background: 'rgba(100,116,139,0.15)', border: '1px solid rgba(100,116,139,0.3)', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', color: '#64748B', fontWeight: 700, fontSize: 12, fontFamily: 'inherit' }}>Undo</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// TAB 5 — User & Driver Directory
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface DirectoryPassenger {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  username?: string | null;
  phone_number?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
}

function UserDriverDirectory({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [directoryView, setDirectoryView] = useState<'drivers' | 'passengers'>('drivers');
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [passengers, setPassengers] = useState<DirectoryPassenger[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'pending' | 'rejected' | 'suspended'>('all');
  const [suspending, setSuspending] = useState<string | null>(null);

  // Edit Passenger modal state
  const [editingPassenger, setEditingPassenger] = useState<DirectoryPassenger | null>(null);
  const [paxForm, setPaxForm] = useState({ full_name: '', username: '', phone_number: '', email: '' });
  const [savingPax, setSavingPax] = useState(false);

  // Edit Driver modal state
  const [editingDriver, setEditingDriver] = useState<DriverProfile | null>(null);
  const [drvForm, setDrvForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    motorcycleModel: '',
    motorcyclePlate: '',
    ghanaCardNumber: '',
    currentZone: '',
    status: 'pending' as DriverProfile['status'],
  });
  const [savingDrv, setSavingDrv] = useState(false);
  const [paxSaveError, setPaxSaveError] = useState<string | null>(null);
  const [msgTarget, setMsgTarget] = useState<{ id: string; role: 'passenger' | 'driver' | 'all'; label: string } | null>(null);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgCategory, setMsgCategory] = useState<'admin' | 'safety' | 'system'>('admin');
  const [sendingMsg, setSendingMsg] = useState(false);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgTarget || !msgTitle.trim() || !msgBody.trim()) return;
    setSendingMsg(true);
    try {
      if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured.');
      const { data: inserted, error } = await supabase
        .from('notifications')
        .insert({
          recipient_id: msgTarget.id,
          recipient_role: msgTarget.role,
          category: msgCategory,
          title: msgTitle.trim(),
          body: msgBody.trim(),
          is_read: false,
        })
        .select('id')
        .single();
      if (error) throw error;
      if (!inserted?.id) throw new Error('Alert was not persisted in Supabase.');
      onToast(`✅ Alert sent to ${msgTarget.label}`, 'success');
      setMsgTarget(null);
      setMsgTitle('');
      setMsgBody('');
    } catch (err: any) {
      onToast(`Failed to send alert: ${err?.message ?? 'unknown error'}`, 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  const loadDirectory = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setErrorMsg(null);
      if (isSupabaseConfigured && supabase) {
        const [drRes, paxRes] = await withTimeout(
          Promise.all([
            supabase.from('drivers').select('*').order('registeredAt', { ascending: false }).range(0, 199),
            supabase.from('profiles').select('*').range(0, 199),
          ]),
          10_000,
          'Directory fetch'
        );
        if (drRes.error) throw drRes.error;
        setDrivers((drRes.data ?? []) as DriverProfile[]);
        if (!paxRes.error && paxRes.data) {
          const rows = [...(paxRes.data as DirectoryPassenger[])].sort((a, b) => {
            const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            return tb - ta;
          });
          setPassengers(rows);
        } else if (paxRes.error) {
          console.warn('[AdminPortal] public.passengers fetch warning:', paxRes.error.message);
          setErrorMsg(`Could not load passengers: ${paxRes.error.message}`);
        }
        return;
      }
      // Offline fallback
      setDrivers(await SafMoveAPI.getDrivers());
      setPassengers([]);
    } catch (err: any) {
      console.error('UserDriverDirectory fetch error:', err);
      setErrorMsg(`Could not load directory: ${err?.message || 'Network or permission error.'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory(false); // show spinner on first load
    if (!isSupabaseConfigured || !supabase) return;
    const channel = supabase
      .channel('admin_directory_v4')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadDirectory(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadDirectory(true))
      .subscribe();
    return () => { supabase?.removeChannel(channel); };
  }, [loadDirectory]);

  const driverEmails = new Set(
    drivers.map(d => (d.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const driverUserIds = new Set(
    drivers.map(d => String((d as any).user_id || d.id || '')).filter(Boolean)
  );

  const openEditPassenger = (pax: DirectoryPassenger) => {
    setPaxSaveError(null);
    setEditingPassenger(pax);
    setPaxForm({
      full_name: pax.full_name || '',
      username: pax.username || '',
      phone_number: pax.phone_number || pax.phone || '',
      email: pax.email || '',
    });
  };

  const handleSavePassenger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPassenger) return;
    setSavingPax(true);
    setPaxSaveError(null);
    try {
      const cleanedUsername = paxForm.username
        .replace(/^@+/, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '');
      const payload = {
        full_name: paxForm.full_name.trim(),
        username: cleanedUsername || null,
        phone_number: paxForm.phone_number.trim() || null,
        email: paxForm.email.trim().toLowerCase() || null,
      };
      if (isSupabaseConfigured && supabase) {
        // Update public.profiles directly (single source of truth behind public.passengers view)
        const { data: updatedRow, error } = await supabase
          .from('profiles')
          .update(payload)
          .eq('id', editingPassenger.id)
          .select('*')
          .maybeSingle();
        if (error) throw error;
        if (!updatedRow) {
          throw new Error('Update matched 0 rows. Check admin RLS UPDATE policy on public.profiles.');
        }
        setPassengers(prev => prev.map(p => (p.id === editingPassenger.id ? { ...p, ...updatedRow } : p)));
      } else {
        setPassengers(prev => prev.map(p => (p.id === editingPassenger.id ? { ...p, ...payload } : p)));
      }
      onToast(`✅ Passenger "${payload.full_name || 'Account'}" updated`, 'success');
      setEditingPassenger(null);
    } catch (err: any) {
      const msg = err?.message ?? 'unknown error';
      setPaxSaveError(msg);
      onToast(`Failed to update passenger: ${msg}`, 'error');
    } finally {
      setSavingPax(false);
    }
  };

  const openEditDriver = (driver: DriverProfile) => {
    setEditingDriver(driver);
    setDrvForm({
      fullName: driver.fullName || '',
      phone: driver.phone || '',
      email: driver.email || '',
      motorcycleModel: driver.motorcycleModel || '',
      motorcyclePlate: driver.motorcyclePlate || '',
      ghanaCardNumber: driver.ghanaCardNumber || '',
      currentZone: driver.currentZone || '',
      status: driver.status || 'pending',
    });
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver) return;
    setSavingDrv(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: drvForm.fullName.trim(),
        phone: drvForm.phone.trim(),
        email: drvForm.email.trim().toLowerCase() || null,
        motorcycleModel: drvForm.motorcycleModel.trim(),
        motorcyclePlate: drvForm.motorcyclePlate.trim().toUpperCase(),
        ghanaCardNumber: drvForm.ghanaCardNumber.trim().toUpperCase(),
        currentZone: drvForm.currentZone.trim(),
        status: drvForm.status,
      };
      if (isSupabaseConfigured && supabase) {
        const { data: updatedRow, error } = await supabase
          .from('drivers')
          .update(payload)
          .eq('id', editingDriver.id)
          .select('*')
          .maybeSingle();
        if (error) throw error;
        if (!updatedRow) {
          throw new Error('Update matched 0 rows. Check admin RLS UPDATE policy on public.drivers.');
        }
        setDrivers(prev => prev.map(d => (d.id === editingDriver.id ? ({ ...d, ...updatedRow } as DriverProfile) : d)));
      } else {
        setDrivers(prev => prev.map(d => (d.id === editingDriver.id ? ({ ...d, ...payload } as DriverProfile) : d)));
      }
      onToast(`✅ Driver "${drvForm.fullName.trim()}" updated`, 'success');
      setEditingDriver(null);
    } catch (err: any) {
      onToast(`Failed to update driver: ${err?.message ?? 'unknown error'}`, 'error');
    } finally {
      setSavingDrv(false);
    }
  };

  const handleSuspend = async (driver: DriverProfile) => {
    setSuspending(driver.id);
    try {
      if (isSupabaseConfigured && supabase) {
        // Update status cleanly without requiring rejection_reason to exist in schema
        let { data: updated, error } = await supabase
          .from('drivers')
          .update({ status: 'suspended', rejection_reason: 'Suspended by admin via portal' })
          .eq('id', driver.id)
          .select('id, status')
          .maybeSingle();

        if (error && (error.message || '').toLowerCase().includes('rejection_reason')) {
          const retry = await supabase
            .from('drivers')
            .update({ status: 'suspended' })
            .eq('id', driver.id)
            .select('id, status')
            .maybeSingle();
          updated = retry.data;
          error = retry.error;
        }

        if (error) throw error;
        if (!updated) {
          throw new Error('Suspend matched 0 rows. Check admin RLS UPDATE policy on public.drivers.');
        }
        // Sync local cache too
        SafMoveAPI.updateDriverStatus(driver.id, 'suspended', 'Suspended by admin').catch(() => { });
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'suspended', 'Suspended by admin');
      }
      setDrivers(prev => prev.map(d => (d.id === driver.id ? { ...d, status: 'suspended' } : d)));
      onToast(`⛔ ${driver.fullName} has been suspended`, 'info');
      await loadDirectory(true);
    } catch (err: any) {
      onToast(`Failed to suspend driver: ${err?.message ?? 'unknown error'}`, 'error');
    } finally { setSuspending(null); }
  };

  const filtered = drivers.filter(d => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    const q = search.toLowerCase();
    return !q || `${d.fullName} ${d.phone} ${d.ghanaCardNumber} ${d.motorcyclePlate} ${d.currentZone}`.toLowerCase().includes(q);
  });

  const filteredPassengers = passengers.filter(p => {
    const q = search.toLowerCase();
    return !q || `${p.full_name || ''} ${p.username || ''} ${p.phone_number || p.phone || ''} ${p.email || ''}`.toLowerCase().includes(q);
  });

  const counts = {
    all: drivers.length,
    approved: drivers.filter(d => d.status === 'approved').length,
    pending: drivers.filter(d => d.status === 'pending').length,
    rejected: drivers.filter(d => d.status === 'rejected').length,
    suspended: drivers.filter(d => d.status === 'suspended').length,
  };

  return (
    <div style={{ paddingBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: 0 }}>User & Driver Directory</h2>
          <p style={{ color: '#64748B', fontSize: 13, margin: '4px 0 0' }}>
            {drivers.length} registered driver{drivers.length === 1 ? '' : 's'} · {passengers.length} passenger{passengers.length === 1 ? '' : 's'} in the Ashaiman network
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} color='#64748B' style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={directoryView === 'drivers' ? 'Search by name, phone, plate…' : 'Search passengers…'} style={{ background: 'rgba(30,41,59,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '8px 12px 8px 34px', color: '#F1F5F9', fontSize: 13, outline: 'none', width: 240 }} />
          </div>
          <button
            type="button"
            onClick={() => {
              setMsgTarget({ id: 'all', role: 'all', label: 'All Drivers & Passengers' });
              setMsgTitle('');
              setMsgBody('');
              setMsgCategory('admin');
            }}
            style={{ background: 'rgba(56,189,248,0.16)', border: '1px solid rgba(56,189,248,0.40)', borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: '#38BDF8', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, fontFamily: 'inherit' }}
          >
            <Bell size={14} /> Broadcast Alert
          </button>
          <button onClick={() => loadDirectory(false)} style={{ background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: ACCENT, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => loadDirectory(false)} />}

      {/* Drivers / Passengers toggle */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {([
          { id: 'drivers' as const, label: `Drivers (${drivers.length})` },
          { id: 'passengers' as const, label: `Passengers (${passengers.length})` },
        ]).map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => setDirectoryView(item.id)}
            style={{
              background: directoryView === item.id ? `${ACCENT}22` : 'rgba(30,41,59,0.6)',
              border: directoryView === item.id ? `1px solid ${ACCENT}66` : `1px solid ${GLASS_BORDER}`,
              borderRadius: 10,
              padding: '8px 16px',
              cursor: 'pointer',
              color: directoryView === item.id ? ACCENT : '#94A3B8',
              fontWeight: 800,
              fontSize: 13,
              fontFamily: 'inherit',
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {directoryView === 'drivers' && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          {(['all', 'approved', 'pending', 'rejected', 'suspended'] as const).map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{ background: statusFilter === s ? `${getStatusColor(s === 'all' ? 'accepted' : s)}22` : 'rgba(30,41,59,0.6)', border: statusFilter === s ? `1px solid ${getStatusColor(s === 'all' ? 'accepted' : s)}55` : `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '7px 14px', cursor: 'pointer', color: statusFilter === s ? getStatusColor(s === 'all' ? 'accepted' : s) : '#94A3B8', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
              <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.7 }}>({counts[s]})</span>
            </button>
          ))}
        </div>
      )}

      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} /></div>}

      {directoryView === 'passengers' && !loading && !errorMsg && filteredPassengers.length === 0 && (
        <EmptyState icon={Users} title='No passengers registered yet' sub='New passenger sign-ups appear here automatically in real-time' />
      )}

      {directoryView === 'passengers' && !loading && filteredPassengers.length > 0 && (
        <GlassCard>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                  {['Passenger', 'Username', 'Phone', 'Email', 'Joined', 'Actions'].map(h => (
                    <th key={h} style={{ color: '#64748B', fontWeight: 700, textAlign: 'left', padding: '12px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredPassengers.map(pax => {
                  const alsoDriver =
                    (pax.email && driverEmails.has(pax.email.trim().toLowerCase())) ||
                    (pax.user_id && driverUserIds.has(String(pax.user_id)));
                  return (
                    <tr key={pax.id} style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 34, height: 34, borderRadius: 10, background: `${SUCCESS}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: `1px solid ${SUCCESS}33`, flexShrink: 0 }}>
                            {pax.avatar_url ? <img src={pax.avatar_url} alt='' style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={16} color={SUCCESS} />}
                          </div>
                          <div>
                            <div style={{ color: '#F1F5F9', fontWeight: 700 }}>{pax.full_name || 'Passenger'}</div>
                            {alsoDriver && (
                              <span style={{ display: 'inline-block', marginTop: 2, fontSize: 10, fontWeight: 700, color: ACCENT, background: `${ACCENT}18`, border: `1px solid ${ACCENT}44`, borderRadius: 6, padding: '1px 6px' }}>
                                Also Driver
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', color: ACCENT, fontWeight: 600 }}>{pax.username ? `@${pax.username}` : '—'}</td>
                      <td style={{ padding: '12px 14px', color: '#CBD5E1' }}>{pax.phone_number || pax.phone || '—'}</td>
                      <td style={{ padding: '12px 14px', color: '#94A3B8' }}>{pax.email || '—'}</td>
                      <td style={{ padding: '12px 14px', color: '#64748B', fontSize: 12 }}>{pax.created_at ? formatDate(pax.created_at) : '—'}</td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => openEditPassenger(pax)}
                            style={{ background: `${ACCENT}18`, border: `1px solid ${ACCENT}44`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', color: ACCENT, fontWeight: 700, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMsgTarget({ id: String(pax.user_id || pax.id), role: 'passenger', label: pax.full_name || pax.email || 'Passenger' });
                              setMsgTitle('');
                              setMsgBody('');
                              setMsgCategory('admin');
                            }}
                            style={{ background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 8, padding: '5px 10px', cursor: 'pointer', color: '#38BDF8', fontWeight: 700, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}
                          >
                            <Bell size={12} /> Alert
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {directoryView === 'drivers' && !loading && !errorMsg && filtered.length === 0 && <EmptyState icon={Users} title='No drivers found' sub='Try adjusting your search or filter' />}

      {directoryView === 'drivers' && !loading && filtered.length > 0 && (
        <GlassCard>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                  {['Driver', 'Contact', 'Vehicle', 'Ghana Card', 'Base Station', 'Status', 'Rating / Trips', 'Actions'].map(h => (
                    <th key={h} style={{ color: '#64748B', fontWeight: 700, textAlign: 'left', padding: '12px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(driver => (
                  <tr key={driver.id} style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 38, height: 38, borderRadius: 10, background: `${ACCENT}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', border: `1px solid ${ACCENT}33`, flexShrink: 0 }}>
                          {driver.avatarUrl ? <img src={driver.avatarUrl} alt='' style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={18} color={ACCENT} />}
                        </div>
                        <div>
                          <div style={{ color: '#F1F5F9', fontWeight: 700 }}>{driver.fullName}</div>
                          <div style={{ color: isDriverOnline(driver) ? SUCCESS : '#64748B', fontSize: 11, fontWeight: isDriverOnline(driver) ? 700 : 500, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: isDriverOnline(driver) ? SUCCESS : '#475569', display: 'inline-block' }} />
                            {isDriverOnline(driver) ? 'Online' : 'Offline'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ color: '#94A3B8', fontSize: 12 }}>{driver.phone}</div>
                      <div style={{ color: '#64748B', fontSize: 11 }}>{driver.email || '—'}</div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ color: '#CBD5E1', fontWeight: 600, fontSize: 12 }}>{driver.motorcycleModel}</div>
                      <div style={{ color: ACCENT, fontWeight: 700, fontSize: 11 }}>{driver.motorcyclePlate}</div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ color: isValidGhanaCard(driver.ghanaCardNumber) ? SUCCESS : DANGER, fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isValidGhanaCard(driver.ghanaCardNumber) ? <BadgeCheck size={12} /> : <AlertTriangle size={12} />}
                        {driver.ghanaCardNumber || '—'}
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#94A3B8', fontSize: 12, maxWidth: 120 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <MapPin size={11} color='#64748B' />
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{driver.currentZone || 'Ashaiman'}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}><StatusBadge status={driver.status} /></td>
                    <td style={{ padding: '12px 14px', color: '#94A3B8', fontSize: 12 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Star size={11} color={ACCENT} />{driver.rating?.toFixed(1)} · {driver.totalTrips} trips
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => openEditDriver(driver)}
                          style={{ background: `${ACCENT}18`, border: `1px solid ${ACCENT}44`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', color: ACCENT, fontWeight: 700, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}
                        >
                          <Pencil size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMsgTarget({ id: String((driver as any).user_id || driver.id), role: 'driver', label: driver.fullName || 'Driver' });
                            setMsgTitle('');
                            setMsgBody('');
                            setMsgCategory('admin');
                          }}
                          style={{ background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 8, padding: '5px 10px', cursor: 'pointer', color: '#38BDF8', fontWeight: 700, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}
                        >
                          <Bell size={12} /> Alert
                        </button>
                        {driver.status !== 'suspended' && driver.status !== 'rejected' && (
                          <button onClick={() => handleSuspend(driver)} disabled={suspending === driver.id} style={{ background: `${DANGER}15`, border: `1px solid ${DANGER}33`, borderRadius: 8, padding: '5px 10px', cursor: suspending ? 'not-allowed' : 'pointer', color: DANGER, fontWeight: 700, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, opacity: suspending === driver.id ? 0.6 : 1, fontFamily: 'inherit' }}>
                            {suspending === driver.id ? <Spinner size={12} color={DANGER} /> : <Ban size={12} />} Suspend
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {/* Send Message / Broadcast Alert Modal */}
      <Modal open={!!msgTarget} onClose={() => setMsgTarget(null)} title={msgTarget ? `Send Alert · ${msgTarget.label}` : 'Send Alert'}>
        {msgTarget && (
          <form onSubmit={handleSendNotification} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Category
              </label>
              <select
                value={msgCategory}
                onChange={e => setMsgCategory(e.target.value as 'admin' | 'safety' | 'system')}
                style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 14px', color: '#F1F5F9', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
              >
                <option value='admin'>Admin Message</option>
                <option value='safety'>Safety Alert</option>
                <option value='system'>System Notice</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Title
              </label>
              <input
                type='text'
                required
                placeholder='e.g. Service update for Tulaku Junction'
                value={msgTitle}
                onChange={e => setMsgTitle(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 14px', color: '#F1F5F9', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Message
              </label>
              <textarea
                rows={4}
                required
                placeholder='Write the message to deliver in real time…'
                value={msgBody}
                onChange={e => setMsgBody(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 14px', color: '#F1F5F9', fontSize: 13, outline: 'none', resize: 'vertical', fontFamily: 'inherit' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button type='button' onClick={() => setMsgTarget(null)} style={{ flex: 1, background: 'rgba(100,116,139,0.15)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '11px', color: '#CBD5E1', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                Cancel
              </button>
              <button type='submit' disabled={sendingMsg} style={{ flex: 1, background: '#38BDF8', border: 'none', borderRadius: 10, padding: '11px', color: '#0F172A', fontWeight: 800, cursor: sendingMsg ? 'not-allowed' : 'pointer', opacity: sendingMsg ? 0.7 : 1, fontFamily: 'inherit' }}>
                {sendingMsg ? 'Sending…' : 'Send Alert'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Passenger Modal */}
      <Modal open={!!editingPassenger} onClose={() => { setEditingPassenger(null); setPaxSaveError(null); }} title='Edit Passenger'>
        {editingPassenger && (
          <form onSubmit={handleSavePassenger} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {paxSaveError && (
              <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 10, padding: '10px 12px', color: '#FCA5A5', fontSize: 12, fontWeight: 600 }}>
                {paxSaveError}
              </div>
            )}
            {[
              { label: 'Full Name', key: 'full_name' as const, type: 'text', placeholder: 'e.g. Aba Tetteh', required: true },
              { label: 'Username', key: 'username' as const, type: 'text', placeholder: 'e.g. aba_tetteh', required: false },
              { label: 'Phone Number', key: 'phone_number' as const, type: 'tel', placeholder: '+233 24 000 0000', required: false },
              { label: 'Email', key: 'email' as const, type: 'email', placeholder: 'passenger@email.com', required: false },
            ].map(field => (
              <div key={field.key}>
                <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {field.label}
                </label>
                <input
                  type={field.type}
                  required={field.required}
                  placeholder={field.placeholder}
                  value={paxForm[field.key]}
                  onChange={e => setPaxForm(prev => ({ ...prev, [field.key]: e.target.value }))}
                  style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 14px', color: '#F1F5F9', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
            ))}
            <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
              <button type="button" onClick={() => setEditingPassenger(null)} style={{ flex: 1, background: 'rgba(100,116,139,0.15)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '11px', color: '#CBD5E1', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                Cancel
              </button>
              <button type="submit" disabled={savingPax} style={{ flex: 1, background: ACCENT, border: 'none', borderRadius: 10, padding: '11px', color: '#0F172A', fontWeight: 800, cursor: savingPax ? 'not-allowed' : 'pointer', opacity: savingPax ? 0.7 : 1, fontFamily: 'inherit' }}>
                {savingPax ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Driver Modal */}
      <Modal open={!!editingDriver} onClose={() => setEditingDriver(null)} title='Edit Driver'>
        {editingDriver && (
          <form onSubmit={handleSaveDriver} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {[
              { label: 'Full Name', key: 'fullName' as const, type: 'text', required: true },
              { label: 'Phone', key: 'phone' as const, type: 'tel', required: false },
              { label: 'Email', key: 'email' as const, type: 'email', required: false },
              { label: 'Vehicle Model', key: 'motorcycleModel' as const, type: 'text', required: false },
              { label: 'Plate Number', key: 'motorcyclePlate' as const, type: 'text', required: false },
              { label: 'Ghana Card', key: 'ghanaCardNumber' as const, type: 'text', required: false },
              { label: 'Base Station', key: 'currentZone' as const, type: 'text', required: false },
            ].map(field => (
              <div key={field.key}>
                <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {field.label}
                </label>
                <input
                  type={field.type}
                  required={field.required}
                  value={drvForm[field.key]}
                  onChange={e => setDrvForm(prev => ({ ...prev, [field.key]: e.target.value }))}
                  style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 12px', color: '#F1F5F9', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
            ))}
            <div>
              <label style={{ display: 'block', color: '#94A3B8', fontSize: 11, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Status
              </label>
              <select
                value={drvForm.status}
                onChange={e => setDrvForm(prev => ({ ...prev, status: e.target.value as DriverProfile['status'] }))}
                style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.85)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '10px 12px', color: '#F1F5F9', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
              >
                <option value='pending'>Pending</option>
                <option value='approved'>Approved</option>
                <option value='rejected'>Rejected</option>
                <option value='suspended'>Suspended</option>
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, marginTop: 6 }}>
              <button type="button" onClick={() => setEditingDriver(null)} style={{ flex: 1, background: 'rgba(100,116,139,0.15)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '11px', color: '#CBD5E1', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                Cancel
              </button>
              <button type="submit" disabled={savingDrv} style={{ flex: 1, background: ACCENT, border: 'none', borderRadius: 10, padding: '11px', color: '#0F172A', fontWeight: 800, cursor: savingDrv ? 'not-allowed' : 'pointer', opacity: savingDrv ? 0.7 : 1, fontFamily: 'inherit' }}>
                {savingDrv ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AUTH GUARD — checks public.profiles → is_admin
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function FinancialsComingSoon() {
  return (
    <div style={{ paddingBottom: 32 }}>
      <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: '0 0 20px' }}>Financials & MoMo</h2>
      <GlassCard style={{ padding: '56px 28px', textAlign: 'center', maxWidth: 560 }}>
        <div style={{ width: 64, height: 64, borderRadius: 18, background: `${ACCENT}18`, border: `1px solid ${ACCENT}44`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
          <DollarSign size={28} color={ACCENT} />
        </div>
        <div style={{ display: 'inline-block', background: `${ACCENT}20`, color: ACCENT, border: `1px solid ${ACCENT}44`, borderRadius: 20, padding: '3px 12px', fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 12 }}>
          Coming Soon
        </div>
        <h3 style={{ color: '#F1F5F9', fontSize: 20, fontWeight: 800, margin: '0 0 8px' }}>
          Fare & MoMo Settlement Tools Are Paused
        </h3>
        <p style={{ color: '#94A3B8', fontSize: 14, lineHeight: 1.6, margin: 0 }}>
          SafMove is currently operating in its fare-free pilot phase focused on verified rider onboarding, live GPS dispatch, and SOS safety oversight across Ashaiman.
        </p>
      </GlassCard>
    </div>
  );
}

async function checkIsAdminDetail(): Promise<{ ok: boolean; reason?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, reason: 'Supabase is not configured.' };
  }
  try {
    const { data: { user }, error: userErr } = await withTimeout(
      supabase.auth.getUser(),
      6_000,
      'Admin session check'
    );
    if (userErr || !user) return { ok: false };
    const { data, error } = await withTimeout(
      supabase.from('profiles').select('is_admin').eq('id', user.id).maybeSingle(),
      6_000,
      'Admin profile check'
    );
    if (error) {
      return { ok: false, reason: `Admin check error: ${error.message}` };
    }
    if (!data) {
      return {
        ok: false,
        reason: `No row found in public.profiles for user ID ${user.id}. Insert one with is_admin = true in Supabase SQL Editor.`,
      };
    }
    if (data.is_admin !== true) {
      return {
        ok: false,
        reason: `Account is signed in, but profiles.is_admin is ${String(data.is_admin)} (must be true).`,
      };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, reason: err?.message || 'Admin check failed.' };
  }
}

async function checkIsAdmin(): Promise<boolean> {
  const res = await checkIsAdminDetail();
  return res.ok;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MAIN ADMIN PORTAL COMPONENT
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface AdminPortalPageProps {
  onBackToHome?: () => void;
  onSwitchToUser?: () => void;
  drivers?: DriverProfile[];
  trips?: TripOrder[];
  onApproveDriver?: (driverId: string) => Promise<void> | void;
  onRejectDriver?: (driverId: string, reason?: string) => Promise<void> | void;
}

export const AdminPortal: React.FC<AdminPortalPageProps> = ({ onBackToHome }) => {
  type AuthState = 'checking' | 'passcode_required' | 'authenticated';

  const [authState, setAuthState] = useState<AuthState>('checking');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('verifications');
  const [clock, setClock] = useState(new Date());
  const [pendingCount, setPendingCount] = useState(0);
  const [sosCount, setSosCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const [newPassengerCount, setNewPassengerCount] = useState(0);
  const knownPassengerIdsRef = useRef<Set<string> | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Real Supabase Auth + profiles.is_admin guard (no hardcoded passcodes)
  useEffect(() => {
    let cancelled = false;
    checkIsAdmin().then(isAdmin => {
      if (cancelled) return;
      setAuthState(isAdmin ? 'authenticated' : 'passcode_required');
    });
    return () => { cancelled = true; };
  }, []);

  // Live clock
  useEffect(() => { const tick = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(tick); }, []);

  // Badge counts + real-time / polled new-passenger notifications
  useEffect(() => {
    if (authState !== 'authenticated') return;

    const notifyPassenger = (row: any) => {
      if (!row || row.is_admin === true) return;
      const id = String(row.id || '');
      if (!id) return;
      if (knownPassengerIdsRef.current && knownPassengerIdsRef.current.has(id)) return;
      if (!knownPassengerIdsRef.current) knownPassengerIdsRef.current = new Set();
      knownPassengerIdsRef.current.add(id);
      const paxName = row.full_name || row.username || row.email || 'New passenger';
      showToast(`👤 New passenger registered: ${paxName}`, 'info');
      setNewPassengerCount(c => c + 1);
    };

    const update = async () => {
      const [d, s] = await Promise.all([SafMoveAPI.getDrivers(), SafMoveAPI.getSOSAlerts()]);
      setPendingCount(d.filter((dr: DriverProfile) => dr.status === 'pending').length);
      setSosCount(s.filter((a: SOSAlert) => a.status === 'active').length);
      setOnlineCount(d.filter((dr: DriverProfile) => isDriverOnline(dr) && dr.status === 'approved').length);

      // Also poll public.passengers so new passenger alerts work even if Realtime isn't enabled
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: paxRows, error } = await supabase
            .from('passengers')
            .select('id, user_id, full_name, username, email');
          if (!error && paxRows) {
            if (knownPassengerIdsRef.current === null) {
              // Seed initial set on first load without spamming toasts
              knownPassengerIdsRef.current = new Set(paxRows.map((p: any) => String(p.id)));
            } else {
              paxRows.forEach((p: any) => {
                if (!knownPassengerIdsRef.current!.has(String(p.id))) {
                  notifyPassenger(p);
                }
              });
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }
    };
    update();
    const interval = setInterval(update, 10000);
    if (isSupabaseConfigured && supabase) {
      const ch = supabase.channel('admin_topbar_badges')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, update)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, update)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profiles' }, (payload: any) => {
          notifyPassenger(payload.new);
        })
        .subscribe();
      return () => { supabase?.removeChannel(ch); clearInterval(interval); };
    }
    return () => clearInterval(interval);
  }, [authState, showToast]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      setAuthError('Supabase is not configured. Check your .env file.');
      return;
    }
    const email = adminEmail.trim();
    if (!email || !adminPassword) {
      setAuthError('Enter both admin email and password.');
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const { error } = await withTimeout(
        supabase.auth.signInWithPassword({ email, password: adminPassword }),
        10_000,
        'Admin sign-in'
      );
      if (error) throw error;

      const result = await checkIsAdminDetail();
      if (!result.ok) {
        await supabase.auth.signOut().catch(() => { });
        setAuthError(
          result.reason ||
          'This account does not have admin privileges (profiles.is_admin must be TRUE).'
        );
        return;
      }

      setAuthState('authenticated');
      setAdminPassword('');
    } catch (err: any) {
      setAuthError(err?.message || 'Sign-in failed. Verify credentials and network.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
      if (supabase) {
        await supabase.auth.signOut().catch(() => { });
      }
      sessionStorage.removeItem('safmove_admin_page_auth');
      setAuthState('passcode_required');
      setAdminPassword('');
      setAuthError(null);
    };

    // Global CSS
    const globalCSS = `
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800;900&display=swap');
    * { box-sizing: border-box; }
    @keyframes spin        { to { transform: rotate(360deg); } }
    @keyframes ping        { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(1.5); } }
    @keyframes slideUp     { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes pulseBorder { 0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0.5); } 50% { box-shadow: 0 0 0 10px rgba(239,68,68,0); } }
    @keyframes breathe     { 0%, 100% { opacity: 0.8; } 50% { opacity: 1; } }
    ::-webkit-scrollbar       { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: rgba(15,23,42,0.5); border-radius: 100px; }
    ::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.2); border-radius: 100px; }
    ::-webkit-scrollbar-thumb:hover { background: rgba(148,163,184,0.4); }
  `;

    // Loading
    if (authState === 'checking') {
      return (
        <div style={{ minHeight: '100vh', background: BG_DARK, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
          <style>{globalCSS}</style>
          <Spinner size={40} />
          <div style={{ color: '#64748B', fontSize: 14, fontWeight: 600 }}>Verifying admin credentials…</div>
        </div>
      );
    }

    // Login screen (real Supabase Auth gated by profiles.is_admin = TRUE)
    if (authState === 'passcode_required') {
      return (
        <div style={{ minHeight: '100vh', background: `linear-gradient(160deg, #020617 0%, ${BG_DARK} 50%, #020617 100%)`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
          <style>{globalCSS}</style>
          <GlassCard style={{ width: '100%', maxWidth: 420, padding: 36, textAlign: 'center' }}>
            <div style={{ width: 64, height: 64, borderRadius: 18, background: `${ACCENT}22`, border: `2px solid ${ACCENT}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
              <Lock size={28} color={ACCENT} />
            </div>
            <div style={{ color: ACCENT, fontWeight: 900, fontSize: 22, marginBottom: 4 }}>SafMove Dispatch</div>
            <div style={{ color: '#64748B', fontSize: 13, marginBottom: 24 }}>Ashaiman Operations Admin Sign-In</div>
            <form onSubmit={handleAdminLogin} style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', color: '#94A3B8', fontSize: 12, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Admin Email</label>
                <input
                  type='email'
                  value={adminEmail}
                  onChange={e => setAdminEmail(e.target.value)}
                  placeholder='admin@safmove.gh'
                  autoFocus
                  required
                  style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 12, padding: '12px 16px', color: '#F1F5F9', fontSize: 14, outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', color: '#94A3B8', fontSize: 12, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Password</label>
                <input
                  type='password'
                  value={adminPassword}
                  onChange={e => setAdminPassword(e.target.value)}
                  placeholder='Enter password…'
                  required
                  style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.8)', border: `1px solid ${authError ? DANGER : GLASS_BORDER}`, borderRadius: 12, padding: '12px 16px', color: '#F1F5F9', fontSize: 14, outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
              {authError && (
                <div style={{ color: '#FCA5A5', fontSize: 12, fontWeight: 600, background: `${DANGER}14`, padding: '10px 12px', borderRadius: 8, border: `1px solid ${DANGER}44`, lineHeight: 1.4 }}>
                  {authError}
                </div>
              )}
              <button
                type='submit'
                disabled={signingIn}
                style={{ width: '100%', marginTop: 4, background: ACCENT, border: 'none', borderRadius: 12, padding: '13px', cursor: signingIn ? 'not-allowed' : 'pointer', color: '#0F172A', fontWeight: 900, fontSize: 15, fontFamily: 'inherit', opacity: signingIn ? 0.7 : 1 }}
              >
                {signingIn ? 'Verifying Admin…' : 'Sign In to Admin Portal'}
              </button>
            </form>
            <p style={{ marginTop: 14, color: '#475569', fontSize: 11, lineHeight: 1.4 }}>
              Requires a Supabase Auth account with <code style={{ color: '#94A3B8' }}>profiles.is_admin = true</code>.
            </p>
            {onBackToHome && <button onClick={onBackToHome} style={{ marginTop: 10, background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>← Back to SafMove</button>}
          </GlassCard>
        </div>
      );
    }

    // Tab config
    const TABS: { id: AdminTab; label: string; icon: React.ElementType; badge?: number; tag?: string }[] = [
      { id: 'verifications', label: 'Driver Verification', icon: ClipboardList, badge: pendingCount },
      { id: 'fleet', label: 'Live Operations', icon: Bike },
      { id: 'safety', label: 'SOS & Incidents', icon: AlertTriangle, badge: sosCount },
      { id: 'directory', label: 'User & Driver Directory', icon: Users, badge: newPassengerCount },
    ];

    const currentTabLabel = TABS.find(t => t.id === activeTab)?.label || 'Admin Portal';

    // Authenticated admin portal
    return (
      <div style={{ minHeight: '100vh', background: BG_DARK, fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif", display: 'flex', flexDirection: 'column' }}>
        <style>{globalCSS}</style>

        {/* ── TOP BAR ─────────────────────────────────────────────────────────── */}
        <div style={{ background: 'rgba(15,23,42,0.97)', borderBottom: `1px solid ${GLASS_BORDER}`, backdropFilter: 'blur(20px)', padding: '0 24px', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 100, flexShrink: 0, gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: `${ACCENT}22`, border: `1px solid ${ACCENT}44`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShieldCheck size={18} color={ACCENT} />
            </div>
            <div>
              <div style={{ fontWeight: 900, fontSize: 14, color: '#F1F5F9', lineHeight: 1 }}>SafMove Admin</div>
              <div style={{ fontSize: 10, color: '#64748B', fontWeight: 600, letterSpacing: '0.05em' }}>ASHAIMAN COMMAND CENTER</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: isSupabaseConfigured ? `${SUCCESS}15` : 'rgba(100,116,139,0.1)', border: `1px solid ${isSupabaseConfigured ? SUCCESS : '#64748B'}33`, borderRadius: 20, padding: '4px 10px' }}>
              {isSupabaseConfigured ? <Wifi size={12} color={SUCCESS} /> : <WifiOff size={12} color='#64748B' />}
              <span style={{ fontSize: 11, fontWeight: 700, color: isSupabaseConfigured ? SUCCESS : '#64748B' }}>{isSupabaseConfigured ? 'Live' : 'Offline'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#94A3B8', fontWeight: 600 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: SUCCESS, display: 'inline-block', animation: 'breathe 2s ease infinite' }} />
              {onlineCount} online
            </div>
            {sosCount > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: `${DANGER}22`, border: `1px solid ${DANGER}55`, borderRadius: 20, padding: '4px 10px', animation: 'pulseBorder 1.2s ease infinite' }}>
                <AlertTriangle size={12} color={DANGER} />
                <span style={{ fontSize: 11, fontWeight: 800, color: DANGER }}>{sosCount} SOS</span>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#64748B', fontSize: 12, fontWeight: 700, fontFamily: 'monospace' }}>
              <Clock size={12} />
              {clock.toLocaleTimeString('en-GH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <button onClick={handleLogout} style={{ background: 'rgba(100,116,139,0.1)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', color: '#64748B', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, fontFamily: 'inherit' }}>
              <LogOut size={13} /> Logout
            </button>
          </div>
        </div>

        {/* ── BODY ──────────────────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* Sidebar */}
          <nav style={{ width: 240, flexShrink: 0, background: 'rgba(15,23,42,0.97)', borderRight: `1px solid ${GLASS_BORDER}`, padding: '20px 12px', display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
            <div style={{ fontSize: 10, color: '#475569', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', padding: '0 8px', marginBottom: 8 }}>Navigation</div>
            {TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const hasBadge = (tab.badge ?? 0) > 0;
              return (
                <button key={tab.id} onClick={() => { setActiveTab(tab.id); if (tab.id === 'directory') setNewPassengerCount(0); }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: 'none', background: isActive ? `${ACCENT}18` : 'transparent', color: isActive ? ACCENT : '#94A3B8', fontWeight: isActive ? 800 : 600, fontSize: 13, width: '100%', textAlign: 'left', transition: 'all 0.15s ease', borderLeft: isActive ? `3px solid ${ACCENT}` : '3px solid transparent', fontFamily: 'inherit' }}>
                  <Icon size={16} />
                  <span style={{ flex: 1 }}>{tab.label}</span>
                  {hasBadge && <span style={{ background: tab.id === 'safety' ? DANGER : ACCENT, color: tab.id === 'safety' ? '#fff' : '#0F172A', borderRadius: 20, padding: '1px 7px', fontSize: 11, fontWeight: 800 }}>{tab.badge}</span>}
                </button>
              );
            })}
            {onBackToHome && (
              <div style={{ marginTop: 'auto', paddingTop: 16 }}>
                <button onClick={onBackToHome} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderRadius: 10, cursor: 'pointer', border: 'none', background: 'transparent', color: '#475569', fontWeight: 600, fontSize: 12, width: '100%', fontFamily: 'inherit' }}>
                  <ArrowUpRight size={14} /> Back to SafMove
                </button>
              </div>
            )}
          </nav>

          {/* Main Content */}
          <main style={{ flex: 1, overflowY: 'auto', padding: '28px 28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#475569', marginBottom: 22 }}>
              <ShieldCheck size={13} color='#475569' />
              Admin Portal
              <ChevronRight size={12} />
              <span style={{ color: ACCENT, fontWeight: 700 }}>{currentTabLabel}</span>
            </div>

            {activeTab === 'verifications' && <DriverVerificationQueue onToast={showToast} />}
            {activeTab === 'fleet' && <LiveOperations onToast={showToast} />}
            {activeTab === 'safety' && <SOSControl onToast={showToast} />}
            {activeTab === 'financials' && <FinancialsComingSoon />}
            {activeTab === 'directory' && <UserDriverDirectory onToast={showToast} />}
          </main>
        </div>

        {toast && <Toast msg={toast.msg} type={toast.type} />}
      </div>
    );
  };

  export default AdminPortal;
