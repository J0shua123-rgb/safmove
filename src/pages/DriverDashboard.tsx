import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Power,
  Phone,
  Shield,
  MapPin,
  Navigation,
  Clock,
  Star,
  Award,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  X,
  Flame,
  Zap,
  Compass,
  DollarSign,
  Layers,
  Radio,
  Check,
  Share2,
  RotateCw,
  Bell,
  Volume2,
  VolumeX,
  ArrowRight,
  UserCheck,
  User,
  LogOut,
  Calendar,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  ChevronDown,
  Edit3,
  Camera,
  Upload,
  Trash2,
} from 'lucide-react';
import { DriverProfile, TripOrder } from '../types';
import { MapboxMap } from '../components/MapboxMap';
import { NotificationsDrawer, useNotifications } from '../components/NotificationsDrawer';
import { InstallAppButton } from '../components/InstallAppButton';
import { SOSEmergencyButton } from '../components/common/SOSEmergencyButton';
import { SafMoveAPI, isSupabaseConfigured, supabase, getLocalDrivers, saveLocalDrivers } from '../lib/supabase';

// ─── Theme Colors & Styles ───────────────────────────────────────────────────
const YELLOW = '#FACC15';
const DARK_BG = 'linear-gradient(160deg,#020617 0%,#0f172a 50%,#020617 100%)';
const ASHAIMAN_CENTER: [number, number] = [-0.0305, 5.6983]; // [lng, lat]

const glass: React.CSSProperties = {
  background: 'rgba(15,23,42,0.85)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border: '1px solid rgba(255,255,255,0.08)',
};

const glassBright: React.CSSProperties = {
  background: 'rgba(255,255,255,0.05)',
  backdropFilter: 'blur(16px)',
  WebkitBackdropFilter: 'blur(16px)',
  border: '1px solid rgba(255,255,255,0.10)',
};

// ─── Ashaiman Base Stations ───────────────────────────────────────────────────
export const ASHAIMAN_BASE_HUBS = [
  'Ashaiman Night Market',
  'Tulaku Junction',
  'Zenu Station',
  'Ashaiman Overhead',
  'Lebanon Zone 2',
  'Official Town',
  'Valco Roundabout',
  'Tema Roundabout',
];

// ─── Name Resolution & Initials Helpers ────────────────────────────────────────
export const resolveRealDriverName = (rawName?: string): string => {
  if (!rawName) return 'Joshua TetteyWayo';
  const trimmed = rawName.trim();
  // Strip or replace generic/temporary auto-generated driver IDs (e.g. "Driver 949B" or "Driver")
  if (/^driver[\s_-]+[a-z0-9]+$/i.test(trimmed) || /^driver$/i.test(trimmed)) {
    return 'Joshua TetteyWayo';
  }
  return trimmed;
};

export const getDriverInitials = (name?: string): string => {
  if (!name) return 'JT';
  const cleaned = name.replace(/^driver[\s_-]+[a-z0-9]+/i, '').trim() || name;
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'JT';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// ─── Clean Styled Initials / Photo Avatar Badge Component ──────────────────────
export interface DriverAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showOnlineStatus?: boolean;
  className?: string;
  onClick?: () => void;
}

export const DriverAvatar: React.FC<DriverAvatarProps> = ({
  name,
  avatarUrl,
  size = 'md',
  isOnline = false,
  showOnlineStatus = false,
  className = '',
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  const initials = getDriverInitials(name);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const sizeClasses = {
    sm: 'w-10 h-10 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-24 h-24 text-2xl',
  };

  const dotClasses = {
    sm: 'w-3 h-3 border-2',
    md: 'w-3.5 h-3.5 border-2',
    lg: 'w-4 h-4 border-2',
    xl: 'w-5 h-5 border-[2.5px]',
  };

  const hasPhoto = Boolean(avatarUrl && !imgError);

  return (
    <div
      onClick={onClick}
      className={`relative shrink-0 select-none ${className} ${onClick ? 'cursor-pointer' : ''}`}
    >
      <div
        className={`${sizeClasses[size]} rounded-full overflow-hidden flex items-center justify-center font-black transition-all duration-200`}
        style={{
          border: `2.5px solid ${YELLOW}`,
          background: 'linear-gradient(135deg, rgba(250,204,21,0.22) 0%, rgba(15,23,42,0.96) 100%)',
          boxShadow:
            size === 'xl'
              ? '0 0 0 6px rgba(250,204,21,0.18), 0 8px 32px rgba(0,0,0,0.60)'
              : '0 0 0 3px rgba(250,204,21,0.12), 0 4px 16px rgba(0,0,0,0.40)',
        }}
      >
        {hasPhoto ? (
          <img
            src={avatarUrl!}
            alt={name}
            className="w-full h-full object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <span
            className="font-black tracking-wider text-yellow-400 drop-shadow-sm"
            style={{ fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}
          >
            {initials}
          </span>
        )}
      </div>

      {showOnlineStatus && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-slate-900 transition-colors ${
            dotClasses[size]
          } ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`}
          title={isOnline ? 'Duty Online' : 'Duty Offline'}
        />
      )}
    </div>
  );
};

// ─── Hotspot Definitions ───────────────────────────────────────────────────────
export interface Hotspot {
  id: string;
  name: string;
  demand: 'high' | 'very_high' | 'moderate';
  surge: string;
  activeOrders: number;
  lat: number;
  lng: number;
  emoji: string;
  description: string;
}

export const ASHAIMAN_HOTSPOTS: Hotspot[] = [
  {
    id: 'night_market',
    name: 'Night Market',
    demand: 'high',
    surge: '1.4x',
    activeOrders: 16,
    lat: 5.6983,
    lng: -0.0305,
    emoji: '🌙',
    description: 'High commuter density near central stalls',
  },
  {
    id: 'tulaku',
    name: 'Tulaku Junction',
    demand: 'very_high',
    surge: '1.5x',
    activeOrders: 22,
    lat: 5.7050,
    lng: -0.0210,
    emoji: '⚡',
    description: 'Peak transit intersection to Tema',
  },
  {
    id: 'zenu',
    name: 'Zenu Station',
    demand: 'moderate',
    surge: '1.2x',
    activeOrders: 9,
    lat: 5.6870,
    lng: -0.0270,
    emoji: '🔄',
    description: 'Residential feeder route',
  },
  {
    id: 'overhead',
    name: 'Ashaiman Overhead',
    demand: 'high',
    surge: '1.3x',
    activeOrders: 13,
    lat: 5.6920,
    lng: -0.0330,
    emoji: '🌉',
    description: 'Motorway flyover connection',
  },
  {
    id: 'lebanon',
    name: 'Lebanon Zone 2',
    demand: 'high',
    surge: '1.3x',
    activeOrders: 11,
    lat: 5.7010,
    lng: -0.0420,
    emoji: '📍',
    description: 'Inner community corridors',
  },
];

// ─── Dispatch Request Type ────────────────────────────────────────────────────
export interface DispatchRequest {
  id: string;
  passengerName: string;
  passengerPhone: string;
  passengerRating: number;
  passengerPhoto?: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  pickupDistance: string;
  pickupDuration: string;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  tripDistance: string;
  tripDuration: string;
  fareAmount: number;
  paymentMethod: 'cash' | 'momo';
  tripPin: string;
  serviceType: 'okada';
  hasHelmets: boolean;
}

const SAMPLE_DISPATCHES: DispatchRequest[] = [
  {
    id: 'dsp_ash_101',
    passengerName: 'Abena Mensah',
    passengerPhone: '+233 24 819 2034',
    passengerRating: 4.9,
    passengerPhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    pickupAddress: 'Ashaiman Night Market (Main Gate)',
    pickupLat: 5.6983,
    pickupLng: -0.0305,
    pickupDistance: '0.6 km',
    pickupDuration: '2 mins away',
    dropoffAddress: 'Tulaku Junction, Bank Rd',
    dropoffLat: 5.7050,
    dropoffLng: -0.0210,
    tripDistance: '3.4 km',
    tripDuration: '8 mins',
    fareAmount: 18.0,
    paymentMethod: 'cash',
    tripPin: '4022',
    serviceType: 'okada',
    hasHelmets: true,
  },
  {
    id: 'dsp_ash_102',
    passengerName: 'Kwame Adjei',
    passengerPhone: '+233 20 902 4411',
    passengerRating: 5.0,
    passengerPhoto: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    pickupAddress: 'Tulaku Station, Gate 1',
    pickupLat: 5.7050,
    pickupLng: -0.0210,
    pickupDistance: '1.1 km',
    pickupDuration: '4 mins away',
    dropoffAddress: 'Zenu Junction, Main Rd',
    dropoffLat: 5.6870,
    dropoffLng: -0.0270,
    tripDistance: '4.8 km',
    tripDuration: '12 mins',
    fareAmount: 24.0,
    paymentMethod: 'momo',
    tripPin: '7109',
    serviceType: 'okada',
    hasHelmets: true,
  },
];

// ─── Historical Trip Record ───────────────────────────────────────────────────
export interface CompletedTripRecord {
  id: string;
  passengerName: string;
  passengerPhone: string;
  pickup: string;
  dropoff: string;
  fare: number;
  paymentMethod: 'cash' | 'momo';
  time: string;
  date: string;
  duration: string;
  distance: string;
  status: 'completed';
}

const INITIAL_TRIP_HISTORY: CompletedTripRecord[] = [
  {
    id: 'th_01',
    passengerName: 'Esi Quaye',
    passengerPhone: '+233 24 551 2290',
    pickup: 'Ashaiman Night Market',
    dropoff: 'Lebanon Zone 2',
    fare: 16.0,
    paymentMethod: 'cash',
    time: '13:45',
    date: 'Today',
    duration: '7 mins',
    distance: '2.8 km',
    status: 'completed',
  },
  {
    id: 'th_02',
    passengerName: 'Samuel Osei',
    passengerPhone: '+233 50 123 9988',
    pickup: 'Tulaku Station',
    dropoff: 'Ashaiman Overhead',
    fare: 22.0,
    paymentMethod: 'momo',
    time: '12:20',
    date: 'Today',
    duration: '11 mins',
    distance: '4.2 km',
    status: 'completed',
  },
  {
    id: 'th_03',
    passengerName: 'Grace Nortey',
    passengerPhone: '+233 27 888 1234',
    pickup: 'Official Town',
    dropoff: 'Night Market Central',
    fare: 15.0,
    paymentMethod: 'cash',
    time: '11:05',
    date: 'Today',
    duration: '6 mins',
    distance: '2.1 km',
    status: 'completed',
  },
  {
    id: 'th_04',
    passengerName: 'Kofi Mensah',
    passengerPhone: '+233 24 990 1144',
    pickup: 'Zenu Junction',
    dropoff: 'Tema Roundabout',
    fare: 28.0,
    paymentMethod: 'momo',
    time: '09:30',
    date: 'Today',
    duration: '16 mins',
    distance: '6.4 km',
    status: 'completed',
  },
];

// Shared Web Audio context (unlocked on first user gesture to satisfy autoplay rules)
let sharedAudioCtx: AudioContext | null = null;
const getOrUnlockAudioCtx = (): AudioContext | null => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
};

// Audio tone helper
const playBeep = (freq = 880, type: OscillatorType = 'sine', duration = 0.15) => {
  try {
    const ctx = getOrUnlockAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {
    // Ignore audio context errors
  }
};

// Repeating two-tone incoming dispatch chime
const playIncomingChime = () => {
  playBeep(987, 'sine', 0.24);
  setTimeout(() => playBeep(1318, 'sine', 0.28), 210);
  setTimeout(() => playBeep(1568, 'sine', 0.22), 430);
};

export type RideStage = 'idle' | 'to_pickup' | 'at_pickup' | 'in_transit' | 'completed';
export type NavTab = 'radar' | 'trips' | 'profile';

export interface DriverDashboardProps {
  driverProfile?: DriverProfile | null;
  onBack?: () => void;
  onBackToHome?: () => void;
  onSignOut?: () => void;
  onSwitchToUser?: () => void;
}

export const DriverDashboard: React.FC<DriverDashboardProps> = ({
  driverProfile,
  onBack,
  onBackToHome,
  onSignOut,
  onSwitchToUser,
}) => {
  // ── Navigation Tab State ─────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<NavTab>('radar');
  const [showInboxDrawer, setShowInboxDrawer] = useState(false);
  const [loopRingtone, setLoopRingtone] = useState(true);
  const [helmetReminder, setHelmetReminder] = useState(true);
  const [operatingHubs, setOperatingHubs] = useState<string[]>(['Tulaku Junction', 'Night Market']);
  const [showDriverPwModal, setShowDriverPwModal] = useState(false);
  const [driverNewPw, setDriverNewPw] = useState('');
  const [driverPwSaving, setDriverPwSaving] = useState(false);
  const [showMsgAdminModal, setShowMsgAdminModal] = useState(false);
  const [msgAdminText, setMsgAdminText] = useState('');
  const [msgAdminSending, setMsgAdminSending] = useState(false);
  const [checkingOrders, setCheckingOrders] = useState(false);
  const driverInbox = useNotifications(driverProfile?.id, 'driver');

  // Manual "Check Available Orders" query against public.trips
  const handleCheckOpenOrders = async () => {
    if (checkingOrders || rideStage !== 'idle' || !isOnline) return;
    getOrUnlockAudioCtx();
    setCheckingOrders(true);
    try {
      if (!supabase) {
        setTripToast('Offline mode — connect to check live orders.');
        setTimeout(() => setTripToast(''), 3500);
        return;
      }
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .in('status', ['requested', 'pending'])
        .order('createdAt', { ascending: false })
        .limit(1);

      if (error) throw error;
      const trip: any = data?.[0];
      if (!trip) {
        setTripToast("No open orders right now. You're online and listening.");
        setTimeout(() => setTripToast(''), 3500);
        return;
      }

      const pickup = trip.pickupLocation || { address: 'Ashaiman Pickup', lat: 5.6944, lng: -0.0321 };
      const dropoff = trip.dropoffLocation || { address: 'Ashaiman Destination', lat: 5.6972, lng: -0.0365 };
      setActiveDispatch({
        id: trip.id,
        passengerName: trip.userName || 'Passenger',
        passengerPhoto: `https://ui-avatars.com/api/?name=${encodeURIComponent(trip.userName || 'Passenger')}&background=FACC15&color=111827&bold=true`,
        passengerRating: 5.0,
        passengerPhone: trip.userPhone || '',
        pickupAddress: pickup.address || 'Ashaiman Pickup',
        pickupLat: pickup.lat || 5.6944,
        pickupLng: pickup.lng || -0.0321,
        pickupDistance: 'Nearby',
        pickupDuration: '3 min',
        dropoffAddress: dropoff.address || 'Ashaiman Destination',
        dropoffLat: dropoff.lat || 5.6972,
        dropoffLng: dropoff.lng || -0.0365,
        tripDistance: trip.distanceKm ? `${trip.distanceKm} km` : '—',
        tripDuration: trip.estDurationMinutes ? `${trip.estDurationMinutes} min` : '—',
        fareAmount: Number(trip.fareGHS ?? trip.fare_amount ?? 0),
        paymentMethod: trip.paymentMethod === 'momo' ? 'momo' : 'cash',
        tripPin: trip.start_pin || trip.liveShareToken || '',
        serviceType: 'okada',
        hasHelmets: true,
      });
      setDispatchTimeLeft(20);
    } catch (err: any) {
      setTripToast(`Could not check orders: ${err?.message || 'network error'}`);
      setTimeout(() => setTripToast(''), 4000);
    } finally {
      setCheckingOrders(false);
    }
  };

  const toggleOperatingHub = (hub: string) => {
    setOperatingHubs(prev => (prev.includes(hub) ? prev.filter(h => h !== hub) : [...prev, hub]));
  };

  const handleDriverChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (driverNewPw.trim().length < 6 || !supabase) return;
    setDriverPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: driverNewPw.trim() });
      if (error) throw error;
      setDriverNewPw('');
      setShowDriverPwModal(false);
      setTripToast('✅ Password updated successfully');
      setTimeout(() => setTripToast(''), 3500);
    } catch (err: any) {
      setTripToast(`⚠️ ${err?.message || 'Could not update password'}`);
      setTimeout(() => setTripToast(''), 4000);
    } finally {
      setDriverPwSaving(false);
    }
  };

  const handleDriverMessageAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgAdminText.trim() || !supabase || !driverProfile?.id) return;
    setMsgAdminSending(true);
    try {
      const { error } = await supabase.from('notifications').insert({
        recipient_id: 'admin',
        recipient_role: 'admin',
        category: 'admin',
        title: `Driver message: ${driverProfile.fullName || 'Driver'}`,
        body: msgAdminText.trim(),
        metadata: { sender_id: driverProfile.id, sender_role: 'driver' },
      });
      if (error) throw error;
      setMsgAdminText('');
      setShowMsgAdminModal(false);
      setTripToast('✅ Message sent to SafMove Admin');
      setTimeout(() => setTripToast(''), 3500);
    } catch (err: any) {
      setTripToast(`⚠️ ${err?.message || 'Could not send message'}`);
      setTimeout(() => setTripToast(''), 4000);
    } finally {
      setMsgAdminSending(false);
    }
  };

  // ── Driver state ─────────────────────────────────────────────────────────────
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [completedTrips, setCompletedTrips] = useState<number>(0);
  const [todayEarnings, setTodayEarnings] = useState<number>(0.0);
  const [onlineSeconds, setOnlineSeconds] = useState<number>(0);
  const [activeHotspot, setActiveHotspot] = useState<Hotspot>(ASHAIMAN_HOTSPOTS[0]);
  const [tripHistory, setTripHistory] = useState<CompletedTripRecord[]>([]);
  const [tripsFilter, setTripsFilter] = useState<'all' | 'today'>('all');

  // ── Dispatch & Navigation State ──────────────────────────────────────────────
  const [activeDispatch, setActiveDispatch] = useState<DispatchRequest | null>(null);
  const [dispatchTimeLeft, setDispatchTimeLeft] = useState<number>(15);
  const [rideStage, setRideStage] = useState<RideStage>('idle');
  const [enteredPin, setEnteredPin] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [showCallModal, setShowCallModal] = useState<boolean>(false);
  const [tripToast, setTripToast] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // ── Driver Profile State (Real User Name & Live Updates) ─────────────────────
  const [profile, setProfile] = useState<DriverProfile>(() => {
    // 1. If driverProfile prop is supplied
    if (driverProfile) {
      return {
        ...driverProfile,
        fullName: resolveRealDriverName(driverProfile.fullName),
      };
    }
    // 2. Check cached localStorage profile or drivers list
    try {
      const cached = localStorage.getItem('safmove_driver_profile');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.fullName) {
          return {
            ...parsed,
            fullName: resolveRealDriverName(parsed.fullName),
          };
        }
      }
      const localDrivers = getLocalDrivers();
      if (localDrivers.length > 0) {
        return {
          ...localDrivers[0],
          fullName: resolveRealDriverName(localDrivers[0].fullName),
        };
      }
    } catch (e) {
      // Ignore storage error
    }
    // 3. Fallback default realistic Ghanaian Okada driver
    return {
      id: 'drv_ash_001',
      fullName: 'Joshua TetteyWayo',
      username: 'joshua_okada',
      phone: '+233 24 819 2034',
      ghanaCardNumber: 'GHA-712849012-3',
      motorcycleModel: 'Boxer 150cc',
      motorcyclePlate: 'M-24-AS 4022',
      driverLicenseNumber: 'DVLA-B0001234',
      guarantorName: 'Abena Mensah',
      guarantorPhone: '+233 24 000 1234',
      avatarUrl: undefined,
      status: 'approved',
      isOnline: true,
      currentZone: 'Ashaiman Night Market',
      currentLat: 5.6983,
      currentLng: -0.0305,
      rating: 4.95,
      totalTrips: 18,
      helmetVerified: true,
      registeredAt: new Date().toISOString(),
    };
  });

  const [driverColor, setDriverColor] = useState<string>('Black & Yellow');

  // Sync if prop updates
  useEffect(() => {
    if (driverProfile) {
      setProfile((prev) => ({
        ...prev,
        ...driverProfile,
        fullName: resolveRealDriverName(driverProfile.fullName),
      }));
    }
  }, [driverProfile]);

  const driverName = profile.fullName;
  const driverPlate = profile.motorcyclePlate || 'M-24-AS 4022';
  const driverModel = profile.motorcycleModel || 'Boxer 150cc';
  const driverRating = profile.rating || 4.95;
  const driverPhone = profile.phone || '+233 24 819 2034';
  const driverLicense = profile.driverLicenseNumber || 'DVLA-B0001234';
  const driverGhanaCard = profile.ghanaCardNumber || 'GHA-712849012-3';
  const driverAvatar = profile.avatarUrl; // undefined if no image, triggering clean initials fallback
  const currentBaseZone = profile.currentZone || 'Ashaiman Night Market';

  // ── Profile Edit Modal State ────────────────────────────────────────────────
  const [showEditModal, setShowEditModal] = useState<boolean>(false);
  const [editFullName, setEditFullName] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editModel, setEditModel] = useState<string>('');
  const [editPlate, setEditPlate] = useState<string>('');
  const [editColor, setEditColor] = useState<string>('Black & Yellow');
  const [editBaseZone, setEditBaseZone] = useState<string>('Ashaiman Night Market');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | undefined>(undefined);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const photoFileInputRef = useRef<HTMLInputElement>(null);

  const handleOpenEditModal = () => {
    setEditFullName(driverName);
    setEditPhone(driverPhone);
    setEditModel(driverModel);
    setEditPlate(driverPlate);
    setEditColor(driverColor);
    setEditBaseZone(currentBaseZone);
    setEditAvatarUrl(driverAvatar);
    setShowEditModal(true);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setEditAvatarUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async () => {
    setIsSavingProfile(true);
    try {
      const updatedProfile: DriverProfile = {
        ...profile,
        fullName: editFullName.trim() || driverName,
        phone: editPhone.trim() || driverPhone,
        motorcycleModel: editModel.trim() || driverModel,
        motorcyclePlate: editPlate.trim().toUpperCase() || driverPlate,
        currentZone: editBaseZone || currentBaseZone,
        avatarUrl: editAvatarUrl || undefined,
      };

      setProfile(updatedProfile);
      setDriverColor(editColor.trim() || 'Black & Yellow');

      // Persist to local drivers storage
      const localDrivers = getLocalDrivers();
      const updatedList = localDrivers.map((d) => (d.id === updatedProfile.id ? updatedProfile : d));
      if (!localDrivers.some((d) => d.id === updatedProfile.id)) {
        updatedList.unshift(updatedProfile);
      }
      saveLocalDrivers(updatedList);
      localStorage.setItem('safmove_driver_profile', JSON.stringify(updatedProfile));

      // Persist via Supabase/API if configured
      if (updatedProfile.id) {
        await SafMoveAPI.updateDriverProfile(updatedProfile.id, {
          fullName: updatedProfile.fullName,
          phone: updatedProfile.phone,
          motorcycleModel: updatedProfile.motorcycleModel,
          motorcyclePlate: updatedProfile.motorcyclePlate,
          currentZone: updatedProfile.currentZone,
          avatarUrl: updatedProfile.avatarUrl,
        }).catch((err) => console.warn('Supabase update (non-fatal):', err));
      }

      setShowEditModal(false);
      setTripToast('Profile updated successfully! ✨');
      setTimeout(() => setTripToast(''), 3500);
      if (soundEnabled) playBeep(1046, 'sine', 0.2);
    } catch (err) {
      console.error('Failed to save driver profile:', err);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // ── Online Timer ─────────────────────────────────────────────────────────────
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isOnline) {
      interval = setInterval(() => {
        setOnlineSeconds((s) => s + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isOnline]);

  const formattedOnlineHours = useMemo(() => {
    const hrs = (onlineSeconds / 3600).toFixed(1);
    return `${hrs} hrs`;
  }, [onlineSeconds]);

  // ── Toggle Duty Status (verified write to drivers & driver_locations) ───────
  const handleToggleOnline = async () => {
    const prevStatus = isOnline;
    const nextStatus = !prevStatus;
    const targetDriverId = profile?.id || driverProfile?.id;

    setIsOnline(nextStatus);
    // Unlock Web Audio on driver's toggle click (satisfies browser autoplay policy)
    getOrUnlockAudioCtx();
    if (soundEnabled) playBeep(nextStatus ? 750 : 440, 'triangle', 0.2);

    if (targetDriverId) {
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: updatedRow, error } = await supabase
            .from('drivers')
            .update({ isOnline: nextStatus })
            .eq('id', targetDriverId)
            .select('id, isOnline')
            .maybeSingle();

          if (error) throw error;
          if (!updatedRow) {
            throw new Error('Could not update online status (0 rows matched).');
          }
          // Keep local storage cache synced
          SafMoveAPI.toggleDriverOnline(targetDriverId, nextStatus).catch(() => {});
        } catch (err: any) {
          console.warn('[DriverDashboard] Failed to sync online status:', err?.message || err);
          setIsOnline(prevStatus);
          setTripToast('Could not update online status — check connection.');
          setTimeout(() => setTripToast(''), 3500);
          return;
        }
      } else {
        await SafMoveAPI.toggleDriverOnline(targetDriverId, nextStatus).catch(() => {});
      }
    }

    if (!nextStatus) {
      setActiveDispatch(null);
      if (isSupabaseConfigured && supabase && targetDriverId) {
        supabase
          .from('driver_locations')
          .update({ is_active: false, last_updated: new Date().toISOString() })
          .eq('driver_id', targetDriverId)
          .then(({ error }) => {
            if (error) {
              console.warn('[DriverDashboard] driver_locations offline update warning:', error.message);
            }
          });
      }
    }
  };

  // ── 1. Real-World Driver Metrics from Supabase (bounded pagination) ──────────
  useEffect(() => {
    const fetchRealDriverMetrics = async () => {
      if (!supabase || !profile?.id) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const { data: driverTrips, error } = await supabase
          .from('trips')
          .select('id, userName, userPhone, pickupLocation, dropoffLocation, fare_amount, fareGHS, paymentMethod, createdAt, estDurationMinutes, distanceKm, status')
          .or(`driver_id.eq.${profile.id},driverId.eq.${profile.id}`)
          .order('createdAt', { ascending: false })
          .range(0, 49);

        if (error) {
          console.warn('[DriverDashboard] Error fetching driver trips:', error.message);
          return;
        }

        if (driverTrips) {
          const completed = driverTrips.filter((t: any) => t.status === 'completed');
          const todayStr = new Date().toISOString().split('T')[0];
          const todayCompleted = completed.filter((t: any) => {
            const tripDate = (t.createdAt || t.created_at || '').split('T')[0];
            return tripDate === todayStr;
          });

          const sumToday = todayCompleted.reduce(
            (acc: number, t: any) => acc + Number(t.fare_amount || t.fareGHS || 0),
            0
          );

          setCompletedTrips(todayCompleted.length);
          setTodayEarnings(Number(sumToday.toFixed(2)));

          const history: CompletedTripRecord[] = completed.map((t: any) => ({
            id: t.id,
            passengerName: t.userName || 'Passenger',
            passengerPhone: t.userPhone || '+233 24 000 0000',
            pickup: t.pickupLocation?.address || 'Ashaiman Pickup',
            dropoff: t.dropoffLocation?.address || 'Ashaiman Dropoff',
            fare: Number(t.fare_amount || t.fareGHS || 0),
            paymentMethod: t.paymentMethod === 'momo' ? 'momo' : 'cash',
            time: new Date(t.createdAt || t.created_at || Date.now()).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            date:
              (t.createdAt || t.created_at || '').split('T')[0] === todayStr
                ? 'Today'
                : (t.createdAt || t.created_at || '').split('T')[0],
            duration: `${t.estDurationMinutes || 8} mins`,
            distance: `${t.distanceKm || 2.5} km`,
            status: 'completed',
          }));

          setTripHistory(history);
        }
      } catch (err) {
        console.error('❌ Exception loading real driver metrics:', err);
      }
    };

    fetchRealDriverMetrics();
  }, [profile?.id]);

  // ── 1b. Throttled Live GPS Broadcasting (>= 4.5s OR > 18m displacement) ──────
  useEffect(() => {
    if (!isOnline || !supabase || !profile?.id) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let lastSentAt = 0;
    let lastLat: number | null = null;
    let lastLng: number | null = null;

    const haversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const R = 6371000;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!navigator.onLine || !supabase) return;
        const { latitude, longitude, heading, speed } = pos.coords;
        const now = Date.now();
        const elapsed = now - lastSentAt;
        const movedMeters =
          lastLat !== null && lastLng !== null
            ? haversineMeters(lastLat, lastLng, latitude, longitude)
            : Infinity;

        // Throttle writes to avoid DB churn: send only after >= 4.5s OR > 18m moved
        if (elapsed < 4500 && movedMeters < 18) return;

        lastSentAt = now;
        lastLat = latitude;
        lastLng = longitude;

        // Upsert single checkpoint row per driver_id in driver_locations
        supabase
          .from('driver_locations')
          .upsert(
            {
              driver_id: profile.id,
              lat: latitude,
              lng: longitude,
              heading: heading ?? 0,
              speed_kmh: speed ? Number((speed * 3.6).toFixed(1)) : 0,
              is_active: true,
              last_updated: new Date().toISOString(),
            },
            { onConflict: 'driver_id' }
          )
          .then(({ error }) => {
            if (error) {
              console.warn('[DriverDashboard] driver_locations upsert warning:', error.message);
            }
          });

        // Keep drivers table coords synced for approved online rider radar
        supabase
          .from('drivers')
          .update({ currentLat: latitude, currentLng: longitude })
          .eq('id', profile.id)
          .then(({ error }) => {
            if (error) {
              console.warn('[DriverDashboard] drivers coord sync warning:', error.message);
            }
          });
      },
      (err) => {
        console.warn('[DriverDashboard] GPS watch error:', err.message);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isOnline, profile?.id]);

  // ── 2. Scoped Realtime Subscription for Real Inbound Dispatches ─────────────
  useEffect(() => {
    if (!isOnline || rideStage !== 'idle' || !supabase) return;

    const channel = supabase
      .channel('driver_live_dispatches')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'trips',
          filter: 'status=eq.requested',
        },
        (payload) => {
          const trip = payload.new as any;
          console.log('📥 Incoming ride request received via Realtime:', trip);
          if (trip && trip.status === 'requested') {
            const dispatch: DispatchRequest = {
              id: trip.id,
              passengerName: trip.userName || 'Passenger',
              passengerPhone: trip.userPhone || '+233 24 000 0000',
              passengerRating: 5.0,
              passengerPhoto: undefined,
              pickupAddress: trip.pickupLocation?.address || 'Ashaiman Pickup',
              pickupLat: trip.pickupLocation?.lat || 5.6983,
              pickupLng: trip.pickupLocation?.lng || -0.0305,
              pickupDistance: '0.8 km',
              pickupDuration: '3 mins away',
              dropoffAddress: trip.dropoffLocation?.address || 'Ashaiman Dropoff',
              dropoffLat: trip.dropoffLocation?.lat || 5.7050,
              dropoffLng: trip.dropoffLocation?.lng || -0.0210,
              tripDistance: `${trip.distanceKm || 2.8} km`,
              tripDuration: `${trip.estDurationMinutes || 8} mins`,
              fareAmount: Number(trip.fare_amount || trip.fareGHS || 15.0),
              paymentMethod: trip.paymentMethod === 'momo' ? 'momo' : 'cash',
              tripPin: trip.start_pin || trip.liveShareToken || '',
              serviceType: 'okada',
              hasHelmets: true,
            };
            setActiveDispatch(dispatch);
            setDispatchTimeLeft(20);
            if (soundEnabled) {
              playBeep(987, 'sine', 0.25);
              setTimeout(() => playBeep(1318, 'sine', 0.25), 180);
            }
          }
        }
      )
      .subscribe();

    return () => {
      if (supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [isOnline, rideStage, soundEnabled]);

  // ── Continuous Incoming Order Ringtone (loops until accepted/declined/expired) ──
  const ringtoneRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRingtone = useCallback(() => {
    if (ringtoneRef.current) {
      clearInterval(ringtoneRef.current);
      ringtoneRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (activeDispatch && rideStage === 'idle' && soundEnabled) {
      playIncomingChime();
      if (loopRingtone) {
        ringtoneRef.current = setInterval(() => {
          playIncomingChime();
        }, 1500);
      }
    } else {
      stopRingtone();
    }
    return () => stopRingtone();
  }, [activeDispatch, rideStage, soundEnabled, loopRingtone, stopRingtone]);

  // ── 15-second Dispatch Countdown Timer ───────────────────────────────────────
  useEffect(() => {
    if (activeDispatch && rideStage === 'idle') {
      timerRef.current = setInterval(() => {
        setDispatchTimeLeft((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            stopRingtone();
            setActiveDispatch(null);
            if (soundEnabled) playBeep(330, 'sawtooth', 0.25);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeDispatch, rideStage, soundEnabled, stopRingtone]);

  const [acceptingDispatch, setAcceptingDispatch] = useState(false);

  // ── Accept / Decline Dispatch (atomic RPC with direct update fallback) ───────
  const handleAcceptDispatch = async () => {
    if (!activeDispatch || acceptingDispatch) return;
    if (timerRef.current) clearInterval(timerRef.current);
    stopRingtone();

    setAcceptingDispatch(true);
    try {
      if (supabase && activeDispatch.id) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setTripToast('You appear offline — reconnect to accept this ride.');
          setTimeout(() => setTripToast(''), 4500);
          return;
        }

        const directUpdateTrip = async () => {
          const { data: claimed, error: fallbackErr } = await supabase!
            .from('trips')
            .update({
              status: 'accepted',
              driverId: profile.id,
              driver_id: profile.id,
              driverName: profile.fullName,
              driverPhone: profile.phone,
              driverPlate: profile.motorcyclePlate,
              driverPhoto: profile.avatarUrl || null,
              updatedAt: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', activeDispatch.id)
            .eq('status', 'requested')
            .select('id, status')
            .maybeSingle();

          if (fallbackErr) {
            console.error('[DriverDashboard] Direct trip accept failed:', fallbackErr);
            throw fallbackErr;
          }
          if (!claimed) {
            setActiveDispatch(null);
            setTripToast('Trip was already accepted by another rider or cancelled.');
            setTimeout(() => setTripToast(''), 4500);
            return false;
          }
          return true;
        };

        try {
          const { error: rpcError } = await supabase.rpc('accept_trip', {
            p_trip_id: activeDispatch.id,
            p_driver_id: profile.id,
          });

          if (rpcError) {
            console.warn('[DriverDashboard] accept_trip RPC error:', rpcError);
            const msg = (rpcError.message || '').toUpperCase();
            if (msg.includes('TRIP_ALREADY_CLAIMED')) {
              setActiveDispatch(null);
              setTripToast('Trip was already accepted by another rider.');
              setTimeout(() => setTripToast(''), 4500);
              return;
            }
            // Fallback to atomic conditional update when RPC is missing or has uuid/text type mismatch
            const ok = await directUpdateTrip();
            if (!ok) return;
          }
        } catch (err: any) {
          console.error('[DriverDashboard] Failed to accept trip in Supabase:', err);
          setTripToast(`Could not accept trip: ${err?.message || 'please retry.'}`);
          setTimeout(() => setTripToast(''), 5500);
          return;
        }
      }

      if (soundEnabled) playBeep(1046, 'sine', 0.3);
      setRideStage('to_pickup');
      setTripToast(`Ride Accepted! Navigate to ${activeDispatch.pickupAddress}`);
      setTimeout(() => setTripToast(''), 4000);
    } finally {
      setAcceptingDispatch(false);
    }
  };

  const handleDeclineDispatch = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopRingtone();
    setActiveDispatch(null);
    if (soundEnabled) playBeep(330, 'square', 0.15);
  };

  // ── Ride Lifecycle Actions ───────────────────────────────────────────────────
  const handleArrivedAtPickup = async () => {
    setRideStage('at_pickup');
    if (soundEnabled) playBeep(880, 'sine', 0.2);
    setTripToast('Arrived at Pickup. Waiting for passenger.');
    setTimeout(() => setTripToast(''), 4000);

    if (supabase && activeDispatch?.id) {
      try {
        await supabase
          .from('trips')
          .update({
            status: 'arriving',
            updatedAt: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', activeDispatch.id);
        console.log('✅ Updated trip status to arriving in Supabase:', activeDispatch.id);
      } catch (err) {
        console.error('Failed to update trip to arriving in Supabase:', err);
      }
    }
  };

  const handleVerifyPinAndStart = async () => {
    if (!activeDispatch) return;
    if (enteredPin.trim() !== activeDispatch.tripPin) {
      setPinError('Invalid PIN. Please ask the passenger for their 4-digit ride PIN.');
      if (soundEnabled) playBeep(260, 'sawtooth', 0.3);
      return;
    }
    setPinError('');
    setRideStage('in_transit');
    if (soundEnabled) playBeep(1200, 'sine', 0.35);
    setTripToast(`Ride Started! Driving to ${activeDispatch.dropoffAddress}`);
    setTimeout(() => setTripToast(''), 4000);

    if (supabase && activeDispatch.id) {
      try {
        await supabase
          .from('trips')
          .update({
            status: 'in_progress',
            updatedAt: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', activeDispatch.id);
        console.log('✅ Updated trip status to in_progress in Supabase:', activeDispatch.id);
      } catch (err) {
        console.error('Failed to update trip to in_progress in Supabase:', err);
      }
    }
  };

  const handleCompleteTrip = async () => {
    if (!activeDispatch) return;
    const fare = activeDispatch.fareAmount;
    setCompletedTrips((c) => c + 1);
    setTodayEarnings((e) => Number((e + fare).toFixed(2)));

    // Record into trip history
    const newRecord: CompletedTripRecord = {
      id: activeDispatch.id,
      passengerName: activeDispatch.passengerName,
      passengerPhone: activeDispatch.passengerPhone,
      pickup: activeDispatch.pickupAddress,
      dropoff: activeDispatch.dropoffAddress,
      fare: activeDispatch.fareAmount,
      paymentMethod: activeDispatch.paymentMethod,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: 'Today',
      duration: activeDispatch.tripDuration,
      distance: activeDispatch.tripDistance,
      status: 'completed',
    };
    setTripHistory((prev) => [newRecord, ...prev]);

    setRideStage('completed');
    if (soundEnabled) {
      playBeep(1318, 'sine', 0.4);
      setTimeout(() => playBeep(1567, 'sine', 0.4), 200);
    }

    if (supabase && activeDispatch.id) {
      try {
        await supabase
          .from('trips')
          .update({
            status: 'completed',
            paymentStatus: 'paid',
            updatedAt: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', activeDispatch.id);
        console.log('✅ Trip marked as completed in Supabase:', activeDispatch.id);
      } catch (err) {
        console.error('Failed to mark trip as completed in Supabase:', err);
      }
    }
  };

  const handleResetToIdle = () => {
    setRideStage('idle');
    setActiveDispatch(null);
    setEnteredPin('');
    setPinError('');
  };

  // ── Map Coordinates ──────────────────────────────────────────────────────────
  const mapCenter: [number, number] = useMemo(() => {
    if (activeDispatch) {
      if (rideStage === 'to_pickup' || rideStage === 'at_pickup') {
        return [activeDispatch.pickupLng, activeDispatch.pickupLat];
      }
      return [activeDispatch.dropoffLng, activeDispatch.dropoffLat];
    }
    return [activeHotspot.lng, activeHotspot.lat];
  }, [activeDispatch, rideStage, activeHotspot]);

  const mapPickup = useMemo(() => {
    if (!activeDispatch) return undefined;
    return {
      lat: activeDispatch.pickupLat,
      lng: activeDispatch.pickupLng,
      name: activeDispatch.pickupAddress,
    };
  }, [activeDispatch]);

  const mapDropoff = useMemo(() => {
    if (!activeDispatch) return undefined;
    return {
      lat: activeDispatch.dropoffLat,
      lng: activeDispatch.dropoffLng,
      name: activeDispatch.dropoffAddress,
    };
  }, [activeDispatch]);

  const mapDriver = useMemo(() => {
    return {
      lat: activeHotspot.lat,
      lng: activeHotspot.lng,
      name: `${driverName} (${driverPlate})`,
      bearing: 45,
    };
  }, [activeHotspot, driverName, driverPlate]);

  // Timer ring SVG calculations
  const timerRadius = 24;
  const circumference = 2 * Math.PI * timerRadius;
  const strokeDashoffset = circumference - (dispatchTimeLeft / 15) * circumference;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TAB 1: RADAR / HOME VIEW (Full screen map & active dispatch)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const renderRadarView = () => (
    <div className="relative flex-1 w-full h-full min-h-0 flex flex-col overflow-hidden">
      {/* ── FULL SCREEN MAP CANVAS ─────────────────────────────────────────── */}
      <div className="absolute inset-0 w-full h-full">
        <MapboxMap
          center={mapCenter}
          zoom={rideStage === 'idle' ? 14 : 15}
          pickup={mapPickup}
          dropoff={mapDropoff}
          driver={mapDriver}
          showRoute={rideStage !== 'idle'}
          className="w-full h-full"
        />
      </div>

      {/* ── TOP FLOATING CONTROL BAR ─────────────────────────────────────────── */}
      <div className="relative z-30 px-3 pt-3 flex flex-col gap-2.5 pointer-events-auto">
        {/* Top Header Row */}
        <div
          className="rounded-2xl p-2.5 flex items-center justify-between gap-2 shadow-2xl"
          style={glass}
        >
          {/* Driver mini identity */}
          <div
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            onClick={() => setActiveTab('profile')}
            title="Open driver profile"
          >
            <DriverAvatar
              name={driverName}
              avatarUrl={driverAvatar}
              size="sm"
              isOnline={isOnline}
              showOnlineStatus
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm text-white truncate">{driverName}</span>
                <span
                  className="text-[9px] font-black px-1.5 py-0.5 rounded uppercase"
                  style={{ background: 'rgba(250,204,21,0.2)', color: YELLOW }}
                >
                  Okada
                </span>
              </div>
              <p className="text-[11px] text-white/50 font-medium truncate">
                {driverPlate} · <span className="text-yellow-400 font-bold">{currentBaseZone || activeHotspot.name}</span>
              </p>
            </div>
          </div>

          {/* Notification Bell Inbox + Sound Toggle */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              id="dd-notification-bell-btn"
              type="button"
              onClick={() => setShowInboxDrawer(true)}
              className="relative w-8 h-8 rounded-xl flex items-center justify-center bg-white/5 text-white/70 hover:text-yellow-400 transition active:scale-95 cursor-pointer"
              title="Notifications & Messages"
            >
              <Bell className="w-4 h-4" />
              {driverInbox.unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center px-1 ring-2 ring-slate-900">
                  {driverInbox.unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="w-8 h-8 rounded-xl flex items-center justify-center bg-white/5 text-white/60 hover:text-white transition active:scale-95 cursor-pointer"
              title={soundEnabled ? 'Mute Alert Sounds' : 'Unmute Alert Sounds'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-yellow-400" /> : <VolumeX className="w-4 h-4 text-white/40" />}
            </button>
          </div>
        </div>

        {/* ── LARGE, PROMINENT ONLINE / OFFLINE DUTY TOGGLE (hidden during active trips) ── */}
        {rideStage === 'idle' && (
        <div className="flex justify-center">
          <button
            id="dd-duty-toggle-btn"
            type="button"
            onClick={handleToggleOnline}
            className="w-full max-w-md py-3 px-5 rounded-2xl font-black text-sm transition-all duration-300 active:scale-98 flex items-center justify-between shadow-2xl cursor-pointer"
            style={
              isOnline
                ? {
                    background: 'linear-gradient(135deg, rgba(16,185,129,0.92) 0%, rgba(5,150,105,0.92) 100%)',
                    border: '1.5px solid rgba(52,211,153,0.6)',
                    color: '#ffffff',
                    boxShadow: '0 8px 30px rgba(16,185,129,0.35)',
                  }
                : {
                    background: 'linear-gradient(135deg, rgba(30,41,59,0.95) 0%, rgba(15,23,42,0.95) 100%)',
                    border: '1.5px solid rgba(255,255,255,0.15)',
                    color: 'rgba(255,255,255,0.7)',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
                  }
            }
          >
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-3.5 w-3.5">
                {isOnline && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-3.5 w-3.5 ${
                    isOnline ? 'bg-white' : 'bg-slate-400'
                  }`}
                />
              </span>
              <div className="text-left">
                <p className="text-xs font-black tracking-wider uppercase">
                  {isOnline ? 'YOU ARE ONLINE' : 'YOU ARE OFFLINE'}
                </p>
                <p className="text-[10px] font-semibold opacity-80">
                  {isOnline ? 'Broadcasting live to Ashaiman passengers' : 'Tap to go online and receive dispatches'}
                </p>
              </div>
            </div>

            <div
              className={`px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 ${
                isOnline ? 'bg-black/20 text-white' : 'bg-yellow-400 text-slate-950 shadow-md'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{isOnline ? 'Active' : 'Go Online'}</span>
            </div>
          </button>
        </div>
        )}

        {/* ── COMPACT 3-COLUMN METRICS BAR (hidden during active trips) ────────── */}
        {rideStage === 'idle' && (
        <div className="grid grid-cols-3 gap-2 w-full max-w-md mx-auto">
          <div
            className="rounded-2xl p-2 text-center flex flex-col items-center justify-center shadow-lg"
            style={glassBright}
          >
            <span className="text-[9px] font-black uppercase text-white/40 tracking-wider">Trips</span>
            <span className="text-base font-black text-white mt-0.5">{completedTrips}</span>
            <span className="text-[10px] font-bold text-white/50">Today</span>
          </div>

          <div
            className="rounded-2xl p-2 text-center flex flex-col items-center justify-center shadow-lg"
            style={glassBright}
          >
            <span className="text-[9px] font-black uppercase text-white/40 tracking-wider">Rating</span>
            <span className="text-base font-black text-yellow-400 mt-0.5 flex items-center gap-0.5">
              <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
              {driverRating.toFixed(1)}
            </span>
            <span className="text-[10px] font-bold text-emerald-400">Verified</span>
          </div>

          <div
            className="rounded-2xl p-2 text-center flex flex-col items-center justify-center shadow-lg"
            style={glassBright}
          >
            <span className="text-[9px] font-black uppercase text-white/40 tracking-wider">Online</span>
            <span className="text-base font-black text-emerald-400 mt-0.5">{formattedOnlineHours}</span>
            <span className="text-[10px] font-bold text-white/50">Shift</span>
          </div>
        </div>
        )}
      </div>

      {/* ── BOTTOM SHEET: ASHAIMAN HOTSPOTS (only when online & idle) ────────── */}
      {isOnline && rideStage === 'idle' && (
        <div className="absolute bottom-20 inset-x-3 z-30 pointer-events-auto">
          <div
            className="rounded-3xl p-3 shadow-2xl max-w-md mx-auto w-full border border-white/10 space-y-2"
            style={{
              background: 'rgba(11, 15, 26, 0.90)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
            }}
          >
            <div className="w-9 h-1 rounded-full bg-white/15 mx-auto" />
            <InstallAppButton />
            <button
              id="dd-check-orders-btn"
              type="button"
              onClick={handleCheckOpenOrders}
              disabled={checkingOrders}
              className="w-full py-2.5 px-4 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              style={{ background: YELLOW, color: '#111827', boxShadow: '0 6px 20px rgba(250,204,21,0.30)' }}
            >
              {checkingOrders ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                  Checking Open Orders…
                </>
              ) : (
                <>
                  <Navigation className="w-3.5 h-3.5" />
                  Check Available Orders
                </>
              )}
            </button>
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-400" />
                <span className="text-[10px] font-black uppercase text-white tracking-wider">Hotspots</span>
              </div>
              <span className="text-[10px] font-semibold text-white/40">Tap to focus zone</span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scrollbar-none py-0.5">
              {ASHAIMAN_HOTSPOTS.map((spot) => {
                const isSelected = activeHotspot.id === spot.id;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => {
                      setActiveHotspot(spot);
                      if (soundEnabled) playBeep(600, 'sine', 0.1);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={
                      isSelected
                        ? {
                            background: 'rgba(250,204,21,0.22)',
                            border: `1.5px solid ${YELLOW}`,
                            color: YELLOW,
                            boxShadow: '0 0 10px rgba(250,204,21,0.25)',
                          }
                        : {
                            background: 'rgba(255,255,255,0.05)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            color: 'rgba(255,255,255,0.75)',
                          }
                    }
                  >
                    <span>{spot.emoji}</span>
                    <span className="text-[11px] font-bold">{spot.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Floating Offline Prompt when Driver is Offline */}
      {!isOnline && rideStage === 'idle' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-slate-950/75 backdrop-blur-sm pointer-events-auto">
          <div className="w-16 h-16 rounded-full bg-slate-800 border-2 border-slate-700 flex items-center justify-center mb-3 shadow-2xl">
            <Power className="w-8 h-8 text-slate-500" />
          </div>
          <h2 className="text-xl font-black text-white mb-1">You Are Currently Offline</h2>
          <p className="text-xs text-white/60 max-w-xs mb-5 font-medium">
            Tap Go Online to broadcast your location to passengers looking for verified Okada rides in Ashaiman.
          </p>
          <button
            onClick={handleToggleOnline}
            className="py-3.5 px-8 rounded-2xl font-black text-sm transition-all active:scale-95 shadow-xl flex items-center gap-2 cursor-pointer"
            style={{ background: YELLOW, color: '#111827', boxShadow: '0 8px 30px rgba(250,204,21,0.45)' }}
          >
            <Power className="w-4 h-4" />
            <span>Go Online Now</span>
          </button>
        </div>
      )}

      {/* ── ACTIVE TRIP NAVIGATION TOP BANNER ─────────────────────────────────── */}
      {rideStage !== 'idle' && activeDispatch && (
        <div className="absolute top-3 inset-x-3 z-30 flex flex-col gap-2 pointer-events-auto">
          <div
            className="rounded-2xl p-3.5 shadow-2xl flex items-center justify-between border"
            style={{
              background: 'rgba(15,23,42,0.92)',
              backdropFilter: 'blur(20px)',
              borderColor: 'rgba(250,204,21,0.3)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0"
                style={{ background: 'rgba(250,204,21,0.18)', color: YELLOW }}
              >
                <Navigation className="w-5 h-5 text-yellow-400 rotate-45" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-yellow-400">
                  {rideStage === 'to_pickup' && 'Heading to Pickup'}
                  {rideStage === 'at_pickup' && 'At Pickup Location'}
                  {rideStage === 'in_transit' && 'In Transit to Destination'}
                </p>
                <p className="text-sm font-extrabold text-white truncate">
                  {rideStage === 'to_pickup' && activeDispatch.pickupAddress}
                  {rideStage === 'at_pickup' && 'Passenger Meetup & PIN'}
                  {rideStage === 'in_transit' && activeDispatch.dropoffAddress}
                </p>
              </div>
            </div>

            {/* Navigation Actions: Call & SOS */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                id="dd-call-passenger-btn"
                type="button"
                onClick={() => setShowCallModal(true)}
                className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center transition active:scale-95 cursor-pointer"
                title="Call passenger"
              >
                <Phone className="w-4 h-4" />
              </button>
              <SOSEmergencyButton
                passengerName={activeDispatch.passengerName}
                passengerPhone={activeDispatch.passengerPhone}
                driverName={driverName}
                driverPlate={driverPlate}
                driverModel={driverModel}
                pickupAddress={activeDispatch.pickupAddress}
                dropoffAddress={activeDispatch.dropoffAddress}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── NOTIFICATION TOAST ─────────────────────────────────────────────────── */}
      {tripToast && (
        <div className="absolute top-20 inset-x-4 z-40 flex justify-center pointer-events-none">
          <div className="bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 text-xs px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold">{tripToast}</span>
          </div>
        </div>
      )}

      {/* ── BOTTOM ACTIVE TRIP ACTION CONTROLLER (STAGE STEPPER) ───────────────── */}
      {rideStage !== 'idle' && activeDispatch && (
        <div className="relative z-30 px-4 pb-3 pt-2 pointer-events-auto">
          <div
            className="p-4 rounded-3xl border shadow-2xl max-w-md mx-auto space-y-3"
            style={{
              background: 'rgba(15,23,42,0.95)',
              backdropFilter: 'blur(20px)',
              borderColor: 'rgba(255,255,255,0.12)',
            }}
          >
            {/* STAGE 1: TO PICKUP */}
            {rideStage === 'to_pickup' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/60 font-bold">Step 1 of 3: Pickup Navigation</span>
                  <span className="text-yellow-400 font-extrabold">{activeDispatch.pickupDistance}</span>
                </div>
                <button
                  id="dd-arrived-pickup-btn"
                  type="button"
                  onClick={handleArrivedAtPickup}
                  className="w-full py-4 rounded-2xl font-black text-base transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-xl"
                  style={{
                    background: YELLOW,
                    color: '#111827',
                    boxShadow: '0 8px 32px rgba(250,204,21,0.45)',
                  }}
                >
                  <span>📍</span>
                  <span>Arrived at Pickup Station</span>
                  <ChevronRight className="w-5 h-5 ml-1" />
                </button>
              </div>
            )}

            {/* STAGE 2: AT PICKUP (Helmet Check & PIN Verification) */}
            {rideStage === 'at_pickup' && (
              <div className="space-y-3">
                <div
                  className="p-3 rounded-2xl flex items-center gap-3 border text-xs"
                  style={{
                    background: 'rgba(250,204,21,0.1)',
                    borderColor: 'rgba(250,204,21,0.3)',
                  }}
                >
                  <span className="text-2xl">🪖</span>
                  <div>
                    <p className="font-extrabold text-white">Passenger Helmet Verification</p>
                    <p className="text-[11px] text-white/50">
                      Ensure passenger wears safety helmet before commencing trip.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-white/60">
                      Ask passenger for their 4-digit Ride PIN
                    </label>
                  </div>

                  <input
                    id="dd-trip-pin-input"
                    type="text"
                    maxLength={4}
                    value={enteredPin}
                    placeholder="e.g. 4022"
                    onChange={(e) => {
                      setEnteredPin(e.target.value);
                      setPinError('');
                    }}
                    className="w-full text-center text-2xl tracking-[0.5em] font-black rounded-2xl py-3 px-4 outline-none border transition-all"
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      borderColor: pinError ? '#ef4444' : 'rgba(255,255,255,0.15)',
                      color: YELLOW,
                    }}
                  />
                  {pinError && <p className="text-xs text-rose-400 font-bold text-center">{pinError}</p>}
                </div>

                <button
                  id="dd-start-ride-btn"
                  type="button"
                  onClick={handleVerifyPinAndStart}
                  className="w-full py-4 rounded-2xl font-black text-base transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-xl"
                  style={{
                    background: '#10b981',
                    color: '#ffffff',
                    boxShadow: '0 8px 32px rgba(16,185,129,0.35)',
                  }}
                >
                  <RocketIcon className="w-5 h-5" />
                  <span>Start Ride (Verify PIN)</span>
                  <ChevronRight className="w-5 h-5 ml-1" />
                </button>
              </div>
            )}

            {/* STAGE 3: IN TRANSIT */}
            {rideStage === 'in_transit' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/60 font-bold">Step 3 of 3: Ride In Progress</span>
                  <span className="text-emerald-400 font-extrabold">Fare-Free Pilot</span>
                </div>

                <button
                  id="dd-complete-trip-btn"
                  type="button"
                  onClick={handleCompleteTrip}
                  className="w-full py-4 rounded-2xl font-black text-base transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-xl"
                  style={{
                    background: YELLOW,
                    color: '#111827',
                    boxShadow: '0 8px 32px rgba(250,204,21,0.45)',
                  }}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Complete Trip</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── SLIDE-UP DISPATCH REQUEST MODAL (15-second countdown) ──────────────── */}
      {activeDispatch && rideStage === 'idle' && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 backdrop-blur-md animate-fade-in pointer-events-auto p-0 sm:p-4">
          <div
            id="dd-dispatch-modal"
            className="w-full max-w-lg rounded-t-[32px] sm:rounded-3xl p-5 sm:p-6 border-t sm:border border-yellow-400/40 shadow-[0_-12px_60px_rgba(0,0,0,0.9),0_0_35px_rgba(250,204,21,0.25)] relative space-y-4 max-h-[92vh] overflow-y-auto no-scrollbar"
            style={{
              background: 'linear-gradient(180deg, #0f172a 0%, #030712 100%)',
            }}
          >
            {/* Top Pull Handle for clean sheet appearance */}
            <div className="w-12 h-1.5 rounded-full bg-white/20 mx-auto -mt-1 mb-2" />
            {/* Header with Circular Timer Ring */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                  <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                    <circle
                      cx="28"
                      cy="28"
                      r={timerRadius}
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth="4"
                      fill="none"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={timerRadius}
                      stroke={dispatchTimeLeft <= 5 ? '#ef4444' : YELLOW}
                      strokeWidth="4"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      fill="none"
                      className="transition-all duration-1000 ease-linear"
                    />
                  </svg>
                  <span
                    className={`absolute font-black text-sm ${
                      dispatchTimeLeft <= 5 ? 'text-rose-400 animate-pulse' : 'text-yellow-400'
                    }`}
                  >
                    {dispatchTimeLeft}s
                  </span>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full uppercase bg-yellow-400/20 text-yellow-400 border border-yellow-400/40">
                      Okada Ride Request
                    </span>
                    <span className="text-xs text-white/50 font-bold">15s countdown</span>
                  </div>
                  <h3 className="text-lg font-black text-white mt-0.5">Incoming Trip Request</h3>
                </div>
              </div>
            </div>

            {/* Passenger Snapshot */}
            <div
              className="p-3.5 rounded-2xl flex items-center justify-between border"
              style={{
                background: 'rgba(255,255,255,0.04)',
                borderColor: 'rgba(255,255,255,0.08)',
              }}
            >
              <div className="flex items-center gap-3">
                <img
                  src={activeDispatch.passengerPhoto}
                  alt={activeDispatch.passengerName}
                  className="w-10 h-10 rounded-full object-cover border border-yellow-400/50"
                />
                <div>
                  <p className="text-sm font-black text-white">{activeDispatch.passengerName}</p>
                  <div className="flex items-center gap-1.5 text-xs text-white/50">
                    <span className="flex items-center text-yellow-400 font-bold">
                      <Star className="w-3 h-3 fill-yellow-400 text-yellow-400 mr-0.5" />
                      {activeDispatch.passengerRating}
                    </span>
                    <span>·</span>
                    <span className="text-emerald-400 font-semibold">Helmet Verified 🪖</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pickup & Dropoff Route Details */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-white/40 uppercase tracking-wider text-[10px]">Pickup</p>
                    <span className="text-yellow-400 font-bold text-[11px]">
                      {activeDispatch.pickupDistance} ({activeDispatch.pickupDuration})
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-white truncate">
                    {activeDispatch.pickupAddress}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-rose-500/20 border border-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-white/40 uppercase tracking-wider text-[10px]">Drop-off</p>
                    <span className="text-white/60 font-bold text-[11px]">
                      {activeDispatch.tripDistance} (~{activeDispatch.tripDuration})
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-white truncate">
                    {activeDispatch.dropoffAddress}
                  </p>
                </div>
              </div>
            </div>

            {/* ── MASSIVE EASY-TAP BUTTONS DESIGNED FOR MOTORCYCLE MOUNT ── */}
            <div className="space-y-2.5 pt-1">
              {/* HUGE ACCEPT TRIP BUTTON (Neon yellow/green, 64px height) */}
              <button
                id="dd-dispatch-accept-btn"
                type="button"
                onClick={handleAcceptDispatch}
                disabled={acceptingDispatch}
                className="w-full h-16 rounded-2xl font-black text-base sm:text-lg transition-all active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-3 cursor-pointer select-none shadow-[0_8px_32px_rgba(250,204,21,0.5),0_0_20px_rgba(34,197,94,0.3)] relative overflow-hidden group"
                style={{
                  background: 'linear-gradient(135deg, #FACC15 0%, #22C55E 100%)',
                  color: '#020617',
                }}
              >
                <div className="w-8 h-8 rounded-full bg-black/15 flex items-center justify-center shrink-0">
                  <Check className="w-5 h-5 text-slate-950 stroke-[3]" />
                </div>
                <span className="tracking-wide uppercase font-black">
                  {acceptingDispatch ? 'ACCEPTING…' : 'ACCEPT TRIP'}
                </span>
                <ArrowRight className="w-5 h-5 ml-1 transition-transform group-hover:translate-x-1" />
              </button>

              {/* LARGE DECLINE BUTTON */}
              <button
                id="dd-dispatch-decline-btn"
                type="button"
                onClick={handleDeclineDispatch}
                className="w-full h-13 py-3 rounded-2xl font-bold text-sm transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer select-none"
                style={{
                  background: 'rgba(239,68,68,0.12)',
                  border: '1.5px solid rgba(239,68,68,0.35)',
                  color: '#fca5a5',
                }}
              >
                <X className="w-4 h-4 text-rose-400 stroke-[2.5]" />
                <span>Decline Order</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TAB 2: TRIPS VIEW (Completed Ride History)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const renderTripsView = () => {
    const filteredTrips =
      tripsFilter === 'today'
        ? tripHistory.filter((t) => t.date === 'Today')
        : tripHistory;

    return (
      <div className="flex-1 overflow-y-auto pb-24 px-4 md:px-6 pt-5">
        <div className="max-w-md mx-auto space-y-5">
          {/* Header & Earnings Summary Card */}
          <div className="p-5 rounded-3xl space-y-4" style={glass}>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-yellow-400">
                  Performance Ledger
                </span>
                <h2 className="text-xl font-black text-white mt-0.5">Completed Trips</h2>
              </div>
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0"
                style={{ background: 'rgba(250,204,21,0.18)', color: YELLOW }}
              >
                <Clock className="w-5 h-5 text-yellow-400" />
              </div>
            </div>

            {/* Metric pill row */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <div className="text-center p-2 rounded-xl bg-white/[0.03]">
                <p className="text-[10px] uppercase font-bold text-white/40">Total Trips</p>
                <p className="text-lg font-black text-white mt-0.5">{completedTrips}</p>
              </div>
              <div className="text-center p-2 rounded-xl bg-white/[0.03]">
                <p className="text-[10px] uppercase font-bold text-white/40">Online</p>
                <p className="text-lg font-black text-emerald-400 mt-0.5">{formattedOnlineHours}</p>
              </div>
              <div className="text-center p-2 rounded-xl bg-white/[0.03]">
                <p className="text-[10px] uppercase font-bold text-white/40">Rating</p>
                <p className="text-lg font-black text-yellow-400 mt-0.5">{driverRating.toFixed(1)} ★</p>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/[0.05] border border-white/10">
              <button
                type="button"
                onClick={() => setTripsFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  tripsFilter === 'all'
                    ? 'bg-yellow-400 text-slate-950 shadow-md font-black'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                All Trips ({tripHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setTripsFilter('today')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  tripsFilter === 'today'
                    ? 'bg-yellow-400 text-slate-950 shadow-md font-black'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                Today Only
              </button>
            </div>
            <span className="text-[11px] font-bold text-white/40">Ashaiman Zone</span>
          </div>

          {/* Trip Cards List */}
          <div className="space-y-3">
            {filteredTrips.map((trip) => (
              <div
                key={trip.id}
                className="p-4 rounded-3xl border transition-all duration-200 hover:border-yellow-400/40 space-y-3"
                style={glassBright}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      ✓ Completed
                    </span>
                    <span className="text-xs text-white/50 font-bold">{trip.time}</span>
                  </div>
                  <span className="text-xs font-black text-white/60 uppercase tracking-wider">
                    Free Pilot
                  </span>
                </div>

                {/* Route points */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                    <span className="text-white/80 font-bold truncate">{trip.pickup}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 shrink-0" />
                    <span className="text-white/80 font-bold truncate">{trip.dropoff}</span>
                  </div>
                </div>

                {/* Passenger & payment metadata */}
                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50 font-medium">
                  <span>Passenger: <strong className="text-white font-bold">{trip.passengerName}</strong></span>
                  <span className="uppercase font-bold text-yellow-400/90">{trip.paymentMethod}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TAB 3: DEDICATED DRIVER PROFILE TAB
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const renderProfileView = () => (
    <div className="flex-1 overflow-y-auto pb-28 px-4 md:px-6 pt-5">
      <div className="max-w-md mx-auto space-y-5">
        {/* Driver Avatar & Name Card */}
        <div className="flex flex-col items-center gap-4 py-6 rounded-3xl text-center shadow-xl" style={glass}>
          <DriverAvatar
            name={driverName}
            avatarUrl={driverAvatar}
            size="xl"
            isOnline={isOnline}
            showOnlineStatus
          />

          <div>
            <div className="flex items-center justify-center gap-1.5">
              <h2 className="text-xl font-extrabold text-white">{driverName}</h2>
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <p className="text-xs font-bold text-yellow-400 mt-0.5">Verified SafMove Okada Partner</p>
            <p className="text-xs text-white/50 font-medium mt-1">{driverPhone}</p>
          </div>

          {/* Quick Metrics stats row */}
          <div className="flex gap-8 text-center pt-1 justify-center border-t border-white/10 w-full px-6">
            <div>
              <p className="text-base font-black text-white">{completedTrips}</p>
              <p className="text-[10px] text-white/40 font-bold uppercase tracking-wider">Trips</p>
            </div>
            <div>
              <p className="text-base font-black text-yellow-400">{driverRating.toFixed(2)} ★</p>
              <p className="text-[10px] text-white/40 font-bold uppercase tracking-wider">Rating</p>
            </div>
            <div>
              <p className="text-base font-black text-emerald-400">100%</p>
              <p className="text-[10px] text-white/40 font-bold uppercase tracking-wider">Safety</p>
            </div>
          </div>

          {/* Edit Profile Action Button */}
          <div className="w-full px-6 pt-1">
            <button
              id="dd-edit-profile-btn"
              type="button"
              onClick={handleOpenEditModal}
              className="w-full py-3.5 px-4 rounded-2xl font-black text-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-lg group"
              style={{
                background: 'rgba(250,204,21,0.14)',
                border: `1.5px solid ${YELLOW}`,
                color: YELLOW,
              }}
            >
              <Edit3 className="w-4 h-4 transition-transform group-hover:scale-110" />
              <span>Edit Profile &amp; Vehicle Details</span>
            </button>
          </div>
        </div>

        {/* ── VEHICLE DETAILS CARD ─────────────────────────────────────────── */}
        <div className="rounded-3xl p-5 space-y-4" style={glass}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-2xl">🏍️</span>
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-yellow-400">
                  Vehicle Details
                </p>
                <h3 className="text-base font-black text-white">Okada Motorcycle</h3>
              </div>
            </div>
            <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
              Active
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04]">
              <span className="text-white/50 font-semibold">Make &amp; Model:</span>
              <span className="text-white font-extrabold">{driverModel}</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04]">
              <span className="text-white/50 font-semibold">License Plate:</span>
              <span className="text-yellow-400 font-black tracking-wider text-sm">{driverPlate}</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04]">
              <span className="text-white/50 font-semibold">Vehicle Color:</span>
              <span className="text-white font-extrabold">{driverColor}</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04]">
              <span className="text-white/50 font-semibold">Primary Base Hub:</span>
              <span className="text-white font-extrabold">{currentBaseZone}</span>
            </div>
          </div>
        </div>

        {/* ── SAFETY STATUS BADGE CARD ─────────────────────────────────────── */}
        <div
          className="rounded-3xl p-5 space-y-3 border"
          style={{
            background: 'linear-gradient(135deg, rgba(16,185,129,0.12) 0%, rgba(15,23,42,0.85) 100%)',
            borderColor: 'rgba(52,211,153,0.3)',
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-xl shrink-0">
              🪖
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  Safety Compliance Status
                </span>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950">
                  PASS
                </span>
              </div>
              <h4 className="text-sm font-black text-white mt-0.5">
                2 Passenger Helmets Verified
              </h4>
            </div>
          </div>

          <p className="text-xs text-white/60 leading-relaxed font-medium">
            This rider is equipped with 2 certified safety helmets complying with SafMove Ashaiman
            Community Rider standards.
          </p>

          <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <span className="text-white/40 font-semibold">DVLA License:</span>
              <p className="text-white font-bold">{driverLicense}</p>
            </div>
            <div>
              <span className="text-white/40 font-semibold">Ghana Card:</span>
              <p className="text-white font-bold">{driverGhanaCard}</p>
            </div>
          </div>
        </div>

        {/* ── OPERATING HUBS MULTI-SELECT ─────────────────────────────────── */}
        <div className="rounded-3xl p-4 space-y-2.5 border border-white/10" style={glassBright}>
          <p className="text-xs font-black uppercase tracking-wider text-white/60">Operating Hubs</p>
          <div className="flex flex-wrap gap-1.5">
            {ASHAIMAN_HOTSPOTS.map((spot) => {
              const active = operatingHubs.includes(spot.name);
              return (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => toggleOperatingHub(spot.name)}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer"
                  style={
                    active
                      ? { background: 'rgba(250,204,21,0.2)', border: `1px solid ${YELLOW}`, color: YELLOW }
                      : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.65)' }
                  }
                >
                  {spot.emoji} {spot.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── SETTINGS & ACTIONS LIST ──────────────────────────────────────── */}
        <div className="rounded-3xl overflow-hidden divide-y divide-white/5 shadow-xl" style={glassBright}>
          {/* New Order Ringtone */}
          <button
            type="button"
            onClick={() => { getOrUnlockAudioCtx(); setSoundEnabled((s) => !s); }}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">🔔</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">New Order Ringtone</p>
              <p className="text-[11px] text-white/40 font-medium truncate">
                {soundEnabled ? 'Alert chimes enabled' : 'Alert chimes muted'}
              </p>
            </div>
            <span className={`text-xs font-black px-2.5 py-1 rounded-xl ${soundEnabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
              {soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Loop Until Accepted */}
          <button
            type="button"
            onClick={() => setLoopRingtone((l) => !l)}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">🔁</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Loop Until Accepted</p>
              <p className="text-[11px] text-white/40 font-medium truncate">Repeat ringtone every 1.5s while request is open</p>
            </div>
            <span className={`text-xs font-black px-2.5 py-1 rounded-xl ${loopRingtone ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
              {loopRingtone ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Sound Test (unlocks browser autoplay) */}
          <button
            type="button"
            onClick={() => {
              getOrUnlockAudioCtx();
              playIncomingChime();
              setTripToast('🔊 Ringtone tested & audio unlocked');
              setTimeout(() => setTripToast(''), 2500);
            }}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">🔊</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Test Dispatch Sound</p>
              <p className="text-[11px] text-white/40 font-medium truncate">Unlocks browser autoplay for incoming orders</p>
            </div>
            <span className="text-[11px] font-black px-2.5 py-1 rounded-xl bg-yellow-400/20 text-yellow-400">Play</span>
          </button>

          {/* Helmet Check Reminder */}
          <button
            type="button"
            onClick={() => setHelmetReminder((h) => !h)}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">🪖</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Helmet Check Reminder</p>
              <p className="text-[11px] text-white/40 font-medium truncate">Confirm passenger helmet before starting trip</p>
            </div>
            <span className={`text-xs font-black px-2.5 py-1 rounded-xl ${helmetReminder ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
              {helmetReminder ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Change Password */}
          <button
            type="button"
            onClick={() => setShowDriverPwModal(true)}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">🔒</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Change Password</p>
              <p className="text-[11px] text-white/40 font-medium truncate">Update your driver account password</p>
            </div>
          </button>

          {/* Message Admin */}
          <button
            type="button"
            onClick={() => setShowMsgAdminModal(true)}
            className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
          >
            <span className="text-xl flex-shrink-0">💬</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">Message Admin</p>
              <p className="text-[11px] text-white/40 font-medium truncate">Send an alert or support request to operations</p>
            </div>
          </button>

          {/* Sign Out Option */}
          {onSignOut && (
            <button
              id="dd-signout-btn"
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center gap-4 px-5 py-4 transition-all duration-150 active:scale-[0.99] hover:bg-white/5 text-left cursor-pointer"
            >
              <span className="text-xl flex-shrink-0">🚪</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-rose-400">Sign Out</p>
                <p className="text-[11px] text-white/40 font-medium truncate">
                  Log out of this SafMove driver session
                </p>
              </div>
            </button>
          )}
        </div>

        <p className="text-center text-[10px] text-white/20 font-semibold pb-2">
          SafMove Driver Partner · Ashaiman v1.0 · Verified Platform
        </p>
      </div>
    </div>
  );

  // ── Bottom Nav Item Definitions ──────────────────────────────────────────────
  const NAV_ITEMS = [
    {
      id: 'radar' as const,
      label: 'Home / Radar',
      icon: <Radio className="w-5 h-5" />,
    },
    {
      id: 'trips' as const,
      label: 'Trips',
      icon: <Clock className="w-5 h-5" />,
    },
    {
      id: 'profile' as const,
      label: 'Profile',
      icon: <UserCheck className="w-5 h-5" />,
    },
  ];

  return (
    <div
      id="driver-dashboard-screen"
      className="h-[100dvh] w-full flex flex-col select-none relative overflow-hidden"
      style={{
        background: DARK_BG,
        fontFamily: "'Plus Jakarta Sans','Inter',sans-serif",
      }}
    >
      {/* ── MAIN TAB CONTENT (RADAR, TRIPS, PROFILE) ─────────────────────────── */}
      {activeTab === 'radar' && renderRadarView()}
      {activeTab === 'trips' && renderTripsView()}
      {activeTab === 'profile' && renderProfileView()}

      <NotificationsDrawer
        open={showInboxDrawer}
        onClose={() => setShowInboxDrawer(false)}
        onOpenSettings={() => setActiveTab('profile')}
        items={driverInbox.items}
        loading={driverInbox.loading}
        error={driverInbox.error}
        unreadCount={driverInbox.unreadCount}
        onMarkRead={driverInbox.markAsRead}
        onMarkAllRead={driverInbox.markAllRead}
        onRefresh={driverInbox.refresh}
      />

      {showDriverPwModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" onClick={() => setShowDriverPwModal(false)}>
          <form onSubmit={handleDriverChangePassword} onClick={e => e.stopPropagation()} className="w-full max-w-sm rounded-3xl p-5 border border-white/10 space-y-4" style={{ background: '#0B0F1A' }}>
            <h3 className="text-base font-black text-white">Change Password</h3>
            <input
              type="password"
              required
              minLength={6}
              placeholder="New password (min 6 chars)"
              value={driverNewPw}
              onChange={e => setDriverNewPw(e.target.value)}
              className="w-full rounded-2xl px-4 py-3 text-sm text-white bg-white/5 border border-white/15 outline-none focus:border-yellow-400"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowDriverPwModal(false)} className="flex-1 py-2.5 rounded-xl font-bold text-xs text-white/70 bg-white/10">Cancel</button>
              <button type="submit" disabled={driverPwSaving} className="flex-1 py-2.5 rounded-xl font-black text-xs text-slate-950 bg-yellow-400 disabled:opacity-60">
                {driverPwSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showMsgAdminModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm" onClick={() => setShowMsgAdminModal(false)}>
          <form onSubmit={handleDriverMessageAdmin} onClick={e => e.stopPropagation()} className="w-full max-w-sm rounded-3xl p-5 border border-white/10 space-y-4" style={{ background: '#0B0F1A' }}>
            <h3 className="text-base font-black text-white">Message Admin</h3>
            <textarea
              rows={4}
              required
              placeholder="Write a message to SafMove operations…"
              value={msgAdminText}
              onChange={e => setMsgAdminText(e.target.value)}
              className="w-full rounded-2xl px-4 py-3 text-sm text-white bg-white/5 border border-white/15 outline-none focus:border-yellow-400 resize-none"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowMsgAdminModal(false)} className="flex-1 py-2.5 rounded-xl font-bold text-xs text-white/70 bg-white/10">Cancel</button>
              <button type="submit" disabled={msgAdminSending} className="flex-1 py-2.5 rounded-xl font-black text-xs text-slate-950 bg-yellow-400 disabled:opacity-60">
                {msgAdminSending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── STICKY BOTTOM NAVIGATION BAR ─────────────────────────────────────── */}
      <nav
        id="dd-bottom-nav"
        className="sticky bottom-0 z-50 w-full flex-shrink-0"
        style={{
          background: 'rgba(9,15,30,0.92)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderTop: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div className="flex items-center justify-around max-w-lg mx-auto px-4 py-2.5">
          {NAV_ITEMS.map(({ id, label, icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                id={`dd-nav-${id}`}
                onClick={() => {
                  setActiveTab(id);
                  if (soundEnabled) playBeep(500, 'sine', 0.08);
                }}
                aria-label={label}
                className="flex flex-col items-center gap-1 px-6 py-2 rounded-2xl transition-all duration-200 active:scale-90 cursor-pointer"
                style={
                  isActive
                    ? {
                        background: `linear-gradient(135deg, ${YELLOW} 0%, #f5b800 100%)`,
                        color: '#111827',
                        boxShadow: '0 4px 16px rgba(250,204,21,0.40)',
                      }
                    : { color: 'rgba(255,255,255,0.42)' }
                }
              >
                {icon}
                <span className="text-[10px] font-bold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── PASSENGER CALL MODAL ──────────────────────────────────────────────── */}
      {showCallModal && activeDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div
            className="w-full max-w-sm rounded-3xl p-6 text-center space-y-4 border shadow-2xl"
            style={{
              background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
              borderColor: 'rgba(255,255,255,0.15)',
            }}
          >
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mx-auto text-2xl">
              📞
            </div>
            <div>
              <h3 className="text-lg font-black text-white">{activeDispatch.passengerName}</h3>
              <p className="text-xs text-white/50 font-medium">Ashaiman Passenger Contact</p>
              <p className="text-xl font-black text-yellow-400 mt-2">
                {activeDispatch.passengerPhone}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCallModal(false)}
                className="py-3 rounded-2xl font-bold text-xs bg-white/10 text-white/70 active:scale-95 cursor-pointer"
              >
                Dismiss
              </button>
              <a
                href={`tel:${activeDispatch.passengerPhone}`}
                className="py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-1.5 active:scale-95 shadow-lg"
                style={{ background: '#10b981', color: 'white' }}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call Now</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ── CELEBRATION SUMMARY MODAL (Trip Completed) ────────────────────────── */}
      {rideStage === 'completed' && activeDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div
            className="w-full max-w-sm rounded-3xl p-6 text-center space-y-5 border shadow-2xl"
            style={{
              background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
              borderColor: 'rgba(250,204,21,0.4)',
              boxShadow: '0 25px 60px rgba(250,204,21,0.2)',
            }}
          >
            <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mx-auto text-4xl shadow-xl">
              🎉
            </div>

            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded-full">
                Trip Completed
              </span>
              <h2 className="text-2xl font-black text-white mt-2">Ride Completed!</h2>
              <p className="text-xs text-white/60 font-medium">
                Passenger safely dropped off at {activeDispatch.dropoffAddress}.
              </p>
            </div>

            {/* Free Pilot Trip Summary */}
            <div
              className="p-4 rounded-2xl border space-y-2 text-left"
              style={{
                background: 'rgba(16,185,129,0.08)',
                borderColor: 'rgba(16,185,129,0.28)',
              }}
            >
              <div className="flex items-center justify-between text-xs text-white/60">
                <span>Trip Status:</span>
                <span className="text-emerald-400 font-extrabold uppercase">Completed</span>
              </div>
              <div className="flex items-center justify-between text-xs text-white/60">
                <span>Pilot Mode:</span>
                <span className="text-yellow-400 font-bold">Free-First Dispatch</span>
              </div>
            </div>

            <button
              id="dd-finish-summary-btn"
              type="button"
              onClick={handleResetToIdle}
              className="w-full py-4 rounded-2xl font-black text-base transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-xl"
              style={{
                background: YELLOW,
                color: '#111827',
                boxShadow: '0 8px 32px rgba(250,204,21,0.45)',
              }}
            >
              <span>Back to Online Radar</span>
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* ── EDIT DRIVER PROFILE & VEHICLE MODAL ──────────────────────────────── */}
      {showEditModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in pointer-events-auto">
          <div
            className="w-full max-w-md rounded-3xl p-5 sm:p-6 border shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar"
            style={{
              background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
              borderColor: 'rgba(250,204,21,0.35)',
              boxShadow: '0 25px 60px rgba(0,0,0,0.85)',
            }}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center"
                  style={{ background: 'rgba(250,204,21,0.15)', color: YELLOW }}
                >
                  <Edit3 className="w-4 h-4 text-yellow-400" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Edit Driver Profile</h3>
                  <p className="text-[10px] text-white/50 font-medium">Update details & vehicle information</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition active:scale-90 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Picture Picker Section */}
            <div className="p-4 rounded-2xl border space-y-3" style={glassBright}>
              <div className="flex items-center gap-4">
                <div className="relative">
                  <DriverAvatar
                    name={editFullName || driverName}
                    avatarUrl={editAvatarUrl}
                    size="lg"
                  />
                  <button
                    type="button"
                    onClick={() => photoFileInputRef.current?.click()}
                    title="Change profile picture"
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-yellow-400 text-slate-950 flex items-center justify-center shadow-md hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-white">Profile Photo</p>
                  <p className="text-[10px] text-white/50 font-medium mt-0.5">
                    {editAvatarUrl ? 'Custom photo uploaded' : 'Using styled initials avatar'}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => photoFileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-black transition-all active:scale-95 cursor-pointer flex items-center gap-1 shadow-sm"
                      style={{ background: YELLOW, color: '#111827' }}
                    >
                      <Upload className="w-3 h-3" />
                      <span>{editAvatarUrl ? 'Change' : 'Upload'}</span>
                    </button>
                    {editAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setEditAvatarUrl(undefined)}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-bold text-rose-300 bg-rose-950/40 border border-rose-500/25 active:scale-95 cursor-pointer flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Reset to Initials</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Hidden File Input */}
                <input
                  ref={photoFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </div>
            </div>

            {/* Input Fields */}
            <div className="space-y-3 text-xs">
              {/* Full Name */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                  Full Name (Registered Rider) <span className="text-yellow-400">*</span>
                </label>
                <input
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  placeholder="e.g. Joshua TetteyWayo"
                  className="w-full rounded-2xl px-3.5 py-2.5 text-sm text-white font-bold outline-none border transition-all"
                  style={{
                    background: 'rgba(255,255,255,0.05)',
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                />
              </div>

              {/* Phone Number */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                  Phone Number <span className="text-yellow-400">*</span>
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+233 24 819 2034"
                  className="w-full rounded-2xl px-3.5 py-2.5 text-sm text-white font-bold outline-none border transition-all"
                  style={{
                    background: 'rgba(255,255,255,0.05)',
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                />
              </div>

              {/* Vehicle Model & License Plate in 2 cols */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                    Motorcycle Model
                  </label>
                  <input
                    type="text"
                    value={editModel}
                    onChange={(e) => setEditModel(e.target.value)}
                    placeholder="e.g. Boxer 150cc"
                    className="w-full rounded-2xl px-3 py-2.5 text-xs text-white font-bold outline-none border transition-all"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      borderColor: 'rgba(255,255,255,0.12)',
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                    License Plate
                  </label>
                  <input
                    type="text"
                    value={editPlate}
                    onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
                    placeholder="e.g. M-24-AS 4022"
                    className="w-full rounded-2xl px-3 py-2.5 text-xs text-yellow-400 font-black tracking-wider uppercase outline-none border transition-all"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      borderColor: 'rgba(255,255,255,0.12)',
                    }}
                  />
                </div>
              </div>

              {/* Vehicle Color */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                  Vehicle Color
                </label>
                <input
                  type="text"
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value)}
                  placeholder="e.g. Black & Yellow"
                  className="w-full rounded-2xl px-3.5 py-2.5 text-xs text-white font-bold outline-none border transition-all"
                  style={{
                    background: 'rgba(255,255,255,0.05)',
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                />
              </div>

              {/* Base Station Hub Dropdown */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-white/50 mb-1">
                  Primary Base Station / Hub
                </label>
                <select
                  value={editBaseZone}
                  onChange={(e) => setEditBaseZone(e.target.value)}
                  className="w-full rounded-2xl px-3.5 py-2.5 text-xs text-white font-bold outline-none border transition-all cursor-pointer"
                  style={{
                    background: '#0f172a',
                    borderColor: 'rgba(250,204,21,0.3)',
                    color: '#ffffff',
                  }}
                >
                  {ASHAIMAN_BASE_HUBS.map((hub) => (
                    <option key={hub} value={hub} className="bg-slate-900 text-white py-1">
                      {hub}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="py-3 rounded-2xl font-bold text-xs bg-white/5 hover:bg-white/10 text-white/70 active:scale-95 cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isSavingProfile}
                onClick={handleSaveProfile}
                className="py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-lg disabled:opacity-60"
                style={{
                  background: YELLOW,
                  color: '#111827',
                  boxShadow: '0 8px 24px rgba(250,204,21,0.4)',
                }}
              >
                {isSavingProfile ? (
                  <>
                    <RotateCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Inline icon helper for Rocket
const RocketIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
    <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
    <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
    <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
  </svg>
);

export default DriverDashboard;
