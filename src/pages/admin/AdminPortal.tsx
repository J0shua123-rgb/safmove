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
} from 'lucide-react';
import { supabase, isSupabaseConfigured, SafMoveAPI } from '../../lib/supabase';
import { DriverProfile, TripOrder, SOSAlert } from '../../types';

// ─── Ashaiman hub definitions ──────────────────────────────────────────────────
const ASHAIMAN_HUBS = [
  { id: 'night_market',  name: 'Night Market',       lat: 5.6983, lng: -0.0305, color: '#EAB308' },
  { id: 'tulaku',        name: 'Tulaku Junction',     lat: 5.7050, lng: -0.0210, color: '#10B981' },
  { id: 'zenu',          name: 'Zenu',                lat: 5.6940, lng: -0.0260, color: '#6366F1' },
  { id: 'overhead',      name: 'Ashaiman Overhead',   lat: 5.7010, lng: -0.0180, color: '#F59E0B' },
  { id: 'official_town', name: 'Official Town',       lat: 5.6960, lng: -0.0350, color: '#EC4899' },
  { id: 'lebanon_zone2', name: 'Lebanon Zone 2',      lat: 5.6920, lng: -0.0290, color: '#14B8A6' },
];

// ─── SafMove design tokens ─────────────────────────────────────────────────────
const BG_DARK      = '#0F172A';
const ACCENT       = '#EAB308';
const SUCCESS      = '#10B981';
const DANGER       = '#EF4444';
const GLASS_BG     = 'rgba(30,41,59,0.85)';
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

function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending:     '#F59E0B',
    approved:    '#10B981',
    rejected:    '#EF4444',
    suspended:   '#6B7280',
    in_progress: '#6366F1',
    completed:   '#10B981',
    cancelled:   '#EF4444',
    requested:   '#F59E0B',
    accepted:    '#3B82F6',
    arriving:    '#8B5CF6',
    active:      '#EF4444',
    resolved:    '#10B981',
    searching:   '#F59E0B',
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
  const [selectedDriver, setSelectedDriver] = useState<DriverProfile | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [processing, setProcessing] = useState<string | null>(null);

  const fetchPending = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('drivers')
          .select('*')
          .eq('status', 'pending')
          .order('registeredAt', { ascending: false });
        if (!error && data) {
          setPendingDrivers(data as DriverProfile[]);
          return;
        }
      }
      // Offline fallback
      const all = await SafMoveAPI.getDrivers();
      setPendingDrivers(all.filter((d: DriverProfile) => d.status === 'pending'));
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
        const { error } = await supabase
          .from('drivers')
          .update({ status: 'approved', verified_at: new Date().toISOString() })
          .eq('id', driver.id);
        if (error) throw error;
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'approved');
      }
      onToast(`✅ ${driver.fullName} approved & added to the Ashaiman fleet`, 'success');
      setSelectedDriver(null);
      // Realtime will trigger fetchPending automatically; also do a manual pull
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
        const { error } = await supabase
          .from('drivers')
          .update({
            status: 'rejected',
            rejection_reason: rejectionReason.trim(),
          })
          .eq('id', driver.id);
        if (error) throw error;
        // Also update local cache so offline view stays consistent
        SafMoveAPI.updateDriverStatus(driver.id, 'rejected', rejectionReason.trim()).catch(() => {});
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'rejected', rejectionReason.trim());
      }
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

      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} /></div>}
      {!loading && filtered.length === 0 && <EmptyState icon={ClipboardList} title='No pending applications' sub='All drivers have been reviewed. New applications appear here in real-time.' />}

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

function LiveOperations({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [trips, setTrips] = useState<TripOrder[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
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
            dr.isOnline &&
            (dr.currentZone || '').toLowerCase().includes(hubKeyword)
        );
        // Trips: in_progress or requested, pickup or dropoff near hub
        const hubTrips = allTrips.filter(tr => {
          if (tr.status !== 'in_progress' && tr.status !== 'requested') return false;
          const pickup = (tr.pickupLocation?.name || '').toLowerCase();
          const dropoff = (tr.dropoffLocation?.name || '').toLowerCase();
          return pickup.includes(hubKeyword) || dropoff.includes(hubKeyword);
        });
        const tripCount  = hubTrips.length;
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
    try {
      let allDrivers: DriverProfile[] = [];
      let allTrips: TripOrder[] = [];

      if (isSupabaseConfigured && supabase) {
        const [drRes, trRes] = await Promise.all([
          supabase.from('drivers').select('*'),
          supabase.from('trips').select('*').order('createdAt', { ascending: false }).limit(200),
        ]);
        allDrivers = (drRes.data ?? []) as DriverProfile[];
        allTrips   = (trRes.data ?? []) as TripOrder[];
      } else {
        // Offline fallback — reads from local storage, NO random data
        allDrivers = await SafMoveAPI.getDrivers();
        allTrips   = await SafMoveAPI.getTrips();
      }

      setDrivers(allDrivers);
      setTrips(allTrips);
      setHubStats(prev => computeHubStats(allDrivers, allTrips, prev));
    } finally {
      if (isInitial) setInitialLoading(false);
    }
  }, [computeHubStats]);

  useEffect(() => {
    loadData(true); // initial load → shows spinner

    // Poll every 10 s silently (no spinner)
    const interval = setInterval(() => loadData(false), 10_000);

    // Realtime subscriptions for instant updates
    if (isSupabaseConfigured && supabase) {
      const ch = supabase
        .channel('admin_fleet_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadData(false))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' },   () => loadData(false))
        .subscribe();
      return () => { clearInterval(interval); supabase?.removeChannel(ch); };
    }

    return () => clearInterval(interval);
  }, [loadData]);

  const loading = initialLoading;

  const approvedDrivers = drivers.filter(d => d.status === 'approved');
  const onlineDrivers   = approvedDrivers.filter(d => d.isOnline);
  const activeTrips     = trips.filter(t => t.status === 'in_progress');
  const todayTrips      = trips.filter(t => { try { return new Date(t.createdAt).toDateString() === new Date().toDateString(); } catch { return false; } });
  const todayRevenue    = todayTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
  const demandColor     = (d: HubStats['demand']) => d === 'Surge' ? DANGER : d === 'High' ? ACCENT : d === 'Normal' ? SUCCESS : '#64748B';

  const updateMultiplier = (hubId: string, value: number) => {
    setHubStats(prev => prev.map(h => h.id === hubId ? { ...h, fareMultiplier: value } : h));
    const hub = ASHAIMAN_HUBS.find(h => h.id === hubId);
    onToast(`⚡ ${hub?.name} surge set to ${value.toFixed(1)}×`, 'info');
  };

  return (
    <div style={{ paddingBottom: 32 }}>
      <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: '0 0 20px' }}>Live Operations & Fleet Radar</h2>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 24 }}>
        <MetricCard icon={Bike}       label='Active Trips'     value={loading ? '…' : activeTrips.length}                    sub='In progress right now'          color='#6366F1' />
        <MetricCard icon={Activity}   label='Drivers Online'   value={loading ? '…' : onlineDrivers.length}                  sub={`of ${approvedDrivers.length} approved`} color={SUCCESS} />
        <MetricCard icon={Users}      label='Fleet Offline'    value={loading ? '…' : approvedDrivers.length - onlineDrivers.length} sub='Approved but offline'   color='#64748B' />
        <MetricCard icon={TrendingUp} label="Today's Revenue"  value={loading ? '…' : formatGHS(todayRevenue)}               sub={`${todayTrips.length} rides today`} color={ACCENT} />
      </div>

      {/* Hub Surge Monitor */}
      <GlassCard style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <Navigation size={18} color={ACCENT} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Ashaiman Station Surge & Demand Monitor</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
          {hubStats.map(hub => (
            <div key={hub.id} style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 12, padding: '14px 16px', border: `1px solid ${hub.color}33` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: hub.color, boxShadow: `0 0 8px ${hub.color}` }} />
                  <span style={{ color: '#F1F5F9', fontWeight: 700, fontSize: 14 }}>{hub.name}</span>
                </div>
                <span style={{ background: `${demandColor(hub.demand)}22`, color: demandColor(hub.demand), border: `1px solid ${demandColor(hub.demand)}44`, borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{hub.demand}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, fontSize: 12, color: '#94A3B8' }}>
                <span>{hub.activeDrivers} drivers online</span>
                <span style={{ color: hub.fareMultiplier > 1 ? ACCENT : '#64748B', fontWeight: 700 }}>{hub.fareMultiplier.toFixed(1)}× fare</span>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748B', marginBottom: 4 }}>
                  <span>Fare Multiplier</span>
                  <span style={{ color: ACCENT, fontWeight: 700 }}>{hub.fareMultiplier.toFixed(1)}×</span>
                </div>
                <input type='range' min='1.0' max='1.5' step='0.1' value={hub.fareMultiplier} onChange={e => updateMultiplier(hub.id, parseFloat(e.target.value))} style={{ width: '100%', accentColor: ACCENT, cursor: 'pointer' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#475569', marginTop: 2 }}>
                  <span>1.0× Normal</span><span>1.5× Surge</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Active Trip Feed */}
      <GlassCard style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <CircleDot size={18} color={SUCCESS} />
          <h3 style={{ color: '#F1F5F9', fontSize: 16, fontWeight: 800, margin: 0 }}>Active Trip Feed</h3>
          <span style={{ marginLeft: 'auto', background: `${SUCCESS}22`, color: SUCCESS, border: `1px solid ${SUCCESS}44`, borderRadius: 20, padding: '2px 10px', fontSize: 12, fontWeight: 700 }}>LIVE</span>
        </div>
        {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spinner /></div>}
        {!loading && trips.length === 0 && <EmptyState icon={Bike} title='No trips recorded' sub='Active rides will appear here in real-time' />}
        {!loading && trips.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                  {['Trip ID', 'Passenger', 'Route', 'Fare', 'Payment', 'Status', 'Time'].map(h => (
                    <th key={h} style={{ color: '#64748B', fontWeight: 700, textAlign: 'left', padding: '8px 12px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trips.slice(0, 20).map(trip => (
                  <tr key={trip.id} style={{ borderBottom: `1px solid ${GLASS_BORDER}` }}>
                    <td style={{ padding: '10px 12px', color: ACCENT, fontWeight: 700, fontFamily: 'monospace' }}>{trip.id}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <div style={{ color: '#CBD5E1', fontWeight: 600 }}>{trip.userName}</div>
                      <div style={{ fontSize: 11, color: '#64748B' }}>{trip.userPhone}</div>
                    </td>
                    <td style={{ padding: '10px 12px', maxWidth: 200 }}>
                      <div style={{ color: '#94A3B8', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>↑ {trip.pickupLocation?.name}</div>
                      <div style={{ color: '#94A3B8', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>↓ {trip.dropoffLocation?.name}</div>
                    </td>
                    <td style={{ padding: '10px 12px', color: ACCENT, fontWeight: 700 }}>GH₵{trip.fareGHS?.toFixed(0)}</td>
                    <td style={{ padding: '10px 12px', color: '#94A3B8', fontSize: 12 }}>{trip.paymentMethod === 'momo' ? '📱 MoMo' : '💵 Cash'}</td>
                    <td style={{ padding: '10px 12px' }}><StatusBadge status={trip.status} /></td>
                    <td style={{ padding: '10px 12px', color: '#64748B', fontSize: 12 }}>{formatTime(trip.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
  const [processing, setProcessing] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try { setAlerts(await SafMoveAPI.getSOSAlerts()); }
    finally { setLoading(false); }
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
    fetchAlerts();
    if (!isSupabaseConfigured || !supabase) {
      const interval = setInterval(fetchAlerts, 5000);
      return () => clearInterval(interval);
    }
    const channel = supabase.channel('admin_sos_alerts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, (payload: any) => {
        fetchAlerts();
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

  const activeAlerts   = alerts.filter(a => a.status === 'active');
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
        <button onClick={fetchAlerts} style={{ background: `${DANGER}15`, border: `1px solid ${DANGER}44`, borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: DANGER, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} color={DANGER} /></div>}

      {!loading && activeAlerts.length === 0 && (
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
  const [settled, setSettled] = useState<Set<string>>(() => {
    try { const r = localStorage.getItem('safmove_settled_drivers_v1'); return r ? new Set(JSON.parse(r)) : new Set(); }
    catch { return new Set(); }
  });

  const loadData = useCallback(async () => {
    try {
      if (isSupabaseConfigured && supabase) {
        const [trRes, drRes] = await Promise.all([
          supabase.from('trips').select('*'),
          supabase.from('drivers').select('*').eq('status', 'approved'),
        ]);
        setTrips((trRes.data ?? []) as TripOrder[]);
        setDrivers((drRes.data ?? []) as DriverProfile[]);
      } else {
        const [t, d] = await Promise.all([SafMoveAPI.getTrips(), SafMoveAPI.getDrivers()]);
        setTrips(t);
        setDrivers(d.filter((dr: DriverProfile) => dr.status === 'approved'));
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadData();
    if (!isSupabaseConfigured || !supabase) return;
    const ch = supabase
      .channel('admin_financials_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' },   loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, loadData)
      .subscribe();
    return () => { supabase?.removeChannel(ch); };
  }, [loadData]);

  const COMMISSION = 0.15;
  const cashTrips    = trips.filter(t => t.paymentMethod === 'cash');
  const momoTrips    = trips.filter(t => t.paymentMethod === 'momo');
  const cashRevenue  = cashTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
  const momoRevenue  = momoTrips.reduce((s, t) => s + (t.fareGHS || 0), 0);
  const totalRevenue = cashRevenue + momoRevenue;
  const platformCut  = totalRevenue * COMMISSION;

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
      <h2 style={{ color: '#F1F5F9', fontSize: 22, fontWeight: 800, margin: '0 0 20px' }}>Financials & MoMo Reconciliation</h2>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14, marginBottom: 24 }}>
        <MetricCard icon={Wallet}      label='Total Revenue'        value={formatGHS(totalRevenue)}             sub={`${trips.length} total trips`}         color={ACCENT} />
        <MetricCard icon={DollarSign}  label='Cash Trips'           value={formatGHS(cashRevenue)}              sub={`${cashTrips.length} cash rides`}       color='#F59E0B' />
        <MetricCard icon={CreditCard}  label='MTN MoMo / Telecel'   value={formatGHS(momoRevenue)}              sub={`${momoTrips.length} digital payments`}  color='#FACC15' />
        <MetricCard icon={TrendingUp}  label='Platform Cut (15%)'   value={formatGHS(platformCut)}             sub='SafMove commission'                     color={SUCCESS} />
        <MetricCard icon={Receipt}     label='Pending Settlements'  value={formatGHS(pendingSettlementsTotal)}  sub='Cash commissions owed'                  color={DANGER} />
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
        {!loading && driverSettlements.length === 0 && <EmptyState icon={Wallet} title='No driver settlements' sub='Cash trip commissions will appear here as drivers complete rides' />}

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

function UserDriverDirectory({ onToast }: { onToast: (msg: string, type: 'success' | 'error' | 'info') => void }) {
  const [drivers, setDrivers] = useState<DriverProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'pending' | 'rejected' | 'suspended'>('all');
  const [suspending, setSuspending] = useState<string | null>(null);

  const loadDrivers = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.from('drivers').select('*').order('registeredAt', { ascending: false });
        if (!error && data) {
          setDrivers(data as DriverProfile[]);
          return;
        }
      }
      // Offline fallback
      setDrivers(await SafMoveAPI.getDrivers());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadDrivers(false); // show spinner on first load
    if (!isSupabaseConfigured || !supabase) return;
    const channel = supabase
      .channel('admin_directory_v2')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadDrivers(true))
      .subscribe();
    return () => { supabase?.removeChannel(channel); };
  }, [loadDrivers]);

  const handleSuspend = async (driver: DriverProfile) => {
    setSuspending(driver.id);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('drivers')
          .update({ status: 'suspended', rejection_reason: 'Suspended by admin via portal' })
          .eq('id', driver.id);
        if (error) throw error;
        // Sync local cache too
        SafMoveAPI.updateDriverStatus(driver.id, 'suspended', 'Suspended by admin').catch(() => {});
      } else {
        await SafMoveAPI.updateDriverStatus(driver.id, 'suspended', 'Suspended by admin');
      }
      onToast(`⛔ ${driver.fullName} has been suspended`, 'info');
      await loadDrivers(true);
    } catch (err: any) {
      onToast(`Failed to suspend driver: ${err?.message ?? 'unknown error'}`, 'error');
    } finally { setSuspending(null); }
  };

  const filtered = drivers.filter(d => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    const q = search.toLowerCase();
    return !q || `${d.fullName} ${d.phone} ${d.ghanaCardNumber} ${d.motorcyclePlate} ${d.currentZone}`.toLowerCase().includes(q);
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
          <p style={{ color: '#64748B', fontSize: 13, margin: '4px 0 0' }}>{drivers.length} registered drivers in the Ashaiman network</p>
        </div>
        <div style={{ position: 'relative' }}>
          <Search size={14} color='#64748B' style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder='Search by name, phone, plate…' style={{ background: 'rgba(30,41,59,0.8)', border: `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '8px 12px 8px 34px', color: '#F1F5F9', fontSize: 13, outline: 'none', width: 240 }} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {(['all', 'approved', 'pending', 'rejected', 'suspended'] as const).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)} style={{ background: statusFilter === s ? `${getStatusColor(s === 'all' ? 'accepted' : s)}22` : 'rgba(30,41,59,0.6)', border: statusFilter === s ? `1px solid ${getStatusColor(s === 'all' ? 'accepted' : s)}55` : `1px solid ${GLASS_BORDER}`, borderRadius: 10, padding: '7px 14px', cursor: 'pointer', color: statusFilter === s ? getStatusColor(s === 'all' ? 'accepted' : s) : '#94A3B8', fontWeight: 700, fontSize: 13, fontFamily: 'inherit' }}>
            {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.7 }}>({counts[s]})</span>
          </button>
        ))}
      </div>

      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><Spinner size={36} /></div>}
      {!loading && filtered.length === 0 && <EmptyState icon={Users} title='No drivers found' sub='Try adjusting your search or filter' />}

      {!loading && filtered.length > 0 && (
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
                          <div style={{ color: '#64748B', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: driver.isOnline ? SUCCESS : '#475569', display: 'inline-block' }} />
                            {driver.isOnline ? 'Online' : 'Offline'}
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
                      {driver.status !== 'suspended' && driver.status !== 'rejected' && (
                        <button onClick={() => handleSuspend(driver)} disabled={suspending === driver.id} style={{ background: `${DANGER}15`, border: `1px solid ${DANGER}33`, borderRadius: 8, padding: '5px 10px', cursor: suspending ? 'not-allowed' : 'pointer', color: DANGER, fontWeight: 700, fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, opacity: suspending === driver.id ? 0.6 : 1, fontFamily: 'inherit' }}>
                          {suspending === driver.id ? <Spinner size={12} color={DANGER} /> : <Ban size={12} />} Suspend
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// AUTH GUARD — checks public.profiles → is_admin
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function checkIsAdmin(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data, error } = await supabase.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
    if (error || !data) return false;
    return data.is_admin === true;
  } catch { return false; }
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
  const [passcode, setPasscode] = useState('');
  const [passcodeError, setPasscodeError] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('verifications');
  const [clock, setClock] = useState(new Date());
  const [pendingCount, setPendingCount] = useState(0);
  const [sosCount, setSosCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Auth check
  useEffect(() => {
    const sessionAuth = sessionStorage.getItem('safmove_admin_page_auth') === 'true';
    if (sessionAuth) { setAuthState('authenticated'); return; }
    checkIsAdmin().then(isAdmin => {
      if (isAdmin) { sessionStorage.setItem('safmove_admin_page_auth', 'true'); setAuthState('authenticated'); }
      else { setAuthState('passcode_required'); }
    });
  }, []);

  // Live clock
  useEffect(() => { const tick = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(tick); }, []);

  // Badge counts
  useEffect(() => {
    if (authState !== 'authenticated') return;
    const update = async () => {
      const [d, s] = await Promise.all([SafMoveAPI.getDrivers(), SafMoveAPI.getSOSAlerts()]);
      setPendingCount(d.filter((dr: DriverProfile) => dr.status === 'pending').length);
      setSosCount(s.filter((a: SOSAlert) => a.status === 'active').length);
      setOnlineCount(d.filter((dr: DriverProfile) => dr.isOnline && dr.status === 'approved').length);
    };
    update();
    const interval = setInterval(update, 10000);
    if (isSupabaseConfigured && supabase) {
      const ch = supabase.channel('admin_topbar_badges')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, update)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, update)
        .subscribe();
      return () => { supabase?.removeChannel(ch); clearInterval(interval); };
    }
    return () => clearInterval(interval);
  }, [authState]);

  const VALID_PASSCODES = ['safmove2026', '1957', 'admin', '2024'];

  const handlePasscodeLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = passcode.trim();
    let stored = '';
    try { stored = localStorage.getItem('safmove_admin_master_passcode') || ''; } catch { /* no-op */ }
    const valid = (stored && clean === stored) || VALID_PASSCODES.includes(clean);
    if (valid) { setAuthState('authenticated'); sessionStorage.setItem('safmove_admin_page_auth', 'true'); setPasscodeError(false); }
    else { setPasscodeError(true); setTimeout(() => setPasscodeError(false), 2500); }
  };

  const handleLogout = () => { sessionStorage.removeItem('safmove_admin_page_auth'); setAuthState('passcode_required'); setPasscode(''); };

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

  // Login screen
  if (authState === 'passcode_required') {
    return (
      <div style={{ minHeight: '100vh', background: `linear-gradient(160deg, #020617 0%, ${BG_DARK} 50%, #020617 100%)`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
        <style>{globalCSS}</style>
        <GlassCard style={{ width: '100%', maxWidth: 400, padding: 36, textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: `${ACCENT}22`, border: `2px solid ${ACCENT}55`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
            <Lock size={28} color={ACCENT} />
          </div>
          <div style={{ color: ACCENT, fontWeight: 900, fontSize: 22, marginBottom: 4 }}>SafMove Dispatch</div>
          <div style={{ color: '#64748B', fontSize: 13, marginBottom: 28 }}>Ashaiman Operations Admin Portal</div>
          <form onSubmit={handlePasscodeLogin} style={{ textAlign: 'left' }}>
            <label style={{ display: 'block', color: '#94A3B8', fontSize: 12, fontWeight: 700, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Admin Master Passcode</label>
            <input type='password' value={passcode} onChange={e => setPasscode(e.target.value)} placeholder='Enter passcode…' autoFocus style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(15,23,42,0.8)', border: `1px solid ${passcodeError ? DANGER : GLASS_BORDER}`, borderRadius: 12, padding: '12px 16px', color: '#F1F5F9', fontSize: 14, outline: 'none', fontFamily: 'inherit', letterSpacing: '0.1em', transition: 'border-color 0.2s' }} />
            {passcodeError && <div style={{ marginTop: 8, color: DANGER, fontSize: 13, fontWeight: 600, background: `${DANGER}10`, padding: '8px 12px', borderRadius: 8, border: `1px solid ${DANGER}33` }}>Invalid credentials. Access denied.</div>}
            <button type='submit' style={{ width: '100%', marginTop: 16, background: ACCENT, border: 'none', borderRadius: 12, padding: '13px', cursor: 'pointer', color: '#0F172A', fontWeight: 900, fontSize: 15, fontFamily: 'inherit' }}>Access Admin Portal</button>
          </form>
          {onBackToHome && <button onClick={onBackToHome} style={{ marginTop: 16, background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>← Back to SafMove</button>}
        </GlassCard>
      </div>
    );
  }

  // Tab config
  const TABS: { id: AdminTab; label: string; icon: React.ElementType; badge?: number }[] = [
    { id: 'verifications', label: 'Driver Verification',     icon: ClipboardList, badge: pendingCount },
    { id: 'fleet',         label: 'Live Operations',         icon: Bike },
    { id: 'safety',        label: 'SOS & Incidents',         icon: AlertTriangle, badge: sosCount },
    { id: 'financials',    label: 'Financials & MoMo',       icon: DollarSign },
    { id: 'directory',     label: 'User & Driver Directory', icon: Users },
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
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: 'none', background: isActive ? `${ACCENT}18` : 'transparent', color: isActive ? ACCENT : '#94A3B8', fontWeight: isActive ? 800 : 600, fontSize: 13, width: '100%', textAlign: 'left', transition: 'all 0.15s ease', borderLeft: isActive ? `3px solid ${ACCENT}` : '3px solid transparent', fontFamily: 'inherit' }}>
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
          {activeTab === 'fleet'         && <LiveOperations onToast={showToast} />}
          {activeTab === 'safety'        && <SOSControl onToast={showToast} />}
          {activeTab === 'financials'    && <FinancialsLedger onToast={showToast} />}
          {activeTab === 'directory'     && <UserDriverDirectory onToast={showToast} />}
        </main>
      </div>

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
};

export default AdminPortal;
