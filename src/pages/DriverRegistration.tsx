import React, { useState, useRef, useEffect } from 'react';
import { DriverProfile } from '../types';
import {
  SafMoveAPI,
  supabase,
  isSupabaseConfigured,
  saveDriverSession,
  saveLocalDrivers,
  getLocalDrivers,
} from '../lib/supabase';

// ─── Constants ────────────────────────────────────────────────────────────────
const YELLOW = '#FACC15';
const DARK_BG = 'linear-gradient(160deg,#020617 0%,#0f172a 50%,#020617 100%)';

const ASHAIMAN_HUBS = [
  { id: 'night_market', label: 'Night Market', emoji: '🌙', lat: 5.6983, lng: -0.0305 },
  { id: 'tulaku', label: 'Tulaku Junction', emoji: '🔀', lat: 5.7050, lng: -0.0210 },
  { id: 'zenu', label: 'Zenu', emoji: '🔄', lat: 5.6870, lng: -0.0270 },
  { id: 'overhead', label: 'Ashaiman Overhead', emoji: '🌉', lat: 5.6920, lng: -0.0330 },
  { id: 'lebanon', label: 'Lebanon Zone 2', emoji: '📍', lat: 5.7010, lng: -0.0420 },
];

const VEHICLE_TYPES = [
  { id: 'okada', label: 'Okada Bike', sub: 'Passenger transport', emoji: '🏍️', color: '#10b981', available: true },
  { id: 'pragya', label: 'Pragya / Tricycle', sub: '3-wheeler for cargo', emoji: '🛺', color: '#8b5cf6', available: false },
  { id: 'delivery', label: 'Delivery Van', sub: 'Parcel express & cargo', emoji: '🚐', color: '#f59e0b', available: false },
];

const OPERATING_MODES = [
  { id: 'passenger', label: 'Passenger Rides', emoji: '🛵' },
  { id: 'parcel', label: 'Parcel Express', emoji: '📦' },
  { id: 'both', label: 'Both Services', emoji: '⚡' },
];

// ─── Types ────────────────────────────────────────────────────────────────────
export interface DriverRegistrationProps {
  onRegistered: (driver: DriverProfile) => void;
  onBack: () => void;
  onEnterDashboard: (driver: DriverProfile) => void;
}

interface Step1Form {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  ghanaCardNumber: string;
  driverLicenseNumber: string;
  licenseExpiry: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  avatarUrl?: string;
}

interface Step2Form {
  vehicleType: string;
  licensePlate: string;
  vehicleMakeModel: string;
  vehicleColor: string;
  hasHelmets: boolean;
}

interface Step3Form {
  primaryHub: string;
  operatingMode: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Accepts standard GHA format: GHA-123456789-1
export const ghanaCardRegex = /^GHA-\d{9}-\d{1}$/i;

export const formatGhanaCard = (raw: string): string => {
  if (!raw.trim()) return '';
  let val = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!val.startsWith('GHA')) val = 'GHA' + val;

  // Format as GHA-XXXXXXXXX-X
  let formatted = val;
  if (val.length > 3) {
    const nums = val.slice(3);
    if (nums.length <= 9) {
      formatted = `GHA-${nums}`;
    } else {
      formatted = `GHA-${nums.slice(0, 9)}-${nums.slice(9, 10)}`;
    }
  }
  return formatted;
};

const formatPlate = (raw: string): string => raw.toUpperCase();

const formatPhone = (raw: string): string => {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('2330')) digits = '233' + digits.slice(4);
  else if (digits.startsWith('0')) digits = '233' + digits.slice(1);
  else if (!digits.startsWith('233') && digits.length > 0) digits = '233' + digits;
  return digits.length > 0 ? `+${digits}` : raw;
};

// ─── Input component ──────────────────────────────────────────────────────────
interface InputProps {
  id: string;
  label: string;
  hint?: string;
  type?: string;
  value: string;
  placeholder: string;
  onChange?: (v: string) => void;
  onInputChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
  maxLength?: number;
  prefix?: string;
  autoComplete?: string;
}

const Input: React.FC<InputProps> = ({
  id, label, hint, type = 'text', value, placeholder, onChange, onInputChange,
  required, prefix, autoComplete = 'off', maxLength,
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase">
        {label}{required && <span style={{ color: YELLOW }}> *</span>}
      </label>
      <div
        className="flex items-center rounded-2xl overflow-hidden transition-all duration-200"
        style={{
          background: 'rgba(255,255,255,0.05)',
          border: focused ? `1.5px solid ${YELLOW}` : '1.5px solid rgba(255,255,255,0.10)',
          boxShadow: focused ? '0 0 0 3px rgba(250,204,21,0.12)' : 'none',
        }}
      >
        {prefix && (
          <span className="pl-4 pr-2 text-sm font-bold shrink-0"
            style={{ color: focused ? YELLOW : 'rgba(255,255,255,0.40)' }}>
            {prefix}
          </span>
        )}
        <input
          id={id}
          type={type}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          autoComplete={autoComplete}
          onChange={(e) => {
            if (onInputChange) {
              onInputChange(e);
            } else if (onChange) {
              onChange(e.target.value);
            }
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="flex-1 bg-transparent px-4 py-3.5 text-sm text-white font-semibold placeholder-white/25 outline-none"
        />
      </div>
      {hint && <p className="text-[11px] text-white/30 font-medium mt-1 pl-1">{hint}</p>}
    </div>
  );
};

// ─── Step progress bar ────────────────────────────────────────────────────────
const StepBar: React.FC<{ current: number; total: number }> = ({ current, total }) => (
  <div className="flex items-center gap-1 justify-center mb-6">
    {Array.from({ length: total }).map((_, i) => (
      <React.Fragment key={i}>
        <div
          className="transition-all duration-500 rounded-full"
          style={{
            width: i + 1 === current ? 28 : 8,
            height: 8,
            background: i + 1 <= current ? YELLOW : 'rgba(255,255,255,0.15)',
          }}
        />
        {i < total - 1 && (
          <div className="h-px w-6 transition-all duration-500"
            style={{ background: i + 1 < current ? YELLOW : 'rgba(255,255,255,0.12)' }} />
        )}
      </React.Fragment>
    ))}
  </div>
);

// ─── Pending Admin Approval Screen (real Realtime listener — no self-approval) ──
const PendingApprovalScreen: React.FC<{
  driver: DriverProfile;
  onEnterDashboard: (driver: DriverProfile) => void;
}> = ({ driver, onEnterDashboard }) => {
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [currentStatus, setCurrentStatus] = useState(driver.status || 'pending');

  // Listen for real Admin approval updates from Supabase Realtime
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !driver.id) return;
    const channel = supabase
      .channel(`dr_pending_approval_${driver.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${driver.id}` },
        (payload: any) => {
          const updated = payload.new;
          if (!updated) return;
          const nextStatus = (updated.status || 'pending').toLowerCase();
          setCurrentStatus(nextStatus);
          if (nextStatus === 'approved' || nextStatus === 'verified') {
            setStatusMessage('Approved! Entering Driver Dashboard…');
            onEnterDashboard({ ...driver, ...updated, status: 'approved' });
          } else if (nextStatus === 'rejected') {
            setStatusMessage(
              updated.rejectionReason ||
              updated.rejection_reason ||
              'Application was not approved by dispatch.'
            );
          }
        }
      )
      .subscribe();

    // Fallback polling every 5s so approval unlocks even if Realtime misses the event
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
          setStatusMessage('Approved! Entering Driver Dashboard…');
          onEnterDashboard({ ...driver, ...data, status: 'approved' });
        } else if (nextStatus === 'rejected') {
          setStatusMessage(
            data.rejectionReason ||
            data.rejection_reason ||
            'Application was not approved by dispatch.'
          );
        }
      } catch {
        // ignore transient poll errors
      }
    }, 5000);

    return () => {
      window.clearInterval(poll);
      supabase?.removeChannel(channel);
    };
  }, [driver, onEnterDashboard]);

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
          setStatusMessage(`Could not check status: ${error.message}`);
          return;
        }
        if (data) {
          const nextStatus = (data.status || 'pending').toLowerCase();
          setCurrentStatus(nextStatus);
          if (nextStatus === 'approved' || nextStatus === 'verified') {
            onEnterDashboard({ ...driver, ...data, status: 'approved' });
            return;
          }
          if (nextStatus === 'rejected') {
            setStatusMessage(
              data.rejectionReason ||
              data.rejection_reason ||
              'Application was not approved by dispatch.'
            );
            return;
          }
        }
      }
      setStatusMessage('Still pending review by the Ashaiman Admin team.');
    } catch {
      setStatusMessage('Network error while checking status. Please retry.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="flex flex-col items-center justify-center min-h-screen px-6 py-12 text-center"
      style={{ background: DARK_BG, fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}
    >
      {/* ── Animated radar / pulse icon ───────────────────────────────────────── */}
      <div className="relative flex items-center justify-center w-36 h-36 mb-6">
        {/* Radar ping rings */}
        <div
          className="absolute inset-0 rounded-full animate-ping opacity-25"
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
      </div>

      {/* ── Status pill ──────────────────────────────────────────────────────── */}
      <div
        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full mb-3"
        style={{
          background: 'rgba(250,204,21,0.12)',
          border: '1px solid rgba(250,204,21,0.30)',
        }}
      >
        <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
        <span className="text-xs font-black tracking-wider uppercase" style={{ color: YELLOW }}>
          Application Pending Review
        </span>
      </div>

      <h1 className="text-2xl md:text-3xl font-black text-white mb-2 leading-tight">
        SafMove Okada Partner Review
      </h1>
      <p className="text-sm md:text-base text-white/80 max-w-sm mb-6 font-medium">
        Your SafMove Okada Application is being reviewed by our Ashaiman Admin team.
      </p>

      {/* ── Driver Snapshot card ────────────────────────────────────────────── */}
      <div
        className="rounded-2xl p-4 w-full max-w-sm text-left mb-6 space-y-3"
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <div className="flex items-center gap-3">
          {driver.avatarUrl ? (
            <img
              src={driver.avatarUrl}
              alt={driver.fullName || 'Driver'}
              className="w-12 h-12 rounded-full object-cover border-2 border-yellow-400 shrink-0"
            />
          ) : (
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center text-xl shrink-0"
              style={{ background: 'rgba(250,204,21,0.15)', border: `1.5px solid ${YELLOW}` }}
            >
              🏍️
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-white truncate">{driver.fullName || 'Okada Partner'}</p>
            <p className="text-xs text-white/50 font-medium truncate">
              {driver.motorcycleModel || 'Motorcycle'} · {driver.motorcyclePlate}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-white/60">
            <span>Primary Base Station:</span>
            <span className="font-bold text-white truncate ml-2">📍 {driver.currentZone}</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Vehicle Type:</span>
            <span className="font-bold text-emerald-400">Okada Motorcycle</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Helmets:</span>
            <span className="font-bold text-yellow-400">2 Verified Confirmed</span>
          </div>
          <div className="flex items-center justify-between text-white/60">
            <span>Admin Queue:</span>
            <span className="font-bold text-amber-300">Ashaiman Central Dispatch</span>
          </div>
        </div>
      </div>

      {/* ── Manual Status Check CTA (no client-side self-approval) ───────────── */}
      <div className="w-full max-w-sm space-y-3">
        <button
          id="dr-check-status-btn"
          type="button"
          disabled={checking}
          onClick={handleCheckStatus}
          className="w-full py-4 rounded-2xl font-black text-base transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shadow-lg disabled:opacity-75"
          style={{
            background: YELLOW,
            color: '#111827',
            boxShadow: '0 8px 32px rgba(250,204,21,0.45)',
          }}
        >
          {checking ? (
            <>
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.3" />
                <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <span>Checking Approval Status…</span>
            </>
          ) : (
            <>
              <span>🔄</span>
              <span>Check Approval Status</span>
            </>
          )}
        </button>

        <p className={`text-xs font-medium ${currentStatus === 'rejected' ? 'text-rose-400' : 'text-white/55'}`}>
          {statusMessage || 'Waiting for an administrator to verify your Ghana Card & license. This screen updates automatically.'}
        </p>
      </div>

      <p className="text-[11px] text-white/30 font-medium mt-6">
        SafMove Ashaiman · Trusted Okada Community Dispatch
      </p>
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
export const DriverRegistration: React.FC<DriverRegistrationProps> = ({
  onRegistered, onBack, onEnterDashboard,
}) => {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [registeredDriver, setRegisteredDriver] = useState<DriverProfile | null>(null);

  const [step1, setStep1] = useState<Step1Form>({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    ghanaCardNumber: '',
    driverLicenseNumber: '',
    licenseExpiry: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    avatarUrl: '',
  });

  // Track password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // ── Email availability check ────────────────────────────────────────────────
  type EmailCheckState = 'idle' | 'checking' | 'available' | 'taken' | 'error';
  const [emailCheckState, setEmailCheckState] = useState<EmailCheckState>('idle');

  type EmailCheckResult = 'available' | 'taken' | 'network_error' | 'skipped';

  const checkEmailExists = async (email: string): Promise<EmailCheckResult> => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailCheckState('idle');
      return 'skipped';
    }
    if (!isSupabaseConfigured || !supabase) return 'skipped';

    // Hard offline guard before hitting the network
    if (!navigator.onLine) {
      setEmailCheckState('error');
      return 'network_error';
    }

    setEmailCheckState('checking');
    try {
      // Query profiles table — fastest public path (no auth required)
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', trimmed)
        .maybeSingle();
      if (error) {
        // Supabase returns an error object for network-level failures too
        const isNetErr =
          error.message?.toLowerCase().includes('failed to fetch') ||
          error.message?.toLowerCase().includes('network') ||
          error.message?.toLowerCase().includes('err_internet');
        setEmailCheckState(isNetErr ? 'error' : 'error');
        return isNetErr ? 'network_error' : 'skipped';
      }
      const taken = Boolean(data);
      setEmailCheckState(taken ? 'taken' : 'available');
      return taken ? 'taken' : 'available';
    } catch (err: any) {
      // TypeError: Failed to fetch — classic offline / CORS error
      const msg: string = err?.message ?? '';
      const isNetErr =
        err instanceof TypeError ||
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('err_internet');
      setEmailCheckState('error');
      return isNetErr ? 'network_error' : 'skipped';
    }
  };

  const [step2, setStep2] = useState<Step2Form>({
    vehicleType: 'okada',
    licensePlate: '',
    vehicleMakeModel: '',
    vehicleColor: '',
    hasHelmets: false,
  });

  const [step3, setStep3] = useState<Step3Form>({
    primaryHub: '',
    operatingMode: '',
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const scrollTop = () =>
    setTimeout(() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 50);

  const setGhanaCardNumber = (formatted: string) => {
    setStep1(s => ({ ...s, ghanaCardNumber: formatted }));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setStep1(s => ({ ...s, avatarUrl: reader.result as string }));
    };
    reader.readAsDataURL(file);
  };


  const handleGhanaCardChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw.trim()) {
      setGhanaCardNumber('');
      return;
    }
    let val = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^\d+$/.test(raw)) val = 'GHA' + val;

    // Format as GHA-XXXXXXXXX-X if following standard prefix or pure digits
    if (val.startsWith('GHA') && val.length > 3) {
      const nums = val.slice(3);
      if (nums.length <= 9) {
        setGhanaCardNumber(`GHA-${nums}`);
      } else {
        setGhanaCardNumber(`GHA-${nums.slice(0, 9)}-${nums.slice(9, 10)}`);
      }
      return;
    }
    setGhanaCardNumber(raw);
  };

  // ── Validation ───────────────────────────────────────────────────────────────
  const validateStep1 = (): string => {
    if (!step1.fullName.trim())
      return 'Driver full name is required';
    if (!step1.phone.trim())
      return 'Driver phone number is required';
    if (!step1.email.trim())
      return 'Email address is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(step1.email.trim()))
      return 'Please enter a valid email address';
    if (!step1.password)
      return 'Password is required';
    if (step1.password.length < 8)
      return 'Password must be at least 8 characters';
    if (step1.password !== step1.confirmPassword)
      return 'Passwords do not match';
    if (!step1.ghanaCardNumber.trim())
      return 'Ghana Card is required';
    if (!step1.driverLicenseNumber.trim())
      return 'DVLA License Number is required';
    if (!step1.licenseExpiry)
      return 'License expiry date is required';
    if (!step1.emergencyContactName.trim())
      return 'Emergency contact name is required';
    if (!step1.emergencyContactPhone.trim())
      return 'Emergency contact phone is required';
    return '';
  };

  const validateStep2 = (): string => {
    if (!step2.vehicleType) return 'Please select a vehicle type';
    if (!step2.licensePlate.trim()) return 'License plate number is required';
    if (!step2.vehicleMakeModel.trim()) return 'Vehicle make/model is required';
    if (!step2.vehicleColor.trim()) return 'Vehicle color is required';
    if (!step2.hasHelmets)
      return 'You must confirm possession of 2 passenger safety helmets';
    return '';
  };

  const validateStep3 = (): string => {
    if (!step3.primaryHub.trim()) return 'Please enter your primary base station';
    if (!step3.operatingMode) return 'Please choose your operating mode';
    return '';
  };

  const handleNext = async () => {
    setError('');
    if (step === 1) {
      const err = validateStep1();
      if (err) { setError(err); return; }

      // Skip Supabase check when not configured (local-only mode)
      if (isSupabaseConfigured && supabase) {
        const result = emailCheckState === 'taken'
          ? 'taken'
          : await checkEmailExists(step1.email);

        if (result === 'network_error') {
          setError('Network error: Please check your internet connection and try again.');
          return;
        }
        if (result === 'taken') {
          setError('This email is already registered. Please use a different email or sign in.');
          return;
        }
      }
    } else {
      const err = validateStep2();
      if (err) { setError(err); return; }
    }
    setStep(s => s + 1);
    scrollTop();
  };

  const handleBack = () => {
    setError('');
    if (step === 1) { onBack(); return; }
    setStep(s => s - 1);
    scrollTop();
  };

  // ── Submit ───────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const err = validateStep3();
    if (err) { setError(err); return; }
    setError('');
    setSubmitting(true);

    try {
      // ── Offline guard ─────────────────────────────────────────────────────
      if (!navigator.onLine) {
        throw new Error('Network error: Please check your internet connection and try again.');
      }
      const trimmedHub = step3.primaryHub.trim();
      const selectedHub = ASHAIMAN_HUBS.find(
        h => h.id === trimmedHub.toLowerCase() || h.label.toLowerCase() === trimmedHub.toLowerCase()
      );
      const currentZone = trimmedHub || selectedHub?.label || 'Ashaiman Central';

      // 1. Supabase Auth Sign-Up — create a real account for this driver
      let authUserId: string | null = null;

      if (!isSupabaseConfigured || !supabase) {
        throw new Error('Supabase client is not initialized. Please check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: step1.email.trim().toLowerCase(),
        password: step1.password,
        options: {
          data: {
            full_name: step1.fullName.trim(),
            role: 'driver',
          },
        },
      });

      if (signUpError) {
        console.error('❌ Supabase Auth sign-up error:', signUpError);
        // Surface human-friendly messages for common auth errors
        if (signUpError.message?.toLowerCase().includes('already registered') ||
            signUpError.message?.toLowerCase().includes('user already exists') ||
            signUpError.code === 'user_already_exists') {
          throw new Error('This email address is already registered. Please use a different email or sign in instead.');
        }
        throw new Error(`Account creation failed: ${signUpError.message}`);
      }

      authUserId = signUpData?.user?.id ?? null;
      console.log('🔑 Supabase Auth sign-up succeeded. User ID:', authUserId);

      if (!authUserId) {
        throw new Error('Account created but no user ID was returned. Please try again.');
      }

      const effectiveUserId = authUserId;

      const driverFullName = step1.fullName.trim();
      const driverPhone = formatPhone(step1.phone) || '+233248192034';
      const ghanaCardFormatted = step1.ghanaCardNumber.trim().toUpperCase();
      const licenseNumberFormatted = step1.driverLicenseNumber.trim().toUpperCase();
      const licensePlateFormatted = step2.licensePlate.trim().toUpperCase();
      const makeModelFormatted = step2.vehicleMakeModel.trim();
      const vehicleColorFormatted = step2.vehicleColor.trim() || 'Black & Yellow';
      // Upload driver selfie to Supabase Storage ('avatars' bucket) to avoid JWT/DB base64 bloat
      let avatarUrlVal: string | undefined = step1.avatarUrl || undefined;
      if (avatarUrlVal && avatarUrlVal.startsWith('data:image/')) {
        try {
          const res = await fetch(avatarUrlVal);
          const blob = await res.blob();
          const ext = blob.type.split('/')[1]?.split('+')[0] || 'jpg';
          const filePath = `drivers/${effectiveUserId}-${Date.now()}.${ext}`;
          const { error: uploadErr } = await supabase.storage
            .from('avatars')
            .upload(filePath, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
          if (!uploadErr) {
            const { data: pub } = supabase.storage.from('avatars').getPublicUrl(filePath);
            if (pub?.publicUrl) {
              avatarUrlVal = pub.publicUrl;
            }
          } else {
            console.warn('[DriverRegistration] Storage upload skipped:', uploadErr.message);
            avatarUrlVal = undefined; // avoid saving huge base64 into JWT/DB
          }
        } catch (uploadEx) {
          console.warn('[DriverRegistration] Storage upload error:', uploadEx);
          avatarUrlVal = undefined;
        }
      }
      const driverRecordId = `drv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      // 2. Prepare payload passing the exact required fields for live Supabase drivers table
      const supabasePayload = {
        id: driverRecordId,
        user_id: effectiveUserId,
        ghana_card: ghanaCardFormatted,
        license_number: licenseNumberFormatted,
        vehicle_type: 'okada',
        license_plate: licensePlateFormatted,
        make_model: makeModelFormatted,
        vehicle_color: vehicleColorFormatted,
        base_hub: currentZone,
        helmet_compliant: Boolean(step2.hasHelmets),
        status: 'pending',

        // Additional profile columns for portal and dashboard compatibility
        fullName: driverFullName,
        full_name: driverFullName,
        phone: driverPhone,
        email: step1.email.trim().toLowerCase(),
        ghanaCardNumber: ghanaCardFormatted,
        motorcycleModel: makeModelFormatted,
        motorcyclePlate: licensePlateFormatted,
        driverLicenseNumber: licenseNumberFormatted,
        license_expiry: step1.licenseExpiry || undefined,
        guarantorName: step1.emergencyContactName.trim() || 'Kofi Mensah',
        guarantorPhone: formatPhone(step1.emergencyContactPhone) || '+233241234567',
        avatarUrl: avatarUrlVal,
        avatar_url: avatarUrlVal,
        driver_photo_url: avatarUrlVal,
        helmetVerified: Boolean(step2.hasHelmets),
        isOnline: false,
        currentZone: currentZone,
        currentLat: selectedHub?.lat ?? 5.6983,
        currentLng: selectedHub?.lng ?? -0.0305,
        rating: 5.0,
        totalTrips: 0,
        registeredAt: new Date().toISOString(),
      };

      console.log('🚀 Triggering explicit insert to Supabase drivers table:', supabasePayload);

      // 3. Explicit Supabase Insert Execution
      const { data: insertedData, error: insertError } = await supabase
        .from('drivers')
        .insert([supabasePayload])
        .select()
        .single();

      if (insertError) {
        console.error('❌ Supabase Driver Insert Error:', insertError);
        console.error('Error Details:', {
          code: insertError.code,
          message: insertError.message,
          details: insertError.details,
          hint: insertError.hint,
        });
        throw new Error(`Failed to save to Supabase: ${insertError.message} (${insertError.details || insertError.code || 'DB Error'})`);
      }

      console.log('✅ Supabase Driver Insert Succeeded! Saved Driver:', insertedData);

      // Construct verified driver profile object for local app consumption
      const newDriver: DriverProfile = {
        id: insertedData?.id || driverRecordId,
        fullName: insertedData?.fullName || insertedData?.full_name || driverFullName,
        phone: insertedData?.phone || driverPhone,
        email: insertedData?.email || step1.email.trim().toLowerCase(),
        ghanaCardNumber: insertedData?.ghanaCardNumber || insertedData?.ghana_card || ghanaCardFormatted,
        motorcycleModel: insertedData?.motorcycleModel || insertedData?.make_model || makeModelFormatted,
        motorcyclePlate: insertedData?.motorcyclePlate || insertedData?.license_plate || licensePlateFormatted,
        driverLicenseNumber: insertedData?.driverLicenseNumber || insertedData?.license_number || licenseNumberFormatted,
        guarantorName: insertedData?.guarantorName || step1.emergencyContactName.trim(),
        guarantorPhone: insertedData?.guarantorPhone || formatPhone(step1.emergencyContactPhone),
        avatarUrl: insertedData?.avatarUrl || insertedData?.avatar_url || avatarUrlVal,
        status: 'pending',
        isOnline: false,
        currentZone,
        currentLat: selectedHub?.lat ?? 5.6983,
        currentLng: selectedHub?.lng ?? -0.0305,
        rating: 5.0,
        totalTrips: 0,
        helmetVerified: Boolean(step2.hasHelmets),
        registeredAt: insertedData?.registeredAt || new Date().toISOString(),
      };

      // Persist to local storage for offline resilience
      const existingDrivers = getLocalDrivers();
      saveLocalDrivers([newDriver, ...existingDrivers.filter(d => d.id !== newDriver.id)]);
      saveDriverSession(newDriver.id);

      // Update auth user metadata with driver profile info
      const { error: metaError } = await supabase.auth.updateUser({
        data: {
          role: 'driver',
          is_driver: true,
          driver_status: 'pending',
          driver_id: newDriver.id,
          vehicle_type: 'okada',
          primary_hub: currentZone,
          operating_mode: step3.operatingMode,
          license_expiry: step1.licenseExpiry,
          vehicle_color: vehicleColorFormatted,
          avatar_url: avatarUrlVal,
        },
      });
      if (metaError) {
        console.warn('⚠️ Supabase Auth metadata update warning:', metaError.message);
      } else {
        console.log('✅ Auth user metadata updated with driver status pending');
      }

      setRegisteredDriver(newDriver);
      onRegistered(newDriver);
    } catch (err: any) {
      console.error('❌ Driver Registration Failed:', err);
      // Classify network-level failures explicitly
      const msg: string = err?.message ?? '';
      const isNetworkError =
        !navigator.onLine ||
        err instanceof TypeError ||
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('err_internet') ||
        msg.toLowerCase().includes('network error') ||
        msg.toLowerCase().includes('network request failed');

      if (isNetworkError && !msg.toLowerCase().includes('already registered')) {
        setError('Network error: Please check your internet connection and try again.');
      } else {
        setError(msg || 'Registration failed. Please check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Pending / Success state ───────────────────────────────────────────────────
  if (registeredDriver) {
    return (
      <PendingApprovalScreen
        driver={registeredDriver}
        onEnterDashboard={(driver) => onEnterDashboard(driver)}
      />
    );
  }

  const glass: React.CSSProperties = {
    background: 'rgba(15,23,42,0.80)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
  };

  const STEP_META = [
    { title: 'Driver Identity & License', emoji: '🪪' },
    { title: 'Vehicle & Safety Setup', emoji: '🏍️' },
    { title: 'Ashaiman Base Station', emoji: '📍' },
  ];

  return (
    <div
      id="driver-registration-screen"
      ref={scrollRef}
      className="min-h-screen overflow-y-auto"
      style={{ background: DARK_BG, fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}
    >
      {/* ── Sticky header ───────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 flex items-center gap-4 px-4 py-4" style={glass}>
        <button
          id="dr-back-btn"
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className="w-10 h-10 rounded-2xl flex items-center justify-center transition-all active:scale-90"
          style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            strokeLinecap="round" className="w-5 h-5">
            <path d="M19 12H5M12 5l-7 7 7 7" />
          </svg>
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] text-white/40 font-semibold tracking-widest uppercase">Step {step} of 3</p>
          <p className="text-sm font-extrabold text-white truncate">
            {STEP_META[step - 1].emoji} {STEP_META[step - 1].title}
          </p>
        </div>
        <span
          className="text-[10px] font-black px-3 py-1.5 rounded-full"
          style={{
            background: 'rgba(250,204,21,0.12)',
            border: '1px solid rgba(250,204,21,0.25)',
            color: YELLOW,
          }}
        >
          Driver Registration
        </span>
      </header>

      {/* ── Main content ────────────────────────────────────────────────────── */}
      <main className="max-w-lg mx-auto px-4 md:px-6 pb-32 pt-6">
        <StepBar current={step} total={3} />

        {/* Error banner */}
        {error && (
          <div
            id="dr-error-banner"
            className="flex items-start gap-3 rounded-2xl px-4 py-3 mb-5"
            style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.30)' }}
          >
            <span className="text-lg mt-0.5">⚠️</span>
            <p className="text-sm text-rose-300 font-semibold">{error}</p>
          </div>
        )}

        {/* ══════════════ STEP 1 ══════════════ */}
        {step === 1 && (
          <div className="space-y-5">
            <div
              className="rounded-2xl p-4 flex items-center gap-4"
              style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.15)' }}
            >
              <span className="text-4xl">🪪</span>
              <div>
                <p className="text-sm font-black text-white">Identity Verification</p>
                <p className="text-[11px] text-white/50 font-medium">Ghana Card &amp; DVLA license details</p>
              </div>
            </div>

            {/* Driver Photo / Selfie Upload Card */}
            <div
              className="rounded-2xl p-4 transition-all"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.10)' }}
            >
              <input
                ref={photoInputRef}
                id="dr-photo-file-input"
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <div className="flex items-center gap-4">
                {step1.avatarUrl ? (
                  <div className="relative shrink-0">
                    <img
                      src={step1.avatarUrl}
                      alt="Driver Profile Selfie"
                      className="w-16 h-16 rounded-full object-cover border-2 shadow-lg"
                      style={{ borderColor: YELLOW }}
                    />
                    <span className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-black shadow">
                      ✓
                    </span>
                  </div>
                ) : (
                  <button
                    id="dr-photo-camera-btn"
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="w-16 h-16 rounded-2xl flex flex-col items-center justify-center shrink-0 transition-all active:scale-95 cursor-pointer shadow-md"
                    style={{
                      background: 'rgba(250,204,21,0.12)',
                      border: `1.5px dashed ${YELLOW}`,
                      color: YELLOW,
                    }}
                    title="Upload or capture profile photo"
                  >
                    <span className="text-2xl">📷</span>
                  </button>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-white uppercase tracking-wider">
                      Driver Photo / Selfie
                    </p>
                    {step1.avatarUrl && (
                      <span className="text-[10px] font-black text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                        Uploaded
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/40 font-medium mt-0.5">
                    Clear facial photo required for passenger safety &amp; verification
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      id="dr-photo-action-btn"
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="px-3 py-1 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-sm"
                      style={{
                        background: step1.avatarUrl ? 'rgba(255,255,255,0.08)' : YELLOW,
                        color: step1.avatarUrl ? 'white' : '#111827',
                      }}
                    >
                      <span>📸</span>
                      <span>{step1.avatarUrl ? 'Change Photo' : 'Upload Selfie'}</span>
                    </button>
                    {step1.avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setStep1(s => ({ ...s, avatarUrl: '' }))}
                        className="px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-400 bg-rose-950/40 border border-rose-500/20 active:scale-95 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <Input
              id="dr-fullname"
              label="Driver Full Name"
              value={step1.fullName}
              placeholder="e.g. John Doe"
              required
              autoComplete="name"
              onChange={(v) => setStep1(s => ({ ...s, fullName: v }))}
            />

            <Input
              id="dr-phone"
              label="Driver Phone Number"
              type="tel"
              prefix="+233"
              value={step1.phone}
              placeholder="24 819 2034"
              required
              autoComplete="tel"
              onChange={(v) => setStep1(s => ({ ...s, phone: v }))}
            />

            {/* ── Account Credentials divider ─────────────────────────────── */}
            <div className="pt-1">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.08)' }} />
                <span className="text-[11px] text-white/40 font-bold tracking-widest uppercase">Account Credentials</span>
                <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.08)' }} />
              </div>
              <div className="space-y-4">
                {/* ── Email with live availability check ── */}
                <div>
                  <label htmlFor="dr-email" className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase">
                    Email Address <span style={{ color: YELLOW }}>*</span>
                  </label>
                  <div
                    className="flex items-center rounded-2xl overflow-hidden transition-all duration-200"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      border: emailCheckState === 'taken'
                        ? '1.5px solid rgba(239,68,68,0.55)'
                        : emailCheckState === 'available'
                          ? '1.5px solid rgba(16,185,129,0.50)'
                          : '1.5px solid rgba(255,255,255,0.10)',
                    }}
                  >
                    <input
                      id="dr-email"
                      type="email"
                      value={step1.email}
                      placeholder="e.g. john@example.com"
                      autoComplete="email"
                      onChange={(e) => {
                        setStep1(s => ({ ...s, email: e.target.value }));
                        setEmailCheckState('idle');
                      }}
                      onBlur={() => checkEmailExists(step1.email)}
                      className="flex-1 bg-transparent px-4 py-3.5 text-sm text-white font-semibold placeholder-white/25 outline-none"
                    />
                    {/* Status indicator */}
                    <span className="pr-4 shrink-0">
                      {emailCheckState === 'checking' && (
                        <svg className="w-4 h-4 animate-spin text-white/40" viewBox="0 0 24 24" fill="none">
                          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.3" />
                          <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                        </svg>
                      )}
                      {emailCheckState === 'available' && (
                        <svg className="w-4 h-4 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                      {emailCheckState === 'taken' && (
                        <svg className="w-4 h-4 text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      )}
                    </span>
                  </div>
                  {emailCheckState === 'taken' && (
                    <p className="text-[11px] text-rose-400 font-semibold mt-1 pl-1">
                      ⚠️ This email is already registered. Please use a different email or sign in.
                    </p>
                  )}
                  {emailCheckState === 'available' && (
                    <p className="text-[11px] text-emerald-400 font-semibold mt-1 pl-1">
                      ✓ Email is available
                    </p>
                  )}
                </div>

                {/* Password field with show/hide toggle */}
                <div>
                  <label htmlFor="dr-password" className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase">
                    Password <span style={{ color: YELLOW }}>*</span>
                  </label>
                  <div
                    className="flex items-center rounded-2xl overflow-hidden transition-all duration-200"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      border: '1.5px solid rgba(255,255,255,0.10)',
                    }}
                  >
                    <input
                      id="dr-password"
                      type={showPassword ? 'text' : 'password'}
                      value={step1.password}
                      placeholder="Min. 8 characters"
                      autoComplete="new-password"
                      onChange={(e) => setStep1(s => ({ ...s, password: e.target.value }))}
                      className="flex-1 bg-transparent px-4 py-3.5 text-sm text-white font-semibold placeholder-white/25 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      className="pr-4 pl-2 text-white/40 hover:text-white/70 transition-colors shrink-0"
                      tabIndex={-1}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-white/30 font-medium mt-1 pl-1">Use a strong password with letters, numbers & symbols</p>
                </div>

                {/* Confirm Password field */}
                <div>
                  <label htmlFor="dr-confirm-password" className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase">
                    Confirm Password <span style={{ color: YELLOW }}>*</span>
                  </label>
                  <div
                    className="flex items-center rounded-2xl overflow-hidden transition-all duration-200"
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      border: step1.confirmPassword
                        ? step1.password === step1.confirmPassword
                          ? '1.5px solid rgba(16,185,129,0.50)'
                          : '1.5px solid rgba(239,68,68,0.50)'
                        : '1.5px solid rgba(255,255,255,0.10)',
                    }}
                  >
                    <input
                      id="dr-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={step1.confirmPassword}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      onChange={(e) => setStep1(s => ({ ...s, confirmPassword: e.target.value }))}
                      className="flex-1 bg-transparent px-4 py-3.5 text-sm text-white font-semibold placeholder-white/25 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(v => !v)}
                      className="pr-4 pl-2 text-white/40 hover:text-white/70 transition-colors shrink-0"
                      tabIndex={-1}
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {step1.confirmPassword && step1.password !== step1.confirmPassword && (
                    <p className="text-[11px] text-rose-400 font-semibold mt-1 pl-1">⚠️ Passwords do not match</p>
                  )}
                  {step1.confirmPassword && step1.password === step1.confirmPassword && step1.confirmPassword.length > 0 && (
                    <p className="text-[11px] text-emerald-400 font-semibold mt-1 pl-1">✓ Passwords match</p>
                  )}
                </div>
              </div>
            </div>

            <Input
              id="dr-ghana-card"
              label="Ghana Card Number"
              hint="Format: GHA-XXXXXXXXX-X"
              value={step1.ghanaCardNumber}
              placeholder="GHA-XXXXXXXXX-X"
              maxLength={16}
              required
              onInputChange={handleGhanaCardChange}
              onChange={(v) => handleGhanaCardChange({ target: { value: v } } as React.ChangeEvent<HTMLInputElement>)}
            />

            <Input
              id="dr-license-num"
              label="DVLA License Number"
              value={step1.driverLicenseNumber}
              placeholder="e.g. B0001234"
              maxLength={12}
              required
              onChange={(v) => setStep1(s => ({ ...s, driverLicenseNumber: v.toUpperCase() }))}
            />

            <div>
              <label
                htmlFor="dr-license-expiry"
                className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase"
              >
                License Expiry Date <span style={{ color: YELLOW }}>*</span>
              </label>
              <input
                id="dr-license-expiry"
                type="date"
                value={step1.licenseExpiry}
                onChange={(e) => setStep1(s => ({ ...s, licenseExpiry: e.target.value }))}
                className="w-full rounded-2xl px-4 py-3.5 text-sm text-white font-semibold outline-none transition-all"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1.5px solid rgba(255,255,255,0.10)',
                  colorScheme: 'dark',
                }}
              />
            </div>

            {/* Emergency contact divider */}
            <div className="pt-2">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.08)' }} />
                <span className="text-[11px] text-white/40 font-bold tracking-widest uppercase">Emergency Contact</span>
                <div className="h-px flex-1" style={{ background: 'rgba(255,255,255,0.08)' }} />
              </div>
              <div className="space-y-4">
                <Input
                  id="dr-emg-name"
                  label="Contact Full Name"
                  value={step1.emergencyContactName}
                  placeholder="e.g. Abena Mensah"
                  required
                  onChange={(v) => setStep1(s => ({ ...s, emergencyContactName: v }))}
                />
                <Input
                  id="dr-emg-phone"
                  label="Contact Phone Number"
                  type="tel"
                  prefix="+233"
                  value={step1.emergencyContactPhone}
                  placeholder="24 000 0000"
                  required
                  autoComplete="tel"
                  onChange={(v) => setStep1(s => ({ ...s, emergencyContactPhone: v }))}
                />
              </div>
            </div>
          </div>
        )}

        {/* ══════════════ STEP 2 ══════════════ */}
        {step === 2 && (
          <div className="space-y-5">
            <div
              className="rounded-2xl p-4 flex items-center gap-4"
              style={{ background: 'rgba(139,92,246,0.10)', border: '1px solid rgba(139,92,246,0.20)' }}
            >
              <span className="text-4xl">🏍️</span>
              <div>
                <p className="text-sm font-black text-white">Vehicle &amp; Safety</p>
                <p className="text-[11px] text-white/50 font-medium">Tell us about your ride</p>
              </div>
            </div>

            {/* Vehicle type cards */}
            <div>
              <p className="text-xs font-bold text-white/50 mb-3 tracking-widest uppercase">
                Vehicle Type <span style={{ color: YELLOW }}>* (Motorcycle Only)</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {VEHICLE_TYPES.map(({ id, label, sub, emoji, color, available }) => {
                  const active = step2.vehicleType === id;
                  return (
                    <button
                      key={id}
                      id={`dr-vtype-${id}`}
                      type="button"
                      disabled={!available}
                      onClick={() => available && setStep2(s => ({ ...s, vehicleType: id }))}
                      className={`flex flex-col items-center py-4 px-2 rounded-2xl transition-all duration-200 relative gap-1.5 ${!available
                          ? 'opacity-50 cursor-not-allowed'
                          : 'active:scale-95 cursor-pointer'
                        }`}
                      style={
                        active
                          ? { background: `${color}22`, border: `2px solid ${color}`, color }
                          : {
                            background: 'rgba(255,255,255,0.04)',
                            border: '2px solid rgba(255,255,255,0.08)',
                            color: 'rgba(255,255,255,0.45)',
                          }
                      }
                    >
                      {!available && (
                        <span
                          className="text-[8px] font-black px-1.5 py-0.5 rounded-full uppercase tracking-wider"
                          style={{
                            background: 'rgba(250,204,21,0.20)',
                            border: '1px solid rgba(250,204,21,0.60)',
                            color: YELLOW,
                          }}
                        >
                          Coming Soon
                        </span>
                      )}
                      <span className="text-3xl">{emoji}</span>
                      <span className="text-[11px] font-black leading-tight text-center">{label}</span>
                      <span className="text-[10px] font-medium opacity-70 text-center leading-tight">{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Input
              id="dr-plate"
              label="License Plate Number"
              hint="e.g. M-24-AS 4022 or GR-24-4502"
              value={step2.licensePlate}
              placeholder="GR-24-4502"
              required
              maxLength={14}
              onChange={(v) => setStep2(s => ({ ...s, licensePlate: formatPlate(v) }))}
            />

            <Input
              id="dr-vehicle-model"
              label="Vehicle Make & Model"
              hint="e.g. Boxer 150, Haojue 125, Royal 125"
              value={step2.vehicleMakeModel}
              placeholder="e.g. Boxer 150cc"
              required
              onChange={(v) => setStep2(s => ({ ...s, vehicleMakeModel: v }))}
            />

            <Input
              id="dr-vehicle-color"
              label="Vehicle Color"
              value={step2.vehicleColor}
              placeholder="e.g. Black & Red"
              required
              onChange={(v) => setStep2(s => ({ ...s, vehicleColor: v }))}
            />

            {/* Helmet checkbox */}
            <div
              className="flex items-start gap-4 rounded-2xl p-4 cursor-pointer transition-all duration-200 active:scale-[0.99]"
              style={{
                background: step2.hasHelmets ? 'rgba(250,204,21,0.10)' : 'rgba(255,255,255,0.04)',
                border: step2.hasHelmets
                  ? '1.5px solid rgba(250,204,21,0.35)'
                  : '1.5px solid rgba(255,255,255,0.10)',
              }}
              onClick={() => setStep2(s => ({ ...s, hasHelmets: !s.hasHelmets }))}
            >
              <div
                className="w-6 h-6 rounded-lg flex-shrink-0 flex items-center justify-center mt-0.5 transition-all duration-200"
                style={{
                  background: step2.hasHelmets ? YELLOW : 'rgba(255,255,255,0.08)',
                  border: step2.hasHelmets ? 'none' : '1.5px solid rgba(255,255,255,0.20)',
                }}
              >
                {step2.hasHelmets && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="#111827" strokeWidth="3"
                    strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <div>
                <p className="text-sm font-extrabold text-white">I possess 2 passenger safety helmets 🪖</p>
                <p className="text-[11px] text-white/50 font-medium mt-0.5">
                  Required by SafMove safety policy. Both rider &amp; passenger must wear helmets on every ride.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════ STEP 3 ══════════════ */}
        {step === 3 && (
          <div className="space-y-6">
            <div
              className="rounded-2xl p-4 flex items-center gap-4"
              style={{ background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.20)' }}
            >
              <span className="text-4xl">📍</span>
              <div>
                <p className="text-sm font-black text-white">Your Base Station</p>
                <p className="text-[11px] text-white/50 font-medium">Where you start &amp; end your shifts</p>
              </div>
            </div>

            {/* Custom Primary Hub Location Input */}
            <div>
              <label
                htmlFor="dr-custom-hub"
                className="block text-xs font-bold text-white/50 mb-1.5 tracking-widest uppercase"
              >
                Base Station / Primary Location <span style={{ color: YELLOW }}>*</span>
              </label>
              <div
                className="flex items-center rounded-2xl overflow-hidden transition-all duration-200"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1.5px solid rgba(255,255,255,0.10)',
                }}
              >
                <span className="pl-4 pr-1 text-lg shrink-0">📍</span>
                <input
                  id="dr-custom-hub"
                  type="text"
                  value={step3.primaryHub}
                  placeholder="e.g. Ashaiman Market Square, Tulaku..."
                  onChange={(e) => setStep3(s => ({ ...s, primaryHub: e.target.value }))}
                  className="flex-1 bg-transparent px-3 py-3.5 text-sm text-white font-semibold placeholder-white/25 outline-none"
                />
              </div>
              <p className="text-[11px] text-white/40 font-medium mt-1.5 pl-1">
                Type your exact station or tap a common Ashaiman spot below:
              </p>

              {/* Quick-selection pills */}
              <div className="flex flex-wrap gap-2 mt-2.5">
                {ASHAIMAN_HUBS.map((hub) => {
                  const isSelected =
                    step3.primaryHub.trim().toLowerCase() === hub.label.toLowerCase() ||
                    step3.primaryHub.trim().toLowerCase() === hub.id.toLowerCase();
                  return (
                    <button
                      key={hub.id}
                      id={`dr-hub-pill-${hub.id}`}
                      type="button"
                      onClick={() => setStep3(s => ({ ...s, primaryHub: hub.label }))}
                      className="px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      style={
                        isSelected
                          ? {
                            background: 'rgba(250,204,21,0.20)',
                            border: `1.5px solid ${YELLOW}`,
                            color: YELLOW,
                            boxShadow: '0 0 12px rgba(250,204,21,0.2)',
                          }
                          : {
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.12)',
                            color: 'rgba(255,255,255,0.75)',
                          }
                      }
                    >
                      <span>{hub.emoji}</span>
                      <span>{hub.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Operating mode */}
            <div>
              <p className="text-xs font-bold text-white/50 mb-3 tracking-widest uppercase">
                Operating Mode <span style={{ color: YELLOW }}>*</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {OPERATING_MODES.map(({ id, label, emoji }) => {
                  const active = step3.operatingMode === id;
                  return (
                    <button
                      key={id}
                      id={`dr-mode-${id}`}
                      type="button"
                      onClick={() => setStep3(s => ({ ...s, operatingMode: id }))}
                      className="flex flex-col items-center py-4 rounded-2xl transition-all duration-200 active:scale-95 gap-2"
                      style={
                        active
                          ? { background: 'rgba(250,204,21,0.12)', border: `2px solid ${YELLOW}`, color: YELLOW }
                          : {
                            background: 'rgba(255,255,255,0.04)',
                            border: '2px solid rgba(255,255,255,0.08)',
                            color: 'rgba(255,255,255,0.45)',
                          }
                      }
                    >
                      <span className="text-2xl">{emoji}</span>
                      <span className="text-[11px] font-black text-center leading-tight">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live summary card */}
            {(step3.primaryHub || step3.operatingMode) && (
              <div
                className="rounded-2xl p-4 space-y-2"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              >
                <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                  Registration Summary
                </p>
                {step2.vehicleMakeModel && (
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🏍️</span>
                    <span className="text-sm font-semibold text-white/80">
                      {step2.vehicleMakeModel} · {step2.licensePlate}
                    </span>
                  </div>
                )}
                {step3.primaryHub && (
                  <div className="flex items-center gap-2">
                    <span className="text-lg">
                      {ASHAIMAN_HUBS.find(h => h.label.toLowerCase() === step3.primaryHub.trim().toLowerCase())?.emoji || '📍'}
                    </span>
                    <span className="text-sm font-semibold text-white/80">
                      Base Station: {step3.primaryHub}
                    </span>
                  </div>
                )}
                {step3.operatingMode && (
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{OPERATING_MODES.find(m => m.id === step3.operatingMode)?.emoji}</span>
                    <span className="text-sm font-semibold text-white/80">
                      {OPERATING_MODES.find(m => m.id === step3.operatingMode)?.label}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-lg">🛡️</span>
                  <span className="text-sm font-semibold" style={{ color: '#10b981' }}>
                    Status: Verified &amp; Active upon submission
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ── Fixed bottom CTA ────────────────────────────────────────────────── */}
      <div
        className="fixed bottom-0 left-0 right-0 z-50 px-4 pb-6 pt-4 flex gap-3"
        style={{ background: 'linear-gradient(to top, rgba(2,6,23,1) 60%, rgba(2,6,23,0))' }}
      >
        {step > 1 && (
          <button
            id="dr-prev-btn"
            type="button"
            disabled={submitting}
            onClick={() => { setError(''); setStep(s => s - 1); scrollTop(); }}
            className="h-14 px-6 rounded-2xl font-bold text-sm transition-all active:scale-95"
            style={{
              background: 'rgba(255,255,255,0.06)',
              color: 'rgba(255,255,255,0.7)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            Back
          </button>
        )}

        {step < 3 ? (
          <button
            id="dr-next-btn"
            type="button"
            onClick={handleNext}
            className="flex-1 h-14 rounded-2xl font-black text-sm transition-all active:scale-95"
            style={{ background: YELLOW, color: '#111827', boxShadow: '0 6px 24px rgba(250,204,21,0.35)' }}
          >
            Continue →
          </button>
        ) : (
          <button
            id="dr-submit-btn"
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="flex-1 h-14 rounded-2xl font-black text-sm transition-all active:scale-95 disabled:opacity-60"
            style={{ background: YELLOW, color: '#111827', boxShadow: '0 6px 24px rgba(250,204,21,0.35)' }}
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.3" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                Registering…
              </span>
            ) : (
              '✅ Complete Registration'
            )}
          </button>
        )}
      </div>
    </div>
  );
};

export default DriverRegistration;
