import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { ArrowUpDown, LocateFixed, Share2, ShieldAlert, ShieldCheck, User, X } from 'lucide-react';
import { UserProfile } from '../types';
import {
  SafMoveAPI,
  getLocalPassengerProfile,
  saveLocalPassengerProfile,
  clearLocalPassengerProfile,
  supabase,
  isSupabaseConfigured,
} from '../lib/supabase';
import { calculateDistanceKm, calculateFareGHS } from '../lib/accraData';
import { RoleSelection, RoleOption } from '../components/landing/RoleSelection';
import { ASHAIMAN_HUBS } from '../data/ashaimanHubs';
import { LiveMapView, LiveMapViewHandle, MapPoint, RouteMetrics } from '../components/LiveMapView';
import { LocationSearchInput } from '../components/LocationSearchInput';
import { NotificationsDrawer, useNotifications } from '../components/NotificationsDrawer';
import { InstallAppButton } from '../components/InstallAppButton';

export const PENDING_TRIP_DRAFT_KEY = 'pending_trip_draft';
const ONLINE_DRIVERS_CACHE_KEY = 'safmove_online_drivers_cache_v1';
const ONLINE_DRIVERS_CACHE_TTL_MS = 45_000; // 45s short-TTL cache for instant reloads

interface CachedDriverPin {
  id: string;
  lat: number;
  lng: number;
  name: string;
}

function readOnlineDriversCache(): CachedDriverPin[] {
  try {
    const raw = sessionStorage.getItem(ONLINE_DRIVERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { savedAt: number; drivers: CachedDriverPin[] };
    if (!parsed || !Array.isArray(parsed.drivers)) return [];
    if (Date.now() - parsed.savedAt > ONLINE_DRIVERS_CACHE_TTL_MS) return [];
    return parsed.drivers;
  } catch {
    return [];
  }
}

function writeOnlineDriversCache(drivers: CachedDriverPin[]): void {
  try {
    sessionStorage.setItem(
      ONLINE_DRIVERS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), drivers })
    );
  } catch {
    // ignore storage errors
  }
}

export interface PendingTripDraft {
  pickupZoneIdx: number;
  pickupName: string;
  pickupLat: number;
  pickupLng: number;
  dropoffName: string;
  dropoffLat: number;
  dropoffLng: number;
  serviceMode: ServiceMode;
  estimatedFare: number;
  estimatedDistanceKm: number;
  estimatedDurationMin: number;
  paymentMethodType: PaymentMethod['type'];
  recipientName?: string;
  recipientPhone?: string;
  packageNote?: string;
  savedAt: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const YELLOW = '#FACC15';
const ASHAIMAN_ZONES = ASHAIMAN_HUBS;

// ─── Ripple CSS injection ─────────────────────────────────────────────────────
let rippleInjected = false;
const injectRipple = () => {
  if (rippleInjected) return;
  const el = document.createElement('style');
  el.textContent = `
    @keyframes sm-ripple{0%{transform:scale(0.6);opacity:0.9;}100%{transform:scale(3.0);opacity:0;}}
    .sm-ripple{position:absolute;border-radius:50%;background:${YELLOW};animation:sm-ripple 2s ease-out infinite;pointer-events:none;}
    .sm-ripple:nth-child(2){animation-delay:0.65s;}
    .sm-ripple:nth-child(3){animation-delay:1.3s;}
    @keyframes pms-fade-in{from{opacity:0;transform:scale(0.96);}to{opacity:1;transform:scale(1);}}
    .pms-modal-enter{animation:pms-fade-in 0.22s ease-out forwards;}
    @keyframes pms-slide-up{from{opacity:0;transform:translateY(24px);}to{opacity:1;transform:translateY(0);}}
    .pms-sheet-enter{animation:pms-slide-up 0.25s ease-out forwards;}
    @keyframes pms-toast-in{from{opacity:0;transform:translateY(-12px);}to{opacity:1;transform:translateY(0);}}
    .pms-toast{animation:pms-toast-in 0.22s ease-out forwards;}
  `;
  document.head.appendChild(el);
  rippleInjected = true;
};

// Default saved places
const DEFAULT_SAVED_PLACES = [
  { id:'1', label:'Home', address:'Ashaiman Night Market Area', emoji:'🏠' },
  { id:'2', label:'Work', address:'Tulaku Junction', emoji:'💼' },
  { id:'3', label:'Mosque', address:'Lebanon Zone 2', emoji:'🕌' },
];

// ─── Types ────────────────────────────────────────────────────────────────────
type ServiceMode = 'okada' | 'parcel';
type NavTab      = 'home' | 'route' | 'profile';

interface RideDetails {
  id?: string;
  pickupName: string;   pickupLat: number;  pickupLng: number;
  dropoffName: string;  dropoffLat: number; dropoffLng: number;
  driverName: string;   driverLat: number;  driverLng: number;
  driverPlate?: string; driverPhone?: string;
  helmetPin: string;    fare: number;       etaMin: number;
  distKm: number;       progress: number;
  status: 'searching' | 'accepted' | 'on_way' | 'arrived' | 'in_trip';
}

interface EditProfileForm {
  fullName: string;
  username: string;
  phone: string;
  avatarUrl: string;
}

interface SavedPlace {
  id: string;
  label: string;
  address: string;
  emoji: string;
}

interface NotifSettings {
  push: boolean;
  sms: boolean;
}

interface PaymentMethod {
  type: 'mtn_momo' | 'vodafone_cash' | 'cash';
  phone: string;
  label: string;
}

export interface PassengerMapScreenProps {
  userProfile?: UserProfile | null;
  userName?:   string;
  avatarUrl?:  string;
  onSignOut?:  () => void;
  onSelectRole?: (role: RoleOption) => void;
}

// ── Shared glass styles ───────────────────────────────────────────────────────
const glass: React.CSSProperties       = { background:'rgba(15,23,42,0.72)', backdropFilter:'blur(16px)', WebkitBackdropFilter:'blur(16px)', border:'1px solid rgba(255,255,255,0.08)' };
const glassBright: React.CSSProperties = { background:'rgba(30,41,59,0.82)', backdropFilter:'blur(20px)', WebkitBackdropFilter:'blur(20px)', border:'1px solid rgba(255,255,255,0.10)' };
const overlay: React.CSSProperties     = { background:'rgba(2,6,23,0.80)', backdropFilter:'blur(8px)', WebkitBackdropFilter:'blur(8px)' };

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.[0] || 'U').toUpperCase();
};

/** Reusable modal shell defined at module scope to prevent unmounting and focus loss */
const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-[2000] flex items-end sm:items-center justify-center p-4" style={overlay} onClick={onClose}>
    <div className="pms-sheet-enter w-full max-w-md rounded-3xl overflow-hidden" style={glassBright} onClick={e => e.stopPropagation()}>
      <div style={{ height: 3, background: `linear-gradient(90deg,${YELLOW},#f5b800)` }} />
      <div className="px-6 pt-5 pb-2 flex items-center justify-between">
        <p className="text-base font-extrabold text-white">{title}</p>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-white/10 transition-colors"
          style={{ color: 'rgba(255,255,255,0.5)' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="w-4 h-4"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div className="px-6 pb-6">{children}</div>
    </div>
  </div>
);

/** Labelled input defined at module scope to prevent remounting & focus loss */
const Field: React.FC<{
  label: string;
  id: string;
} & React.InputHTMLAttributes<HTMLInputElement>> = ({ label, id, ...rest }) => (
  <div>
    <label htmlFor={id} className="block text-[11px] font-bold text-white/40 mb-1.5 uppercase tracking-wider">{label}</label>
    <input
      id={id}
      {...rest}
      className="w-full rounded-xl px-4 py-3 text-sm text-white font-semibold outline-none transition-all"
      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.10)' }}
    />
  </div>
);

// ─── Small reusable toast ─────────────────────────────────────────────────────
function Toast({ msg, onDone }: { msg: string; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 2600); return () => clearTimeout(t); }, [onDone]);
  return (
    <div className="pms-toast fixed top-5 left-1/2 z-[9999] -translate-x-1/2 px-5 py-3 rounded-2xl text-sm font-bold text-white pointer-events-none"
      style={{ background:'rgba(16,185,129,0.92)', backdropFilter:'blur(12px)', boxShadow:'0 8px 32px rgba(0,0,0,0.40)' }}>
      {msg}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────
export const PassengerMapScreen: React.FC<PassengerMapScreenProps> = ({
  userProfile: propProfile, userName, avatarUrl: propAvatar, onSignOut, onSelectRole,
}) => {
  // ── Profile state (mutable) ────────────────────────────────────────────────
  const [localProfile, setLocalProfile] = useState<UserProfile | null>(
    () => propProfile ?? getLocalPassengerProfile()
  );

  // Keep localProfile synced with App-level auth changes (login / sign-out)
  useEffect(() => {
    setLocalProfile(propProfile ?? getLocalPassengerProfile());
  }, [propProfile]);

  // Real passenger trip stats (never hardcoded)
  const [tripStats, setTripStats] = useState<{ count: number; rating: string }>({ count: 0, rating: '—' });

  // Re-fetch fresh passenger profile + real trip stats from Supabase on mount & window focus
  const refreshPassengerFromDb = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const uid = user?.id || localProfile?.id;
      if (!uid) return;

      const [profRes, tripsRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, user_id, full_name, username, phone_number, email, avatar_url')
          .eq('id', uid)
          .maybeSingle(),
        supabase
          .from('trips')
          .select('id, status, rating, passengerRating', { count: 'exact' })
          .eq('user_id', uid)
          .eq('status', 'completed'),
      ]);

      if (!profRes.error && profRes.data) {
        const row: any = profRes.data;
        setLocalProfile(prev => {
          const merged: UserProfile = {
            ...(prev || {
              id: uid,
              username: 'safmove_user',
              fullName: 'Passenger',
              phone: '',
              role: 'user' as const,
              trustedContactName: '',
              trustedContactPhone: '',
              createdAt: new Date().toISOString(),
            }),
            id: String(row.id || uid),
            fullName: row.full_name || prev?.fullName || 'Passenger',
            username: row.username || prev?.username || 'safmove_user',
            phone: row.phone_number || prev?.phone || '',
            email: row.email || prev?.email,
            avatarUrl: row.avatar_url || prev?.avatarUrl,
          };
          saveLocalPassengerProfile(merged);
          return merged;
        });
      }

      if (!tripsRes.error) {
        const count = typeof tripsRes.count === 'number' ? tripsRes.count : (tripsRes.data?.length || 0);
        const rated = (tripsRes.data || [])
          .map((t: any) => Number(t.passengerRating ?? t.rating))
          .filter((n: number) => Number.isFinite(n) && n > 0);
        const avg = rated.length > 0
          ? `${(rated.reduce((a: number, b: number) => a + b, 0) / rated.length).toFixed(1)} ★`
          : (count > 0 ? '5.0 ★' : '—');
        setTripStats({ count, rating: avg });
      }
    } catch {
      // Ignore transient network errors while offline
    }
  }, [localProfile?.id]);

  useEffect(() => {
    refreshPassengerFromDb();
    const onFocus = () => { refreshPassengerFromDb(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshPassengerFromDb]);

  const isAuthenticated = Boolean(localProfile?.id);

  const displayName   = isAuthenticated ? (localProfile?.fullName || userName || 'Passenger') : 'Guest Explorer';
  const displayUser   = isAuthenticated
    ? (localProfile?.username ? `@${localProfile.username}` : '@safmove_user')
    : 'Browsing Ashaiman live';
  const displayAvatar = isAuthenticated ? (localProfile?.avatarUrl || propAvatar) : undefined;
  const resolvedAvatar = displayAvatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(isAuthenticated ? displayName : 'Guest')}&background=FACC15&color=111827&bold=true&rounded=true`;

  // ── Tab navigation (default to 'route' so guests land on the live map) ─────
  const [activeTab, setActiveTab] = useState<NavTab>('route');

  // ── Role selection modal state ─────────────────────────────────────────────
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [rolePromptMessage, setRolePromptMessage] = useState<string | undefined>(undefined);
  const [restoredDraft, setRestoredDraft] = useState<PendingTripDraft | null>(null);
  const skipNextPickupSyncRef = useRef(false);
  const pendingClientRequestIdRef = useRef<string | null>(null);

  // ── Real Supabase online drivers state (short-TTL cache, 0 mock data) ──────
  const [nearbyDrivers, setNearbyDrivers] = useState<CachedDriverPin[]>(() => readOnlineDriversCache());

  // ── Ride state (null = idle) ───────────────────────────────────────────────
  const [activeRide, setActiveRide] = useState<RideDetails | null>(null);

  // ── Shared UI state ────────────────────────────────────────────────────────
  const [serviceMode,       setServiceMode]       = useState<ServiceMode>('okada');
  const [activeZone,        setActiveZone]        = useState<number>(0);
  const [selectedQuickDest, setSelectedQuickDest] = useState<number | null>(null);
  const [searchQuery,       setSearchQuery]       = useState('');
  const [notifCount,        setNotifCount]        = useState(0);
  const [pickupInput,       setPickupInput]       = useState<string>('');
  const [dropoffInput,      setDropoffInput]      = useState<string>('');
  const [recipientName,     setRecipientName]     = useState('');
  const [recipientPhone,    setRecipientPhone]    = useState('');
  const [packageNote,       setPackageNote]       = useState('');
  const [sosSending,        setSosSending]        = useState(false);

  // ── Decoupled Mapbox GL refs, exact route points & live route metrics ──────
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const liveMapRef      = useRef<LiveMapViewHandle | null>(null);
  const [pickupPoint, setPickupPoint] = useState<MapPoint | null>(null);
  const [dropoffPoint, setDropoffPoint] = useState<MapPoint | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);

  // ── Toast ──────────────────────────────────────────────────────────────────
  const [toastMsg, setToastMsg] = useState('');
  const showToast = useCallback((msg: string) => setToastMsg(msg), []);

  // ── Edit Profile modal ─────────────────────────────────────────────────────
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editForm, setEditForm] = useState<EditProfileForm>({
    fullName: '', username: '', phone: '', avatarUrl: '',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarFile(file);
    const preview = URL.createObjectURL(file);
    // Instant local preview
    setEditForm(f => ({ ...f, avatarUrl: preview }));

    // Read as base64 to ensure persistent fallback locally
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      setEditForm(f => ({ ...f, avatarUrl: base64 }));
    };
    reader.readAsDataURL(file);
  };

  // ── Real-time Notifications Inbox & Preferences ──────────────────────────
  const [showInboxDrawer, setShowInboxDrawer] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [notifSettings, setNotifSettings] = useState<NotifSettings>({
    push: true, sms: false,
  });
  const [extraNotifPrefs, setExtraNotifPrefs] = useState({
    tripAlerts: true,
    pinAlerts: true,
    adminMessages: true,
    soundVibration: true,
  });
  const passengerInbox = useNotifications(localProfile?.id, 'passenger');

  // ── Change Password & Report Issue to Admin ──────────────────────────────
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [showReportAdmin, setShowReportAdmin] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportSending, setReportSending] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordInput.trim().length < 6) {
      showToast('Password must be at least 6 characters.');
      return;
    }
    if (!supabase) return;
    setPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPasswordInput.trim() });
      if (error) throw error;
      setNewPasswordInput('');
      setShowPasswordModal(false);
      showToast('✅ Password updated successfully');
    } catch (err: any) {
      showToast(`⚠️ ${err?.message || 'Could not update password'}`);
    } finally {
      setPwSaving(false);
    }
  };

  const handleReportIssueToAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportText.trim() || !supabase || !localProfile?.id) return;
    setReportSending(true);
    try {
      const { error } = await supabase.from('notifications').insert({
        recipient_id: 'admin',
        recipient_role: 'admin',
        category: 'safety',
        title: `Issue from ${displayName}`,
        body: reportText.trim(),
        metadata: { sender_id: localProfile.id, sender_role: 'passenger' },
      });
      if (error) throw error;
      setReportText('');
      setShowReportAdmin(false);
      showToast('✅ Message sent to SafMove Admin');
    } catch (err: any) {
      showToast(`⚠️ ${err?.message || 'Could not send message'}`);
    } finally {
      setReportSending(false);
    }
  };

  // ── Payment Methods sheet ──────────────────────────────────────────────────
  const [showPayment, setShowPayment] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>({
    type: 'mtn_momo', phone: '', label: 'MTN MoMo',
  });
  const [paymentInput, setPaymentInput] = useState('');
  const [paymentSaving, setPaymentSaving] = useState(false);

  // ── Saved Places sheet ─────────────────────────────────────────────────────
  const [showSavedPlaces, setShowSavedPlaces] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(DEFAULT_SAVED_PLACES);
  const [newPlaceLabel, setNewPlaceLabel] = useState('');
  const [newPlaceAddress, setNewPlaceAddress] = useState('');

  // Floating GPS re-center handler via LiveMapView (uses navigator.geolocation)
  const handleRecenterMap = useCallback(() => {
    liveMapRef.current?.recenter();
  }, []);

  const handleRouteComputed = useCallback((metrics: RouteMetrics | null) => {
    setRouteMetrics(metrics);
  }, []);

  // Fetch & subscribe to ONLY real, approved, online drivers in Supabase (non-PII coords only)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setNearbyDrivers([]);
      return;
    }

    let cancelled = false;

    const toLiveDriver = (row: any): { id: string; lat: number; lng: number; name: string } | null => {
      if (!row || row.status !== 'approved') return null;
      const online = row.isOnline === true || row.is_online === true;
      if (!online) return null;
      const rawLat = row.currentLat ?? row.current_lat;
      const rawLng = row.currentLng ?? row.current_lng;
      if (rawLat === null || rawLat === undefined || rawLng === null || rawLng === undefined) return null;
      const lat = Number(rawLat);
      const lng = Number(rawLng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return {
        id: String(row.id ?? `${lat},${lng}`),
        lat,
        lng,
        name: row.fullName || row.full_name || 'Verified Rider',
      };
    };

    const loadOnlineDrivers = async () => {
      // Avoid console error storms while offline
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        // Explicit public projection (no phone, email, Ghana Card, or guarantor PII)
        const { data, error } = await supabase!
          .from('drivers')
          .select('id, fullName, status, isOnline, currentLat, currentLng')
          .eq('status', 'approved')
          .eq('isOnline', true)
          .not('currentLat', 'is', null)
          .not('currentLng', 'is', null)
          .limit(50);
        if (cancelled) return;
        if (error) {
          console.warn('[PassengerMapScreen] Failed to fetch online drivers:', error.message);
          return;
        }
        const live = (data ?? [])
          .map(toLiveDriver)
          .filter((d): d is CachedDriverPin => d !== null);
        setNearbyDrivers(live);
        writeOnlineDriversCache(live);
      } catch (err: any) {
        if (!cancelled && (typeof navigator === 'undefined' || navigator.onLine)) {
          console.warn('[PassengerMapScreen] Network issue loading online drivers:', err?.message || err);
        }
      }
    };

    loadOnlineDrivers();

    const handleReconnect = () => {
      if (!cancelled) loadOnlineDrivers();
    };
    window.addEventListener('online', handleReconnect);
    window.addEventListener('safmove:retry_connection', handleReconnect);

    const channel = supabase
      .channel('public_online_drivers_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers', filter: 'status=eq.approved' },
        (payload: any) => {
          if (cancelled) return;
          if (payload.eventType === 'DELETE') {
            const removedId = String(payload.old?.id ?? '');
            if (removedId) {
              setNearbyDrivers((prev) => {
                const next = prev.filter((d) => d.id !== removedId);
                writeOnlineDriversCache(next);
                return next;
              });
            }
            return;
          }
          const updated = payload.new;
          const id = String(updated?.id ?? '');
          if (!id) return;
          const liveDriver = toLiveDriver(updated);
          setNearbyDrivers((prev) => {
            const without = prev.filter((d) => d.id !== id);
            const next = liveDriver ? [...without, liveDriver] : without;
            writeOnlineDriversCache(next);
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleReconnect);
      window.removeEventListener('safmove:retry_connection', handleReconnect);
      supabase?.removeChannel(channel);
    };
  }, []);

  // Inject CSS on mount
  useEffect(() => { injectRipple(); }, []);

  // Reset guest notification badge to 0 on sign-out / guest state
  useEffect(() => {
    if (!isAuthenticated) {
      setNotifCount(0);
    }
  }, [isAuthenticated]);

  // Swap Pickup (A) and Dropoff (B) routes (text + exact coordinates) cleanly
  const handleSwapRoute = useCallback(() => {
    const prevPickup = pickupInput;
    const prevDropoff = dropoffInput;
    const prevPickupPoint = pickupPoint;
    const prevDropoffPoint = dropoffPoint;
    const matchedZoneIdx = ASHAIMAN_ZONES.findIndex(
      (z) => z.label.toLowerCase() === prevDropoff.trim().toLowerCase()
    );
    if (matchedZoneIdx >= 0) {
      if (matchedZoneIdx !== activeZone) {
        skipNextPickupSyncRef.current = true;
        setActiveZone(matchedZoneIdx);
      }
    }
    setPickupInput(prevDropoff);
    setDropoffInput(prevPickup);
    setPickupPoint(prevDropoffPoint);
    setDropoffPoint(prevPickupPoint);
  }, [pickupInput, dropoffInput, pickupPoint, dropoffPoint, activeZone]);

  // Derived pickup/destination points & real fare estimate (updated dynamically by Mapbox Directions)
  const selectedPickupZone = useMemo(() => {
    if (pickupPoint) return pickupPoint;
    const q = pickupInput.trim().toLowerCase();
    if (!q) return ASHAIMAN_ZONES[activeZone];
    return (
      ASHAIMAN_ZONES.find(z => z.label.toLowerCase().includes(q.split(' ')[0])) ||
      ASHAIMAN_ZONES[activeZone]
    );
  }, [pickupPoint, pickupInput, activeZone]);

  const resolvedDestZone = useMemo(() => {
    if (dropoffPoint) return dropoffPoint;
    const q = dropoffInput.trim().toLowerCase();
    if (!q) return ASHAIMAN_ZONES[(activeZone + 1) % ASHAIMAN_ZONES.length];
    return (
      ASHAIMAN_ZONES.find(z => z.label.toLowerCase().includes(q.split(' ')[0])) ||
      ASHAIMAN_ZONES[(activeZone + 1) % ASHAIMAN_ZONES.length]
    );
  }, [dropoffPoint, dropoffInput, activeZone]);

  const fallbackDistanceKm = calculateDistanceKm(
    selectedPickupZone.lat,
    selectedPickupZone.lng,
    resolvedDestZone.lat,
    resolvedDestZone.lng
  );
  const estDistanceKm = routeMetrics?.distanceKm ?? fallbackDistanceKm;
  const fareInfo = calculateFareGHS(
    estDistanceKm,
    serviceMode === 'parcel' ? 'parcel' : 'passenger'
  );
  const estDriverEtaMin =
    routeMetrics?.durationMin ??
    Math.max(2, Math.min(8, Math.round(fareInfo.estMinutes * 0.45)));

  // Open RoleSelection modal (optionally with contextual booking prompt)
  const openRoleSelection = useCallback((prompt?: string) => {
    setRolePromptMessage(prompt);
    setShowRoleModal(true);
  }, []);

  const handleRoleChosen = useCallback((role: RoleOption) => {
    setShowRoleModal(false);
    setRolePromptMessage(undefined);
    if (onSelectRole) {
      onSelectRole(role);
    } else {
      window.location.hash = role === 'passenger' ? '#/passenger-register' : '#/driver-register';
    }
  }, [onSelectRole]);

  // Restore saved pending_trip_draft after successful Passenger login/registration
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      const raw = sessionStorage.getItem(PENDING_TRIP_DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as PendingTripDraft;
      if (
        typeof draft.pickupZoneIdx === 'number' &&
        draft.pickupZoneIdx >= 0 &&
        draft.pickupZoneIdx < ASHAIMAN_ZONES.length &&
        typeof draft.dropoffName === 'string'
      ) {
        if (draft.pickupName && draft.pickupName !== ASHAIMAN_ZONES[draft.pickupZoneIdx].label) {
          skipNextPickupSyncRef.current = true;
        }
        setActiveZone(draft.pickupZoneIdx);
        setPickupInput(draft.pickupName || ASHAIMAN_ZONES[draft.pickupZoneIdx].label);
        setDropoffInput(draft.dropoffName);
        if (Number.isFinite(draft.pickupLat) && Number.isFinite(draft.pickupLng)) {
          setPickupPoint({
            lat: draft.pickupLat,
            lng: draft.pickupLng,
            label: draft.pickupName || ASHAIMAN_ZONES[draft.pickupZoneIdx].label,
          });
        }
        if (Number.isFinite(draft.dropoffLat) && Number.isFinite(draft.dropoffLng)) {
          setDropoffPoint({
            lat: draft.dropoffLat,
            lng: draft.dropoffLng,
            label: draft.dropoffName,
          });
        }
        if (draft.serviceMode === 'okada' || draft.serviceMode === 'parcel') {
          setServiceMode(draft.serviceMode);
        }
        if (typeof draft.recipientName === 'string') setRecipientName(draft.recipientName);
        if (typeof draft.recipientPhone === 'string') setRecipientPhone(draft.recipientPhone);
        if (typeof draft.packageNote === 'string') setPackageNote(draft.packageNote);
        if (draft.paymentMethodType) {
          const labels: Record<PaymentMethod['type'], string> = {
            mtn_momo: 'MTN MoMo',
            vodafone_cash: 'Vodafone Cash',
            cash: 'Cash',
          };
          setPaymentMethod(pm => ({
            ...pm,
            type: draft.paymentMethodType,
            label: labels[draft.paymentMethodType] || pm.label,
          }));
        }
        setRestoredDraft(draft);
        setActiveTab('route');
        sessionStorage.removeItem(PENDING_TRIP_DRAFT_KEY);
        showToast('✓ Trip restored! Tap Confirm Booking to dispatch.');
      }
    } catch {
      sessionStorage.removeItem(PENDING_TRIP_DRAFT_KEY);
    }
  }, [isAuthenticated, showToast]);

  // ─────────────────────────────────────────────────────────────────────────
  // Open Edit Profile – pre-fill form
  // ─────────────────────────────────────────────────────────────────────────
  const openEditProfile = () => {
    setEditForm({
      fullName:  localProfile?.fullName  || '',
      username:  localProfile?.username  || '',
      phone:     localProfile?.phone     || '',
      avatarUrl: localProfile?.avatarUrl || '',
    });
    setAvatarFile(null);
    setShowEditProfile(true);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Save Profile
  // ─────────────────────────────────────────────────────────────────────────
  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editForm.fullName.trim()) return;
    setEditSaving(true);

    let finalAvatarUrl = editForm.avatarUrl.trim() || undefined;

    // Direct upload to Supabase Storage ('avatars' bucket) if a file was selected
    if (avatarFile && isSupabaseConfigured && supabase) {
      try {
        const fileExt = avatarFile.name.split('.').pop() || 'jpg';
        const fileName = `${localProfile?.id || 'passenger'}-${Date.now()}.${fileExt}`;
        const filePath = `avatars/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, avatarFile, { upsert: true });

        if (!uploadError) {
          const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
          if (data?.publicUrl) {
            finalAvatarUrl = data.publicUrl;
          }
        }
      } catch (storageErr) {
        console.warn('Supabase storage upload error, falling back to local base64/preview:', storageErr);
      }
    }

    const updated: UserProfile = {
      ...(localProfile || {
        id: `local_${Date.now()}`,
        role: 'user' as const,
        createdAt: new Date().toISOString(),
      }),
      fullName:  editForm.fullName.trim(),
      username:  editForm.username.trim(),
      phone:     editForm.phone.trim(),
      avatarUrl: finalAvatarUrl,
    };

    // Persist locally immediately
    saveLocalPassengerProfile(updated);
    setLocalProfile(updated);

    // Sync to Supabase public.passengers (matched by user_id or email — never creates duplicates)
    let supabaseSaved = false;
    let supabaseErrMsg: string | null = null;
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        const effectiveUserId = user?.id || localProfile?.id;
        const effectiveEmail = (user?.email || localProfile?.email || '').trim().toLowerCase() || null;

        const cleanedUsername = updated.username
          ? updated.username.replace(/^@+/, '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
          : null;
        const updatePayload: Record<string, unknown> = {
          full_name:    updated.fullName,
          username:     cleanedUsername,
          phone_number: updated.phone || null,
        };
        if (effectiveEmail) updatePayload.email = effectiveEmail;
        if (finalAvatarUrl !== undefined) updatePayload.avatar_url = finalAvatarUrl;

        // Single source of truth: public.profiles (backing table for public.passengers view)
        if (effectiveUserId) {
          const { data: existingProf } = await supabase
            .from('profiles')
            .select('id')
            .eq('id', effectiveUserId)
            .maybeSingle();

          if (existingProf?.id) {
            const { data: updatedRow, error: updErr } = await supabase
              .from('profiles')
              .update({
                ...updatePayload,
                user_id: effectiveUserId,
              })
              .eq('id', effectiveUserId)
              .select('id')
              .maybeSingle();
            if (updErr) throw updErr;
            if (!updatedRow) {
              throw new Error('Could not update passenger profile (0 rows matched — check RLS UPDATE policy on public.profiles).');
            }
            supabaseSaved = true;
          } else {
            const { error: insErr } = await supabase
              .from('profiles')
              .insert({
                id: effectiveUserId,
                user_id: effectiveUserId,
                ...updatePayload,
              });
            if (insErr) throw insErr;
            supabaseSaved = true;
          }
        }

        // Also keep Supabase Auth user_metadata in sync
        await supabase.auth.updateUser({
          data: {
            full_name: updated.fullName,
            username: updated.username,
            phone: updated.phone,
            avatar_url: finalAvatarUrl,
          },
        }).catch(() => {});
      } catch (err: any) {
        supabaseErrMsg = err?.message || 'Failed to sync profile to Supabase.';
        console.error('[PassengerMapScreen] public.passengers update failed:', err);
      }
    }

    setEditSaving(false);
    if (supabaseErrMsg) {
      showToast(`⚠️ Saved locally, but cloud sync failed: ${supabaseErrMsg}`);
      return;
    }
    setShowEditProfile(false);
    showToast(supabaseSaved ? '✓ Profile synced to SafMove!' : '✓ Profile updated locally!');
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Sign Out
  // ─────────────────────────────────────────────────────────────────────────
  const handleSignOut = async () => {
    clearLocalPassengerProfile();
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    if (onSignOut) {
      onSignOut();
    } else {
      // Fallback: reload to landing
      window.location.hash = '';
      window.location.reload();
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Save payment
  // ─────────────────────────────────────────────────────────────────────────
  const handleSavePayment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPaymentSaving(true);
    await new Promise(r => setTimeout(r, 600));
    setPaymentMethod(pm => ({ ...pm, phone: paymentInput }));
    setPaymentSaving(false);
    setShowPayment(false);
    showToast('✓ Payment method saved!');
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Add Saved Place
  // ─────────────────────────────────────────────────────────────────────────
  const handleAddPlace = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newPlaceLabel.trim() || !newPlaceAddress.trim()) return;
    const newPlace: SavedPlace = {
      id: Date.now().toString(),
      label: newPlaceLabel.trim(),
      address: newPlaceAddress.trim(),
      emoji: '📌',
    };
    setSavedPlaces(prev => [...prev, newPlace]);
    setNewPlaceLabel('');
    setNewPlaceAddress('');
    showToast('✓ Place saved!');
  };

  // ── 1. Realtime Subscription for Passenger's Active Trip ───────────────────
  useEffect(() => {
    if (!supabase || !activeRide?.id) return;

    const tripId = activeRide.id;
    console.log('📡 Passenger subscribing to live updates for trip:', tripId);

    const channel = supabase
      .channel(`passenger_trip_tracker_${tripId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'trips',
          filter: `id=eq.${tripId}`,
        },
        (payload) => {
          const updatedTrip = payload.new as any;
          console.log('🔔 Live trip update received by passenger:', updatedTrip);
          if (!updatedTrip) return;

          if (updatedTrip.status === 'accepted' || updatedTrip.status === 'arriving') {
            setActiveRide((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                driverName: updatedTrip.driverName || 'SafMove Verified Rider',
                driverPlate: updatedTrip.driverPlate || '',
                driverPhone: updatedTrip.driverPhone,
                helmetPin: updatedTrip.start_pin || updatedTrip.liveShareToken || prev.helmetPin,
                status: updatedTrip.status === 'arriving' ? 'on_way' : 'accepted',
                progress: updatedTrip.status === 'arriving' ? 35 : 20,
              };
            });
            showToast(updatedTrip.status === 'arriving' ? '🛵 Driver is arriving at your pickup!' : '✅ Driver accepted your ride!');
          } else if (updatedTrip.status === 'in_progress') {
            setActiveRide((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                status: 'in_trip',
                progress: 60,
              };
            });
            showToast('🛵 Trip started! Riding safely with SafMove.');
          } else if (updatedTrip.status === 'completed') {
            setActiveRide((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                progress: 100,
              };
            });
            showToast('🎉 Trip completed! Thank you for riding with SafMove.');
            setTimeout(() => {
              setActiveRide(null);
            }, 4000);
          } else if (updatedTrip.status === 'cancelled') {
            setActiveRide(null);
            showToast('❌ Trip was cancelled.');
          }
        }
      )
      .subscribe();

    return () => {
      if (supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [activeRide?.id, showToast]);

  // ─────────────────────────────────────────────────────────────────────────
  // Book / cancel ride — Guest intercept + Real Supabase Trips Table Integration
  // ─────────────────────────────────────────────────────────────────────────
  const handleBookRide = async () => {
    const zone = selectedPickupZone;
    const dest = resolvedDestZone;
    const calculatedFare = restoredDraft?.estimatedFare ?? fareInfo.fare;
    const estDistance = restoredDraft?.estimatedDistanceKm ?? estDistanceKm;
    const estEta = restoredDraft?.estimatedDurationMin ?? fareInfo.estMinutes;

    // Lazy Registration intercept: unauthenticated guests save draft & choose role
    if (!isAuthenticated) {
      const draft: PendingTripDraft = {
        pickupZoneIdx: activeZone,
        pickupName: pickupInput.trim() || zone.label || ASHAIMAN_ZONES[activeZone].label,
        pickupLat: zone.lat,
        pickupLng: zone.lng,
        dropoffName: dropoffInput.trim() || dest.label || ASHAIMAN_ZONES[(activeZone + 1) % ASHAIMAN_ZONES.length].label,
        dropoffLat: dest.lat,
        dropoffLng: dest.lng,
        serviceMode,
        estimatedFare: calculatedFare,
        estimatedDistanceKm: estDistance,
        estimatedDurationMin: estEta,
        paymentMethodType: paymentMethod.type,
        recipientName: serviceMode === 'parcel' ? recipientName.trim() || undefined : undefined,
        recipientPhone: serviceMode === 'parcel' ? recipientPhone.trim() || undefined : undefined,
        packageNote: serviceMode === 'parcel' ? packageNote.trim() || undefined : undefined,
        savedAt: new Date().toISOString(),
      };
      try {
        sessionStorage.setItem(PENDING_TRIP_DRAFT_KEY, JSON.stringify(draft));
      } catch (err) {
        console.warn('Could not save pending_trip_draft to sessionStorage:', err);
      }
      openRoleSelection(
        `Sign in or register to confirm your ${serviceMode === 'parcel' ? 'parcel delivery' : 'Okada ride'} (${draft.pickupName} → ${draft.dropoffName}).`
      );
      return;
    }

    // Authenticated booking — clear any restored draft banner/storage
    setRestoredDraft(null);
    try {
      sessionStorage.removeItem(PENDING_TRIP_DRAFT_KEY);
    } catch {
      // ignore
    }

    const pin = Math.floor(1000 + Math.random() * 9000).toString();

    // Initial local active ride state
    setActiveRide({
      pickupName: pickupInput.trim() || zone.label || ASHAIMAN_ZONES[activeZone].label,
      pickupLat: zone.lat,
      pickupLng: zone.lng,
      dropoffName: dropoffInput.trim() || dest.label || ASHAIMAN_ZONES[(activeZone + 1) % ASHAIMAN_ZONES.length].label,
      dropoffLat: dest.lat,
      dropoffLng: dest.lng,
      driverName: 'Searching for nearby rider...',
      driverLat: zone.lat + 0.002,
      driverLng: zone.lng - 0.001,
      helmetPin: `#${pin}`,
      fare: calculatedFare,
      etaMin: estEta,
      distKm: estDistance,
      progress: 0,
      status: 'searching',
    });

    // Switch to route tab immediately
    setActiveTab('route');

    // Real Supabase Insert with idempotent client_request_id
    if (supabase) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showToast('⚠️ You appear offline — reconnect and tap Order Ride again.');
        return;
      }
      if (!pendingClientRequestIdRef.current) {
        pendingClientRequestIdRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`;
      }
      const clientRequestId = pendingClientRequestIdRef.current;

      try {
        const passengerId = localProfile!.id;
        const passengerName = displayName;
        const passengerPhone = localProfile?.phone || '+233 24 123 4567';

        const insertPayload: Record<string, unknown> = {
          userId: passengerId,
          user_id: passengerId,
          userName: passengerName,
          userPhone: passengerPhone,
          client_request_id: clientRequestId,
          serviceType: serviceMode === 'parcel' ? 'parcel' : 'passenger',
          pickupLocation: {
            address: pickupInput.trim() || zone.label,
            lat: zone.lat,
            lng: zone.lng,
          },
          dropoffLocation: {
            address: dropoffInput.trim() || dest.label,
            lat: dest.lat,
            lng: dest.lng,
          },
          distanceKm: estDistance,
          estDurationMinutes: estEta,
          fareGHS: calculatedFare,
          fare_amount: calculatedFare,
          ...(serviceMode === 'parcel' && recipientName.trim() ? { recipientName: recipientName.trim() } : {}),
          ...(serviceMode === 'parcel' && recipientPhone.trim() ? { recipientPhone: recipientPhone.trim() } : {}),
          ...(serviceMode === 'parcel' && packageNote.trim() ? { packageDescription: packageNote.trim() } : {}),
          paymentMethod: paymentMethod.type === 'cash' ? 'cash' : 'momo',
          paymentStatus: 'pending',
          status: 'requested',
          liveShareToken: pin,
          start_pin: pin,
        };

        let { data, error } = await supabase
          .from('trips')
          .insert(insertPayload)
          .select()
          .single();

        // If public.trips doesn't have start_pin column yet, retry cleanly with liveShareToken
        if (error && (error.message || '').toLowerCase().includes('start_pin')) {
          const { start_pin: _omit, ...fallbackPayload } = insertPayload as Record<string, unknown>;
          const retry = await supabase
            .from('trips')
            .insert(fallbackPayload)
            .select()
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (error) {
          // Graceful duplicate protection if user retried after a flaky network drop
          if (error.code === '23505') {
            const { data: existing } = await supabase
              .from('trips')
              .select('id')
              .eq('client_request_id', clientRequestId)
              .maybeSingle();
            if (existing?.id) {
              setActiveRide((prev) => (prev ? { ...prev, id: existing.id } : null));
              pendingClientRequestIdRef.current = null;
              showToast('📡 Trip already dispatched to verified online riders!');
              return;
            }
          }
          console.error('❌ Failed to insert live trip into Supabase:', error);
          showToast('⚠️ Dispatch saved locally; cloud sync failed.');
        } else if (data) {
          pendingClientRequestIdRef.current = null;
          console.log('✅ Real trip requested in Supabase, ID:', data.id);
          setActiveRide((prev) => (prev ? { ...prev, id: data.id } : null));
          showToast('📡 Dispatch broadcasted to verified online riders!');
        }
      } catch (err: any) {
        console.error('❌ Exception booking real ride:', err);
      }
    }
  };

  const handleCancelRide = async () => {
    if (supabase && activeRide?.id) {
      try {
        await supabase
          .from('trips')
          .update({
            status: 'cancelled',
            updatedAt: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', activeRide.id);
        console.log('✅ Cancelled live trip:', activeRide.id);
      } catch (err) {
        console.error('Failed to cancel trip in Supabase:', err);
      }
    }
    setActiveRide(null);
    showToast('Ride cancelled.');
  };

  // Real SOS trigger -> writes to public.sos_alerts (shows live in AdminPortal SOS tab)
  const handleTriggerSOS = async () => {
    if (!activeRide || sosSending) return;
    setSosSending(true);
    try {
      await SafMoveAPI.triggerSOS({
        tripId: activeRide.id || `trip-live-${Date.now()}`,
        triggeredBy: 'user',
        personName: displayName,
        personPhone: localProfile?.phone || 'Not provided',
        currentLocationName: `${activeRide.pickupName} → ${activeRide.dropoffName}`,
        lat: activeRide.pickupLat,
        lng: activeRide.pickupLng,
      });
      showToast('🚨 SOS alert sent to Ashaiman Dispatch!');
    } catch {
      showToast('Could not send SOS online — call 191 / 112 immediately.');
    } finally {
      setSosSending(false);
    }
  };

  const handleShareWhatsApp = () => {
    if (!activeRide) return;
    const msg = encodeURIComponent(
      `SafMove Live Trip (Ashaiman)\n` +
      `Rider: ${activeRide.driverName}\n` +
      `Plate: ${activeRide.driverPlate || 'Assigned on arrival'}\n` +
      `Route: ${activeRide.pickupName} → ${activeRide.dropoffName}\n` +
      `Ride PIN: ${activeRide.helmetPin}\n` +
      `Emergency Hotline: 191 / 112`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  // Quick-destination pill handler: select hub on Home card & prefill dropoff + coords
  const handleZonePill = (idx: number) => {
    const hub = ASHAIMAN_ZONES[idx];
    setSelectedQuickDest(idx);
    setDropoffInput(hub.label);
    setDropoffPoint({ lat: hub.lat, lng: hub.lng, label: hub.label });
  };

  // ── Nav items ──────────────────────────────────────────────────────────────
  const NAV_ITEMS: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id:'home', label:'Home',
      icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="w-5 h-5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> },
    { id:'route', label:'Route',
      icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="w-5 h-5"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M6 17V7a4 4 0 0 1 4-4h4"/><path d="M18 7v10a4 4 0 0 1-4 4H8"/></svg> },
    { id:'profile', label:'Profile',
      icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="w-5 h-5"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg> },
  ];

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HOME VIEW
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const renderHomeView = () => {
    const quickDestHub = selectedQuickDest !== null ? ASHAIMAN_ZONES[selectedQuickDest] : null;

    return (
    <div className="flex-1 overflow-y-auto pb-24">
      <div className="max-w-xl mx-auto px-4 md:px-6 pt-5 space-y-5">

        {/* Search input */}
        <div className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={glassBright}>
          <svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" className="w-4 h-4 flex-shrink-0"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input id="pms-driver-search" type="text" placeholder="Search destination or driver username…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="flex-1 bg-transparent text-sm text-white placeholder-white/30 outline-none" />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="text-white/30 hover:text-white/60" aria-label="Clear">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>

        {/* Service mode switcher */}
        <div className="rounded-2xl p-1.5 flex gap-1" style={glass}>
          {([{ id: 'okada' as const, label: 'Okada Ride', emoji: '🛵' }, { id: 'parcel' as const, label: 'Parcel Express', emoji: '📦' }]).map(({ id, label, emoji }) => (
            <button key={id} id={`pms-service-${id}`} onClick={() => setServiceMode(id)}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm transition-all duration-200 active:scale-95"
              style={serviceMode === id ? { background: YELLOW, color: '#111827', boxShadow: '0 4px 20px rgba(250,204,21,0.40)' } : { color: 'rgba(255,255,255,0.50)' }}>
              <span className="text-base leading-none">{emoji}</span><span>{label}</span>
            </button>
          ))}
        </div>

        {/* Zone quick-pills — updates the "Where to?" card below */}
        <div>
          <p className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-2.5 px-0.5">Quick Destinations</p>
          <div className="flex flex-wrap gap-2">
            {ASHAIMAN_ZONES.map(({ label, emoji }, i) => (
              <button key={label} id={`pms-zone-${label.toLowerCase().replace(/\s+/g, '-')}`}
                onClick={() => handleZonePill(i)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-all duration-200 active:scale-95"
                style={selectedQuickDest === i
                  ? { background: YELLOW, color: '#111827', boxShadow: '0 3px 14px rgba(250,204,21,0.38)' }
                  : { ...glassBright, color: 'rgba(255,255,255,0.65)' }
                }>
                <span>{emoji}</span><span className="whitespace-nowrap">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Conditional: Active trip card OR idle "where to?" prompt */}
        {activeRide ? (
          <div className="rounded-3xl overflow-hidden" style={{ ...glassBright, boxShadow: '0 16px 50px rgba(0,0,0,0.45)' }}>
            <div style={{ height: 4, background: `linear-gradient(90deg,${YELLOW},#f5b800)` }} />
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <svg viewBox="0 0 24 24" fill="none" stroke={YELLOW} strokeWidth="2.5" strokeLinecap="round" className="w-3.5 h-3.5"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5" fill={YELLOW} stroke="none"/></svg>
                  <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: YELLOW }}>
                    {activeRide.pickupName.toUpperCase()} ➔ {activeRide.dropoffName.toUpperCase()}
                  </span>
                </div>
                <span className="text-[9px] font-black px-2 py-0.5 rounded-full" style={{
                  background: activeRide.status === 'searching' ? 'rgba(250,204,21,0.15)' : 'rgba(16,185,129,0.15)',
                  color: activeRide.status === 'searching' ? YELLOW : '#10b981',
                  border: `1px solid ${activeRide.status === 'searching' ? 'rgba(250,204,21,0.30)' : 'rgba(16,185,129,0.30)'}`,
                }}>
                  {activeRide.status === 'searching' ? '◎ SEARCHING' : activeRide.status === 'accepted' ? '✓ ACCEPTED' : '● ON WAY'}
                </span>
              </div>

              <div>
                <h3 className="text-xl font-extrabold text-white leading-tight" style={{ letterSpacing: '-0.4px' }}>{activeRide.driverName}</h3>
                <p className="text-[11px] text-white/40 font-medium mt-0.5">
                  SafMove Verified Rider · {activeRide.driverPlate ? `${activeRide.driverPlate} · ` : ''}Helmet PIN <span style={{ color: YELLOW }}>{activeRide.helmetPin}</span>
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Dest', value: activeRide.dropoffName.split(' ')[0], icon: <svg viewBox="0 0 24 24" fill="none" stroke={YELLOW} strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5" fill={YELLOW} stroke="none"/></svg> },
                  { label: 'ETA', value: `${activeRide.etaMin} min`, icon: <svg viewBox="0 0 24 24" fill="none" stroke={YELLOW} strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> },
                  { label: 'Dist', value: `${activeRide.distKm} km`, icon: <svg viewBox="0 0 24 24" fill="none" stroke={YELLOW} strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><path d="M3 12h18M3 6h18M3 18h18"/></svg> },
                ].map(({ label, value, icon }) => (
                  <div key={label} className="flex flex-col items-center rounded-xl p-2.5 gap-1" style={{ background: 'rgba(255,255,255,0.05)' }}>
                    {icon}<p className="text-[9px] text-white/40 font-semibold">{label}</p><p className="text-xs font-extrabold text-white">{value}</p>
                  </div>
                ))}
              </div>

              {/* Progress */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold text-white/50">Trip progress</span>
                  <span className="text-[11px] font-extrabold" style={{ color: YELLOW }}>{activeRide.progress}%</span>
                </div>
                <div className="relative w-full h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                  <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-700" style={{ width: `${activeRide.progress}%`, background: `linear-gradient(90deg,${YELLOW},#f5b800)`, boxShadow: '0 0 8px rgba(250,204,21,0.60)' }} />
                  {activeRide.progress > 0 && <div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-all duration-700" style={{ left: `calc(${activeRide.progress}% - 6px)` }} />}
                </div>
              </div>

              {/* 4-Digit Ride PIN + actions (fare-free pilot) */}
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <p className="text-[10px] text-white/50 font-semibold uppercase tracking-wider">Pickup PIN — Share with your rider</p>
                  <p className="text-lg font-black tracking-[0.22em]" style={{ color: YELLOW }}>{String(activeRide.helmetPin).replace(/^#/, '')}</p>
                </div>
                <button onClick={() => setActiveTab('route')}
                  className="px-4 py-2.5 rounded-2xl font-black text-xs transition-all active:scale-95"
                  style={{ background: YELLOW, color: '#111827' }}>
                  View on Map
                </button>
                <button onClick={handleCancelRide}
                  className="px-4 py-2.5 rounded-2xl font-black text-xs transition-all active:scale-95"
                  style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.30)' }}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl overflow-hidden" style={{ ...glassBright, boxShadow: '0 16px 50px rgba(0,0,0,0.45)' }}>
            <div style={{ height: 4, background: `linear-gradient(90deg,${YELLOW},#f5b800)` }} />
            <div className="p-5 space-y-3 text-center">
              <p className="text-lg font-extrabold text-white">
                {quickDestHub ? `Heading to ${quickDestHub.label}` : 'Where to?'}
              </p>
              <p className="text-xs text-white/45 font-medium">
                {quickDestHub
                  ? `${pickupInput.trim() || ASHAIMAN_ZONES[activeZone].label} → ${quickDestHub.label} • ${serviceMode === 'parcel' ? 'Parcel Express' : 'Okada Ride'}`
                  : 'Tap a destination above or go to Route tab'}
              </p>
              <button
                id="pms-home-route-cta"
                onClick={() => {
                  if (quickDestHub) {
                    setDropoffInput(quickDestHub.label);
                  }
                  setActiveTab('route');
                }}
                className="px-6 py-3 rounded-2xl font-black text-sm transition-all active:scale-95 mx-auto"
                style={{ background: YELLOW, color: '#111827', boxShadow: '0 8px 24px rgba(250,204,21,0.40)' }}
              >
                {quickDestHub ? 'Continue to Route' : '🛵 Request SafMove Ride'}
              </button>
            </div>
          </div>
        )}

        {/* Promo banner */}
        <div className="relative rounded-2xl overflow-hidden h-32 flex-shrink-0">
          <img src="/display.png" alt="SafMove Ashaiman" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,rgba(2,6,23,0.82) 0%,rgba(2,6,23,0.28) 100%)' }} />
          <div className="absolute inset-0 flex flex-col justify-center px-5">
            <span className="text-[10px] font-black tracking-widest uppercase mb-1" style={{ color: YELLOW }}>SafMove · Ashaiman</span>
            <p className="text-white font-extrabold text-base leading-tight">Ride safe across<br/>Ashaiman zones 🛵</p>
          </div>
        </div>
      </div>
    </div>
    );
  };

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ROUTE VIEW — Responsive split layout (sidebar on md+, stacked on mobile)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const renderRouteView = () => {
    const zone = selectedPickupZone;
    const dest = resolvedDestZone;
    const pickupText = pickupInput.trim();
    const dropoffText = dropoffInput.trim();
    const hasRouteInputs = Boolean(pickupText && dropoffText);
    const displayDistKm = activeRide ? activeRide.distKm : (routeMetrics?.distanceKm ?? restoredDraft?.estimatedDistanceKm ?? fallbackDistanceKm);
    const displayEtaMin = activeRide ? activeRide.etaMin : (routeMetrics?.durationMin ?? restoredDraft?.estimatedDurationMin ?? estDriverEtaMin);

    return (
      <div className="flex-1 flex flex-col md:flex-row md:items-stretch gap-4 md:gap-5 min-h-0 px-4 md:px-6 pt-4 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] md:pb-6 overflow-y-auto md:overflow-hidden">
        {/* Left booking sidebar (constrained max-w-md on desktop) */}
        <aside className="w-full md:w-full md:max-w-md md:flex-shrink-0 flex flex-col gap-3 md:overflow-y-auto md:pr-1">
          <div className="rounded-3xl p-4 sm:p-5 space-y-3.5" style={{ ...glassBright, boxShadow: '0 16px 50px rgba(0,0,0,0.40)' }}>
            {/* Top accent line */}
            <div className="h-1 w-14 rounded-full" style={{ background: `linear-gradient(90deg,${YELLOW},#f5b800)` }} />

            {/* Restored trip draft banner after Passenger login/registration */}
            {restoredDraft && !activeRide && (
              <div
                id="pms-restored-draft-banner"
                className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
                style={{
                  background: 'rgba(250,204,21,0.14)',
                  border: '1px solid rgba(250,204,21,0.40)',
                }}
              >
                <p className="text-xs font-bold text-white leading-snug">
                  <span style={{ color: YELLOW }}>Trip restored:</span> {restoredDraft.pickupName} → {restoredDraft.dropoffName}
                </p>
                <button
                  type="button"
                  onClick={() => setRestoredDraft(null)}
                  className="text-white/50 hover:text-white text-xs font-bold flex-shrink-0 p-1"
                  aria-label="Dismiss restored draft"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Service Mode toggle pill */}
            <div className="rounded-2xl p-1 flex gap-1" style={{ background: 'rgba(2,6,23,0.45)', border: '1px solid rgba(255,255,255,0.06)' }}>
              {([
                { id: 'okada' as const, label: 'Okada Ride', emoji: '🛵' },
                { id: 'parcel' as const, label: 'Parcel Express', emoji: '📦' },
              ]).map(({ id, label, emoji }) => {
                const active = serviceMode === id;
                return (
                  <button
                    key={id}
                    id={`pms-route-service-${id}`}
                    type="button"
                    onClick={() => setServiceMode(id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 active:scale-95"
                    style={
                      active
                        ? { background: YELLOW, color: '#111827', boxShadow: '0 4px 16px rgba(250,204,21,0.35)' }
                        : { color: 'rgba(255,255,255,0.58)' }
                    }
                  >
                    <span>{emoji}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Pickup (A) + Swap Route (⇅) + Dropoff (B) with Mapbox autocomplete */}
            <div className="relative space-y-2.5">
              <LocationSearchInput
                id="pms-pickup-input"
                clearBtnId="pms-pickup-clear-btn"
                variant="pickup"
                value={pickupInput}
                placeholder="Pickup location…"
                onChange={(val) => {
                  setPickupInput(val);
                  if (!val.trim()) setPickupPoint(null);
                }}
                onSelect={(loc) => {
                  const matchedIdx = ASHAIMAN_ZONES.findIndex(
                    (h) => h.label.toLowerCase() === loc.name.toLowerCase()
                  );
                  if (matchedIdx >= 0) {
                    skipNextPickupSyncRef.current = true;
                    setActiveZone(matchedIdx);
                  }
                  setPickupPoint({ lat: loc.lat, lng: loc.lng, label: loc.name });
                }}
                onClear={() => {
                  setPickupInput('');
                  setPickupPoint(null);
                  setRouteMetrics(null);
                }}
              />

              {/* Swap Route button positioned between A and B */}
              <button
                id="pms-swap-route-btn"
                type="button"
                onClick={handleSwapRoute}
                aria-label="Swap pickup and destination"
                title="Swap route"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 active:scale-90 hover:brightness-110 shadow-lg"
                style={{
                  background: '#1e293b',
                  border: `1.5px solid rgba(250,204,21,0.55)`,
                  color: YELLOW,
                }}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>

              <LocationSearchInput
                id="pms-dropoff-input"
                clearBtnId="pms-dropoff-clear-btn"
                variant="dropoff"
                value={dropoffInput}
                placeholder="Destination…"
                onChange={(val) => {
                  setDropoffInput(val);
                  if (!val.trim()) setDropoffPoint(null);
                }}
                onSelect={(loc) => {
                  setDropoffPoint({ lat: loc.lat, lng: loc.lng, label: loc.name });
                }}
                onClear={() => {
                  setDropoffInput('');
                  setDropoffPoint(null);
                  setRouteMetrics(null);
                }}
              />
            </div>

            {/* Compact optional Parcel Express details */}
            {serviceMode === 'parcel' && (
              <div
                id="pms-parcel-fields"
                className="rounded-2xl p-3 space-y-2.5"
                style={{ background: 'rgba(250,204,21,0.06)', border: '1px solid rgba(250,204,21,0.20)' }}
              >
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: YELLOW }}>
                  Parcel Details <span className="text-white/35 normal-case tracking-normal font-medium">(optional)</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    id="pms-recipient-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Recipient name"
                    className="w-full min-w-0 rounded-xl px-3 py-2 text-xs text-white placeholder-white/35 font-semibold outline-none"
                    style={{ background: 'rgba(2,6,23,0.45)', border: '1px solid rgba(255,255,255,0.10)' }}
                  />
                  <input
                    id="pms-recipient-phone"
                    type="tel"
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="Recipient phone"
                    className="w-full min-w-0 rounded-xl px-3 py-2 text-xs text-white placeholder-white/35 font-semibold outline-none"
                    style={{ background: 'rgba(2,6,23,0.45)', border: '1px solid rgba(255,255,255,0.10)' }}
                  />
                </div>
                <input
                  id="pms-package-note"
                  type="text"
                  value={packageNote}
                  onChange={(e) => setPackageNote(e.target.value)}
                  placeholder="Package note (e.g. Fragile, call on arrival)"
                  className="w-full min-w-0 rounded-xl px-3 py-2 text-xs text-white placeholder-white/35 font-semibold outline-none"
                  style={{ background: 'rgba(2,6,23,0.45)', border: '1px solid rgba(255,255,255,0.10)' }}
                />
              </div>
            )}

            {/* Ashaiman Hubs quick-pills */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/35 mb-1.5">Ashaiman Hubs</p>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ASHAIMAN_ZONES.map((hub) => {
                  const isSelectedDest = dropoffInput.trim().toLowerCase() === hub.label.toLowerCase();
                  return (
                    <button
                      key={hub.label}
                      type="button"
                      onClick={() => {
                        setDropoffInput(hub.label);
                        setDropoffPoint({ lat: hub.lat, lng: hub.lng, label: hub.label });
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex-shrink-0 transition-all active:scale-95"
                      style={
                        isSelectedDest
                          ? { background: YELLOW, color: '#111827' }
                          : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.72)' }
                      }
                    >
                      <span>{hub.emoji}</span>
                      <span>{hub.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Route Distance & ETA + CTA (no fare display) */}
            <div className="rounded-2xl p-3.5 space-y-3" style={{ background: 'rgba(2,6,23,0.45)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] text-white/40 font-semibold uppercase tracking-wide">
                    {activeRide ? 'Live trip' : 'Route estimate'}
                  </p>
                  <p className="text-base sm:text-lg font-black text-white leading-tight truncate">
                    {activeRide || hasRouteInputs
                      ? `${displayDistKm} km • ${displayEtaMin} min trip`
                      : 'Select pickup & destination'}
                  </p>
                  <p className="text-[11px] text-white/55 font-semibold mt-0.5 truncate">
                    {activeRide
                      ? `${activeRide.pickupName} → ${activeRide.dropoffName}`
                      : hasRouteInputs
                        ? `${pickupText} → ${dropoffText}`
                        : 'Choose Ashaiman hubs or type addresses'}
                  </p>
                </div>
                {activeRide ? (
                  <button
                    onClick={handleCancelRide}
                    className="px-4 py-3 rounded-2xl font-black text-sm transition-all active:scale-95 whitespace-nowrap flex-shrink-0"
                    style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.30)' }}
                  >
                    Cancel Ride
                  </button>
                ) : (
                  <button
                    id="pms-route-book-btn"
                    onClick={handleBookRide}
                    disabled={!hasRouteInputs}
                    className="px-5 py-3.5 rounded-2xl font-black text-sm transition-all active:scale-95 whitespace-nowrap flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ background: YELLOW, color: '#111827', boxShadow: hasRouteInputs ? '0 8px 24px rgba(250,204,21,0.40)' : 'none' }}
                  >
                    {restoredDraft ? 'Confirm Booking' : 'Order Ride'}
                  </button>
                )}
              </div>

              {/* Status & Trust row */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 flex-wrap">
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold"
                  style={{ color: '#34d399' }}
                >
                  <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Verified riders • Safe transit</span>
                </span>
                {activeRide ? (
                  <span className="text-[10px] font-black px-2.5 py-1 rounded-full" style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.30)', color: '#10b981' }}>
                    ● {activeRide.status === 'searching' ? 'Searching…' : activeRide.status === 'accepted' ? 'Accepted' : 'On way'}
                  </span>
                ) : (
                  <span
                    className="text-[10px] font-bold px-2.5 py-1 rounded-full"
                    style={{
                      background: nearbyDrivers.length > 0 ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.06)',
                      color: nearbyDrivers.length > 0 ? '#10b981' : 'rgba(255,255,255,0.55)',
                    }}
                  >
                    {nearbyDrivers.length === 0
                      ? '0 riders online'
                      : `${nearbyDrivers.length} rider${nearbyDrivers.length === 1 ? '' : 's'} online`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Active ride progress & safety card inside sidebar */}
          {activeRide && (
            <div className="rounded-2xl p-4 space-y-3" style={glassBright}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-extrabold text-white">{activeRide.driverName}</p>
                  <p className="text-[10px] text-white/45 font-medium">
                    {activeRide.driverPlate ? `${activeRide.driverPlate}` : 'SafMove Verified Rider'}
                  </p>
                </div>
                <span className="text-xs font-black" style={{ color: YELLOW }}>{activeRide.progress}%</span>
              </div>
              {(activeRide.status === 'accepted' || activeRide.status === 'on_way') && (
                <div
                  className="flex items-center justify-between px-3 py-2 rounded-xl border"
                  style={{ background: 'rgba(250,204,21,0.10)', borderColor: 'rgba(250,204,21,0.35)' }}
                >
                  <span className="text-[11px] font-bold text-white/80">Pickup PIN — Share with your rider</span>
                  <span className="text-base font-black tracking-[0.2em]" style={{ color: YELLOW }}>
                    {String(activeRide.helmetPin).replace(/^#/, '')}
                  </span>
                </div>
              )}
              <div className="relative w-full h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-700" style={{ width: `${activeRide.progress}%`, background: `linear-gradient(90deg,${YELLOW},#f5b800)` }} />
              </div>
              <div className="flex justify-between text-[9px] text-white/35 font-semibold">
                <span>{activeRide.pickupName}</span>
                <span>{activeRide.dropoffName}</span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  id="pms-active-sos-btn"
                  type="button"
                  disabled={sosSending}
                  onClick={handleTriggerSOS}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-black transition-all active:scale-95 disabled:opacity-60"
                  style={{ background: 'rgba(239,68,68,0.18)', color: '#f87171', border: '1px solid rgba(239,68,68,0.40)' }}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{sosSending ? 'Sending SOS…' : 'SOS Alert'}</span>
                </button>
                <button
                  id="pms-active-share-btn"
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-black transition-all active:scale-95"
                  style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)' }}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share Trip</span>
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Right decoupled map container — fills remaining screen on desktop */}
        <section
          aria-label="Live ride map"
          className="flex-1 relative rounded-3xl overflow-hidden min-h-[340px] md:min-h-0"
          style={{ border: '1px solid rgba(255,255,255,0.07)', boxShadow: '0 20px 60px rgba(0,0,0,0.55)' }}
        >
          {/* Overlay route badge */}
          {activeRide ? (
            <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2 px-3 py-2 rounded-2xl max-w-[75%]" style={{ ...glass, pointerEvents: 'none' }}>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: YELLOW }} />
              <span className="text-xs font-bold text-white truncate">{activeRide.pickupName}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" className="w-3 h-3 flex-shrink-0"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
              <span className="text-xs font-bold text-white truncate">{activeRide.dropoffName}</span>
              <span className="w-2 h-2 rounded-full bg-rose-500 flex-shrink-0" />
            </div>
          ) : (
            <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2 px-3 py-2 rounded-2xl max-w-[75%]" style={{ ...glass, pointerEvents: 'none' }}>
              <span className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />
              <span className="text-xs font-bold text-white truncate">
                {hasRouteInputs ? `${pickupText} → ${dropoffText}` : 'Enter pickup & destination'}
              </span>
            </div>
          )}

          {/* Service badge */}
          <div className="absolute top-3 right-3 z-[1000] px-3 py-2 rounded-xl" style={glass}>
            <span className="text-[11px] font-black" style={{ color: YELLOW }}>{serviceMode === 'okada' ? '🛵 Okada' : '📦 Parcel'}</span>
          </div>

          {/* Floating GPS Re-center button (ready for real map API wiring) */}
          <button
            id="pms-map-recenter-btn"
            type="button"
            onClick={handleRecenterMap}
            aria-label="Re-center map on current location"
            title="Re-center map"
            className="absolute bottom-4 right-4 z-[1000] w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-200 active:scale-90 hover:brightness-110 shadow-xl"
            style={{
              ...glassBright,
              color: YELLOW,
              border: '1px solid rgba(250,204,21,0.35)',
            }}
          >
            <LocateFixed className="w-5 h-5" />
          </button>

          {/* Clean decoupled map slot/wrapper powered by Mapbox GL JS */}
          <div
            ref={mapContainerRef}
            data-map-slot="safmove-main-map"
            data-map-provider="mapbox"
            className="w-full h-full min-h-[340px]"
          >
            <LiveMapView
              ref={liveMapRef}
              pickup={
                activeRide
                  ? { lat: activeRide.pickupLat, lng: activeRide.pickupLng, label: activeRide.pickupName }
                  : pickupPoint
                    ? { ...pickupPoint, label: pickupText || pickupPoint.label }
                    : null
              }
              destination={
                activeRide
                  ? { lat: activeRide.dropoffLat, lng: activeRide.dropoffLng, label: activeRide.dropoffName }
                  : dropoffPoint
                    ? { ...dropoffPoint, label: dropoffText || dropoffPoint.label }
                    : null
              }
              nearbyDrivers={activeRide ? [] : nearbyDrivers}
              activeDriver={
                activeRide
                  ? { lat: activeRide.driverLat, lng: activeRide.driverLng, label: activeRide.driverName }
                  : null
              }
              onRouteComputed={handleRouteComputed}
              onRecenterFeedback={showToast}
            />
          </div>
        </section>
      </div>
    );
  };

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PROFILE VIEW
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const ProfileView = () => (
    <div className="flex-1 overflow-y-auto pb-24">
      <div className="max-w-md mx-auto px-4 md:px-6 pt-6 space-y-5">

        {/* Avatar + stats card */}
        <div className="flex flex-col items-center gap-4 py-6 rounded-3xl" style={glassBright}>
          <div className="relative">
            <div className="w-24 h-24 rounded-full overflow-hidden" style={{ border: `3px solid ${YELLOW}`, boxShadow: `0 0 0 6px rgba(250,204,21,0.15), 0 8px 32px rgba(0,0,0,0.50)` }}>
              <img src={resolvedAvatar} alt={displayName} className="w-full h-full object-cover"
                onError={(e) => { e.currentTarget.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=FACC15&color=111827&bold=true`; }} />
            </div>
            <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-slate-900 ${isAuthenticated ? 'bg-emerald-500' : 'bg-amber-400'}`} title={isAuthenticated ? 'Signed in' : 'Guest mode'} />
          </div>
          <div className="text-center">
            <p className="text-xl font-extrabold text-white">{displayName}</p>
            <p className="text-sm font-semibold mt-0.5" style={{ color: YELLOW }}>{displayUser}</p>
            {isAuthenticated ? (
              <p className="text-xs text-white/40 font-medium mt-1">{localProfile?.phone || '+233 24 000 0000'}</p>
            ) : (
              <p className="text-xs text-white/50 font-medium mt-1 max-w-xs px-4">
                Sign in or create an account to confirm rides, save places, and track live trips.
              </p>
            )}
          </div>
          {isAuthenticated ? (
            <>
              <div className="flex gap-12 text-center pt-1 justify-center">
                {[{ label: 'Trips', value: String(tripStats.count) }, { label: 'Rating', value: tripStats.rating }].map(({ label, value }) => (
                  <div key={label} className="min-w-[72px]">
                    <p className="text-base font-extrabold text-white">{value}</p>
                    <p className="text-[10px] text-white/40 font-semibold uppercase tracking-wider">{label}</p>
                  </div>
                ))}
              </div>
              {/* Edit Profile button */}
              <button
                id="pms-edit-profile-btn"
                onClick={openEditProfile}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl font-bold text-sm transition-all active:scale-95"
                style={{ background: 'rgba(250,204,21,0.12)', border: `1px solid rgba(250,204,21,0.30)`, color: YELLOW }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                Edit Profile
              </button>
            </>
          ) : (
            <button
              id="pms-guest-join-btn"
              onClick={() => openRoleSelection('Choose Passenger or Driver to sign in or register.')}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-sm transition-all active:scale-95"
              style={{ background: YELLOW, color: '#111827', boxShadow: '0 8px 24px rgba(250,204,21,0.35)' }}>
              Join / Switch Role
            </button>
          )}
        </div>

        {/* Menu list */}
        <div className="rounded-3xl overflow-hidden divide-y divide-white/5" style={glassBright}>
          {[
            {
              icon: '🔔', label: 'Notifications', sub: notifSettings.push || notifSettings.sms ? 'Alerts on' : 'Alerts off',
              onClick: () => setShowNotif(true),
            },
            {
              icon: '📍', label: 'Saved Places', sub: `${savedPlaces.length} place${savedPlaces.length !== 1 ? 's' : ''} saved`,
              onClick: () => setShowSavedPlaces(true),
            },
            {
              icon: '🔒', label: 'Change Password', sub: 'Update your account password',
              onClick: () => setShowPasswordModal(true),
            },
            {
              icon: '🛟', label: 'Report Issue to Admin', sub: 'Message SafMove operations team',
              onClick: () => setShowReportAdmin(true),
            },
            ...(isAuthenticated
              ? [{
                  icon: '🚪', label: 'Sign Out', sub: '', danger: true,
                  onClick: handleSignOut,
                }]
              : [{
                  icon: '🚀', label: 'Join / Sign In', sub: 'Passenger or Driver Partner', danger: false,
                  onClick: () => openRoleSelection('Choose Passenger or Driver to sign in or register.'),
                }]
            ),
          ].map(({ icon, label, sub, danger, onClick }) => (
            <button key={label} id={`pms-profile-${label.toLowerCase().replace(/[\s&]+/g, '-')}`}
              onClick={onClick}
              className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left">
              <span className="text-xl flex-shrink-0">{icon}</span>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-bold ${danger ? 'text-rose-400' : 'text-white'}`}>{label}</p>
                {sub && <p className="text-[11px] text-white/40 font-medium truncate">{sub}</p>}
              </div>
              {!danger && <svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" className="w-4 h-4 flex-shrink-0"><path d="M9 18l6-6-6-6"/></svg>}
            </button>
          ))}
        </div>
        <p className="text-center text-[10px] text-white/20 font-semibold pb-2">SafMove · Ashaiman v1.0 · Verified Platform</p>
      </div>
    </div>
  );

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // MODALS / SHEETS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // ─── Edit Profile Modal ────────────────────────────────────────────────────
  const renderEditProfileModal = () => (
    <ModalShell title="Edit Profile" onClose={() => setShowEditProfile(false)}>
      <form onSubmit={handleSaveProfile} className="space-y-4 mt-4">
        {/* Hidden file input */}
        <input
          ref={avatarFileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleAvatarFileSelect}
        />

        {/* Circular avatar preview with camera badge + direct upload button (No URL textbox) */}
        <div className="flex items-center gap-4 mb-2">
          <div
            className="relative cursor-pointer group flex-shrink-0"
            onClick={() => avatarFileInputRef.current?.click()}
            title="Click to select photo"
          >
            <div
              className="w-[72px] h-[72px] rounded-full overflow-hidden flex items-center justify-center font-black text-xl text-slate-900 transition-transform group-hover:scale-105"
              style={{
                border: `3px solid ${YELLOW}`,
                boxShadow: `0 0 0 4px rgba(250,204,21,0.20), 0 4px 16px rgba(0,0,0,0.5)`,
                background: '#1e293b',
              }}
            >
              <img
                src={editForm.avatarUrl || resolvedAvatar}
                alt="Avatar Preview"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(editForm.fullName || displayName)}&background=FACC15&color=111827&bold=true`;
                }}
              />
            </div>

            {/* Camera / pencil badge overlay */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                avatarFileInputRef.current?.click();
              }}
              aria-label="Upload photo"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center shadow-lg border-2 border-slate-900 transition-transform active:scale-90 group-hover:scale-110"
              style={{ background: YELLOW, color: '#111827' }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </button>
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold text-white/50 mb-1.5 uppercase tracking-wider">Profile Photo</p>
            <button
              type="button"
              id="pms-upload-avatar-btn"
              onClick={() => avatarFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all active:scale-95"
              style={{
                background: 'rgba(250,204,21,0.12)',
                border: `1px solid rgba(250,204,21,0.30)`,
                color: YELLOW,
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              Upload Photo
            </button>
            <p className="text-[11px] text-white/40 font-medium mt-1">Tap avatar or button to upload from device</p>
          </div>
        </div>

        <Field label="Full Name" id="pms-edit-fullname"
          type="text" placeholder="e.g. Kwame Asare"
          value={editForm.fullName}
          onChange={e => setEditForm(f => ({ ...f, fullName: e.target.value }))}
          required />

        <Field label="Username" id="pms-edit-username"
          type="text" placeholder="e.g. kwame_rides"
          value={editForm.username}
          onChange={e => setEditForm(f => ({ ...f, username: e.target.value }))} />

        <Field label="Phone Number" id="pms-edit-phone"
          type="tel" placeholder="+233 24 000 0000"
          value={editForm.phone}
          onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))} />

        <button
          id="pms-save-profile-btn"
          type="submit"
          disabled={editSaving || !editForm.fullName.trim()}
          className="w-full py-3.5 rounded-2xl font-black text-sm transition-all active:scale-95 disabled:opacity-50"
          style={{ background: YELLOW, color: '#111827', boxShadow: '0 8px 24px rgba(250,204,21,0.35)' }}>
          {editSaving ? '⏳ Saving…' : 'Save Changes'}
        </button>
      </form>
    </ModalShell>
  );

  // ─── Notification Preferences Sheet (opened via Profile or Drawer gear) ─
  const renderNotifSheet = () => (
    <ModalShell title="Notification Preferences" onClose={() => setShowNotif(false)}>
      <div className="space-y-3 mt-4">
        {[
          { key: 'tripAlerts' as const, label: 'Trip Alerts', sub: 'Driver accept, arrival, and completion updates' },
          { key: 'pinAlerts' as const, label: 'Pickup PIN Alerts', sub: 'High-priority 4-digit PIN reminders' },
          { key: 'adminMessages' as const, label: 'Admin Messages', sub: 'Announcements and support replies' },
          { key: 'soundVibration' as const, label: 'Sound & Vibration', sub: 'Play tone on new ride alerts' },
        ].map(({ key, label, sub }) => (
          <div key={key} className="flex items-center justify-between rounded-2xl px-4 py-3.5" style={{ background: 'rgba(255,255,255,0.05)' }}>
            <div>
              <p className="text-sm font-bold text-white">{label}</p>
              <p className="text-[11px] text-white/40 font-medium">{sub}</p>
            </div>
            <button
              id={`pms-notif-${key}`}
              type="button"
              role="switch"
              aria-checked={extraNotifPrefs[key]}
              onClick={() => {
                setExtraNotifPrefs(s => {
                  const next = { ...s, [key]: !s[key] };
                  supabase?.auth.updateUser({ data: { notif_prefs: next } }).catch(() => {});
                  return next;
                });
              }}
              className="relative w-12 h-6 rounded-full transition-all duration-300 flex-shrink-0"
              style={{ background: extraNotifPrefs[key] ? YELLOW : 'rgba(255,255,255,0.15)' }}>
              <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-md transition-all duration-300"
                style={{ left: extraNotifPrefs[key] ? '26px' : '2px' }} />
            </button>
          </div>
        ))}
        <p className="text-[11px] text-white/30 font-medium text-center pt-2">Preferences sync to your SafMove account.</p>
      </div>
    </ModalShell>
  );

  // ─── Payment Methods Sheet ─────────────────────────────────────────────────
  const renderPaymentSheet = () => (
    <ModalShell title="Payment Methods" onClose={() => setShowPayment(false)}>
      <form onSubmit={handleSavePayment} className="space-y-4 mt-4">
        {/* Method selector */}
        <div className="rounded-2xl p-1.5 flex gap-1" style={{ background: 'rgba(255,255,255,0.05)' }}>
          {([
            { type: 'mtn_momo' as const,      label: 'MTN MoMo',     emoji: '🟡' },
            { type: 'vodafone_cash' as const,  label: 'Vodafone Cash', emoji: '🔴' },
            { type: 'cash' as const,           label: 'Cash',          emoji: '💵' },
          ]).map(({ type, label, emoji }) => (
            <button key={type} id={`pms-payment-${type}`}
              type="button"
              onClick={() => setPaymentMethod(pm => ({ ...pm, type, label }))}
              className="flex-1 flex flex-col items-center py-2.5 rounded-xl font-bold text-xs transition-all duration-200 active:scale-95"
              style={paymentMethod.type === type
                ? { background: YELLOW, color: '#111827' }
                : { color: 'rgba(255,255,255,0.50)' }}>
              <span className="text-lg leading-none mb-1">{emoji}</span>
              <span>{label}</span>
            </button>
          ))}
        </div>

        {paymentMethod.type !== 'cash' && (
          <Field label="Mobile Money Number" id="pms-payment-phone"
            type="tel" placeholder="+233 24 000 0000"
            value={paymentInput}
            onChange={e => setPaymentInput(e.target.value)} />
        )}

        {paymentMethod.type === 'cash' && (
          <div className="rounded-2xl px-4 py-3 text-center" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <p className="text-sm text-white/60 font-medium">Pay your driver in cash at end of ride. No setup needed.</p>
          </div>
        )}

        <button
          id="pms-save-payment-btn"
          type="submit"
          disabled={paymentSaving || (paymentMethod.type !== 'cash' && !paymentInput.trim())}
          className="w-full py-3.5 rounded-2xl font-black text-sm transition-all active:scale-95 disabled:opacity-50"
          style={{ background: YELLOW, color: '#111827', boxShadow: '0 8px 24px rgba(250,204,21,0.35)' }}>
          {paymentSaving ? '⏳ Saving…' : 'Save Payment Method'}
        </button>
      </form>
    </ModalShell>
  );

  // ─── Saved Places Sheet ────────────────────────────────────────────────────
  const renderSavedPlacesSheet = () => (
    <ModalShell title="Saved Places" onClose={() => setShowSavedPlaces(false)}>
      <div className="space-y-3 mt-4">
        {/* Existing places */}
        <div className="space-y-2">
          {savedPlaces.map(place => (
            <div key={place.id} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: 'rgba(255,255,255,0.05)' }}>
              <span className="text-xl">{place.emoji}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white">{place.label}</p>
                <p className="text-[11px] text-white/40 font-medium truncate">{place.address}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDropoffInput(place.address);
                  setShowSavedPlaces(false);
                  setActiveTab('route');
                }}
                className="text-[11px] font-black px-3 py-1.5 rounded-xl transition-all active:scale-95"
                style={{ background: 'rgba(250,204,21,0.12)', color: YELLOW, border: '1px solid rgba(250,204,21,0.25)' }}>
                Go
              </button>
              <button
                type="button"
                onClick={() => setSavedPlaces(prev => prev.filter(p => p.id !== place.id))}
                className="text-white/30 hover:text-rose-400 transition-colors p-1"
                aria-label="Remove place">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>
          ))}
        </div>

        {/* Add new place form */}
        <form
          onSubmit={handleAddPlace}
          className="rounded-2xl p-4 space-y-3"
          style={{ background: 'rgba(255,255,255,0.04)', border: '1px dashed rgba(255,255,255,0.12)' }}
        >
          <p className="text-xs font-bold text-white/50 uppercase tracking-wide">Add New Place</p>
          <input
            type="text"
            placeholder="Label (e.g. Grandma's House)"
            value={newPlaceLabel}
            onChange={e => setNewPlaceLabel(e.target.value)}
            className="w-full rounded-xl px-3 py-2.5 text-sm text-white font-semibold outline-none"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.10)' }}
          />
          <input
            type="text"
            placeholder="Address (e.g. Zenu Junction)"
            value={newPlaceAddress}
            onChange={e => setNewPlaceAddress(e.target.value)}
            className="w-full rounded-xl px-3 py-2.5 text-sm text-white font-semibold outline-none"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.10)' }}
          />
          <button
            id="pms-add-place-btn"
            type="submit"
            disabled={!newPlaceLabel.trim() || !newPlaceAddress.trim()}
            className="w-full py-3 rounded-xl font-black text-sm transition-all active:scale-95 disabled:opacity-40"
            style={{ background: YELLOW, color: '#111827' }}>
            + Add Place
          </button>
        </form>
      </div>
    </ModalShell>
  );

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ROOT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  return (
    <div
      id="passenger-map-screen"
      className="min-h-screen md:h-screen flex flex-col select-none relative md:overflow-hidden"
      style={{ background: 'linear-gradient(160deg,#020617 0%,#0f172a 50%,#020617 100%)', fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}
    >
      {/* STICKY HEADER */}
      <header className="sticky top-0 z-50 flex-shrink-0 flex items-center gap-4 px-4 md:px-8 py-3.5" style={glass}>
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div
            className="flex-shrink-0 w-11 h-11 rounded-full overflow-hidden cursor-pointer flex items-center justify-center"
            onClick={() => {
              if (!isAuthenticated) {
                openRoleSelection('Choose Passenger or Driver to sign in or register.');
              } else {
                setActiveTab('profile');
              }
            }}
            style={{
              background: isAuthenticated ? '#1e293b' : 'rgba(250,204,21,0.14)',
              border: `2px solid ${YELLOW}`,
              boxShadow: '0 0 0 3px rgba(250,204,21,0.18)',
            }}
          >
            {isAuthenticated ? (
              <img src={resolvedAvatar} alt={displayName} className="w-full h-full object-cover"
                onError={(e) => { e.currentTarget.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=FACC15&color=111827&bold=true`; }} />
            ) : (
              <User className="w-5 h-5" style={{ color: YELLOW }} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-white/40 font-semibold tracking-wide">
              {isAuthenticated ? 'Welcome back 👋' : 'Exploring as Guest'}
            </p>
            <p className="text-base font-extrabold text-white leading-tight truncate">{displayName}</p>
            <p className="text-[11px] font-semibold truncate" style={{ color: YELLOW }}>{displayUser}</p>
          </div>
        </div>

        <div className="hidden md:flex items-center">
          <span className="text-[11px] font-black tracking-[0.18em] uppercase px-4 py-1.5 rounded-full"
            style={{ background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.30)', color: YELLOW }}>
            SafMove · Ashaiman
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="pms-role-switch-btn"
            type="button"
            onClick={() => openRoleSelection()}
            className="flex-shrink-0 px-3 sm:px-4 py-2.5 rounded-2xl text-[11px] sm:text-xs font-black transition-all duration-200 active:scale-95 whitespace-nowrap"
            style={{
              background: isAuthenticated ? 'rgba(250,204,21,0.14)' : YELLOW,
              color: isAuthenticated ? YELLOW : '#111827',
              border: isAuthenticated ? '1px solid rgba(250,204,21,0.35)' : 'none',
              boxShadow: isAuthenticated ? undefined : '0 4px 16px rgba(250,204,21,0.35)',
            }}
          >
            <span className="sm:hidden">{isAuthenticated ? 'Role' : 'Join'}</span>
            <span className="hidden sm:inline">{isAuthenticated ? 'Switch Role' : 'Join / Switch Role'}</span>
          </button>
          <button id="pms-notification-btn" aria-label="Notifications"
            onClick={() => setShowInboxDrawer(true)}
            className="relative flex-shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-200 active:scale-90" style={glassBright}>
            <svg viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.70)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            {passengerInbox.unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-rose-500 ring-2 ring-slate-900 text-white text-[9px] font-bold flex items-center justify-center px-1">
                {passengerInbox.unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* INSTALL PWA BANNER (hidden when standalone or dismissed) */}
      <div className="px-4 pt-2 flex-shrink-0 md:max-w-md">
        <InstallAppButton />
      </div>

      {/* TAB CONTENT */}
      {activeTab === 'home'    && renderHomeView()}
      {activeTab === 'route'   && renderRouteView()}
      {activeTab === 'profile' && <ProfileView />}

      {/* STICKY / FIXED BOTTOM NAV */}
      <nav
        id="pms-bottom-nav"
        className="fixed bottom-0 inset-x-0 z-50 md:sticky md:inset-x-auto w-full flex-shrink-0"
        style={{
          background: 'rgba(9,15,30,0.94)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderTop: '1px solid rgba(255,255,255,0.07)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="flex items-center justify-around max-w-lg mx-auto px-4 py-2.5">
          {NAV_ITEMS.map(({ id, label, icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                id={`pms-nav-${id}`}
                onClick={() => {
                  if (id === 'profile' && !isAuthenticated) {
                    openRoleSelection('Sign in or register as a Passenger or Driver to view your profile.');
                    return;
                  }
                  setActiveTab(id);
                }}
                aria-label={label}
                className="flex flex-col items-center gap-1 px-6 py-2 rounded-2xl transition-all duration-200 active:scale-90"
                style={isActive
                  ? { background: `linear-gradient(135deg,${YELLOW} 0%,#f5b800 100%)`, color: '#111827', boxShadow: '0 4px 16px rgba(250,204,21,0.40)' }
                  : { color: 'rgba(255,255,255,0.42)' }
                }>
                {icon}
                <span className="text-[10px] font-bold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MODALS */}
      {showEditProfile  && renderEditProfileModal()}
      {showNotif        && renderNotifSheet()}
      <NotificationsDrawer
        open={showInboxDrawer}
        onClose={() => setShowInboxDrawer(false)}
        onOpenSettings={() => { setActiveTab('profile'); setShowNotif(true); }}
        items={passengerInbox.items}
        loading={passengerInbox.loading}
        error={passengerInbox.error}
        unreadCount={passengerInbox.unreadCount}
        onMarkRead={passengerInbox.markAsRead}
        onMarkAllRead={passengerInbox.markAllRead}
        onRefresh={passengerInbox.refresh}
      />
      {showPasswordModal && (
        <ModalShell title="Change Password" onClose={() => setShowPasswordModal(false)}>
          <form onSubmit={handleChangePassword} className="space-y-4 mt-4">
            <input
              type="password"
              required
              minLength={6}
              placeholder="New password (min 6 chars)"
              value={newPasswordInput}
              onChange={e => setNewPasswordInput(e.target.value)}
              className="w-full rounded-2xl px-4 py-3 text-sm text-white bg-white/5 border border-white/15 outline-none focus:border-yellow-400"
            />
            <button
              type="submit"
              disabled={pwSaving}
              className="w-full py-3 rounded-2xl font-black text-sm text-slate-950 bg-yellow-400 disabled:opacity-60"
            >
              {pwSaving ? 'Updating…' : 'Save New Password'}
            </button>
          </form>
        </ModalShell>
      )}
      {showReportAdmin && (
        <ModalShell title="Report Issue to Admin" onClose={() => setShowReportAdmin(false)}>
          <form onSubmit={handleReportIssueToAdmin} className="space-y-4 mt-4">
            <textarea
              rows={4}
              required
              placeholder="Describe the issue or feedback for SafMove operations…"
              value={reportText}
              onChange={e => setReportText(e.target.value)}
              className="w-full rounded-2xl px-4 py-3 text-sm text-white bg-white/5 border border-white/15 outline-none focus:border-yellow-400 resize-none"
            />
            <button
              type="submit"
              disabled={reportSending}
              className="w-full py-3 rounded-2xl font-black text-sm text-slate-950 bg-yellow-400 disabled:opacity-60"
            >
              {reportSending ? 'Sending…' : 'Send to Admin'}
            </button>
          </form>
        </ModalShell>
      )}
      {showPayment      && renderPaymentSheet()}
      {showSavedPlaces  && renderSavedPlacesSheet()}
      {showRoleModal && (
        <RoleSelection
          isModal
          onClose={() => {
            setShowRoleModal(false);
            setRolePromptMessage(undefined);
          }}
          promptMessage={rolePromptMessage}
          onSelectRole={handleRoleChosen}
        />
      )}

      {/* TOAST */}
      {toastMsg && <Toast msg={toastMsg} onDone={() => setToastMsg('')} />}
    </div>
  );
};

export default PassengerMapScreen;
