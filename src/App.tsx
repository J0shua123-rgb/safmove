import React, { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { ToastProvider, useToast } from './components/common/ToastNotification';
import { RoleSelection } from './components/landing/RoleSelection';
import { PassengerMapScreen } from './pages/PassengerMapScreen';
import { DriverProfile, TripOrder, UserProfile } from './types';
import {
  SafMoveAPI,
  getLocalDrivers,
  getLocalTrips,
  supabase,
  clearLocalPassengerProfile,
  clearDriverSession,
} from './lib/supabase';

// Lazy-load secondary & admin screens so guests get an instant initial bundle
const AdminPortal = React.lazy(() => import('./pages/admin/AdminPortal'));
const UserPortal = React.lazy(() =>
  import('./components/user/UserPortal').then((m) => ({ default: m.UserPortal }))
);
const WelcomeScreen = React.lazy(() => import('./pages/WelcomeScreen'));
const UserDashboard = React.lazy(() =>
  import('./pages/UserDashboard').then((m) => ({ default: m.UserDashboard }))
);
const MapTripView = React.lazy(() =>
  import('./pages/MapTripView').then((m) => ({ default: m.MapTripView }))
);
const PassengerRegister = React.lazy(() =>
  import('./pages/PassengerRegister').then((m) => ({ default: m.PassengerRegister }))
);
const DriverRegistration = React.lazy(() =>
  import('./pages/DriverRegistration').then((m) => ({ default: m.DriverRegistration }))
);
const DriverDashboard = React.lazy(() => import('./pages/DriverDashboard'));
const DriverPendingScreen = React.lazy(() =>
  import('./pages/DriverPendingScreen').then((m) => ({ default: m.DriverPendingScreen }))
);

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B0F1A] text-slate-200">
      <div className="flex items-center gap-3 text-sm font-semibold">
        <div className="w-5 h-5 border-2 border-yellow-400 border-t-transparent rounded-full animate-spin" />
        <span>Loading SafMove…</span>
      </div>
    </div>
  );
}

function getInitialRouteFromHash(): AppRoute {
  if (typeof window === 'undefined') return 'passengerMap';
  const hash = window.location.hash.toLowerCase();
  if (hash.includes('driver-register')) return 'driverRegister';
  if (hash.includes('passenger-register') || hash.includes('register-passenger')) return 'passengerRegister';
  if (hash.includes('driver-pending')) return 'driverPending';
  if (hash.includes('driver-rejected')) return 'driverRejected';
  if (hash.includes('role-select')) return 'roleSelect';
  if (hash.includes('welcome') || hash.includes('splash')) return 'splash';
  if (hash.includes('admin') || hash.includes('secret-admin-portal')) return 'admin';
  if (hash.includes('dashboard')) return 'dashboard';
  if (hash.includes('map-trip')) return 'mapTrip';
  if (hash.includes('user')) return 'user';
  if (hash.includes('driver')) return 'driver';
  return 'passengerMap';
}

export type AppRoute =
  | 'user'
  | 'driver'
  | 'admin'
  | 'splash'
  | 'dashboard'
  | 'mapTrip'
  | 'roleSelect'
  | 'passengerRegister'
  | 'passengerMap'
  | 'driverRegister'
  | 'driverPending'
  | 'driverRejected';

function AppContent() {
  const { showToast } = useToast();
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() => getInitialRouteFromHash());
  const [isInitialized, setIsInitialized] = useState(true); // Non-blocking boot: render dark shell immediately
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);
  const [authReconnecting, setAuthReconnecting] = useState(false);
  const inFlightAuthResolveRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  const navigateTo = useCallback((route: AppRoute) => {
    setCurrentRoute(route);
    switch (route) {
      case 'splash': window.location.hash = '#/'; break;
      case 'roleSelect': window.location.hash = '#/role-select'; break;
      case 'passengerRegister': window.location.hash = '#/passenger-register'; break;
      case 'passengerMap': window.location.hash = '#/passenger-map'; break;
      case 'driverRegister': window.location.hash = '#/driver-register'; break;
      case 'driverPending': window.location.hash = '#/driver-pending'; break;
      case 'driverRejected': window.location.hash = '#/driver-rejected'; break;
      case 'dashboard': window.location.hash = '#/dashboard'; break;
      case 'mapTrip': window.location.hash = '#/map-trip'; break;
      case 'admin': window.location.hash = '#/secret-admin-portal'; break;
      case 'user': window.location.hash = '#/user'; break;
      case 'driver': window.location.hash = '#/driver'; break;
      default: window.location.hash = `#/${route}`;
    }
  }, []);

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => { });
    }
    setUserProfile(null);
    setDriverProfile(null);
    clearLocalPassengerProfile();
    clearDriverSession();
    window.location.hash = '#/passenger-map';
    setCurrentRoute('passengerMap');
  };

  // ── Session Resolution & Strict Approval Guard (deduplicated + offline-safe) ──
  const resolveSessionUser = useCallback(async (session: any, checkHash = false) => {
    const userId = session?.user?.id;
    if (!userId) {
      setIsInitialized(true);
      return;
    }

    // Coalesce concurrent auth guard checks for the same user
    const inFlight = inFlightAuthResolveRef.current;
    if (inFlight && inFlight.userId === userId) {
      return inFlight.promise;
    }

    const run = (async () => {
      try {
        const userRole = session.user.user_metadata?.role;
        const online = typeof navigator === 'undefined' ? true : navigator.onLine;
        const currentHash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
        const isOnAdminRoute =
          currentHash.includes('admin') || currentHash.includes('secret-admin-portal');

        // Never kick an admin (or a user signing in on #/secret-admin-portal) to passengerMap
        if (isOnAdminRoute) {
          setCurrentRoute('admin');
          return;
        }

        // Check live drivers table in Supabase only when online
        if (supabase && online) {
          const { data: driverRow, error: driverErr } = await supabase
            .from('drivers')
            .select('*')
            .or(`user_id.eq.${userId},id.eq.${userId}`)
            .order('registeredAt', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (driverErr) {
            console.warn('[Auth] Driver guard lookup failed:', driverErr.message);
          }

          if (driverRow || userRole === 'driver') {
            if (driverRow) {
              setDriverProfile(driverRow as DriverProfile);
              const status = (driverRow.status || 'pending').toLowerCase();

              if (status === 'approved' || status === 'verified') {
                navigateTo('driver');
              } else if (status === 'rejected') {
                navigateTo('driverRejected');
              } else {
                // 'pending' -> Strictly lock access on the Pending Admin Approval screen
                navigateTo('driverPending');
              }
              return;
            } else {
              if (checkHash) {
                navigateTo('passengerMap');
              }
              return;
            }
          }
        }

        // Passenger user: fetch real profile from public.profiles first (source of truth for public.passengers)
        let dbProfile: any = null;
        if (supabase) {
          try {
            const { data } = await Promise.race([
              supabase
                .from('profiles')
                .select('full_name, username, phone_number, email, avatar_url')
                .eq('id', userId)
                .maybeSingle(),
              new Promise<{ data: null }>((_, reject) =>
                setTimeout(() => reject(new Error('Profile fetch timeout')), 5000)
              ),
            ]);
            dbProfile = data;
          } catch {
            // Fall back to user_metadata if offline/timed out
          }
        }

        const passenger: UserProfile = {
          id: userId,
          username:
            dbProfile?.username ||
            session.user.user_metadata?.username ||
            session.user.email?.split('@')[0] ||
            'passenger',
          fullName:
            dbProfile?.full_name ||
            session.user.user_metadata?.full_name ||
            session.user.email?.split('@')[0] ||
            'Passenger',
          phone: dbProfile?.phone_number || session.user.user_metadata?.phone || '',
          email: dbProfile?.email || session.user.email || '',
          avatarUrl: dbProfile?.avatar_url || session.user.user_metadata?.avatar_url || '',
          role: 'user',
          trustedContactName: '',
          trustedContactPhone: '',
          createdAt: session.user.created_at,
        };
        setUserProfile(passenger);
        navigateTo('passengerMap');
      } catch (err: any) {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          console.warn('[Auth] Exception in resolveSessionUser:', err?.message || err);
        }
      } finally {
        setIsInitialized(true);
        if (inFlightAuthResolveRef.current?.userId === userId) {
          inFlightAuthResolveRef.current = null;
        }
      }
    })();

    inFlightAuthResolveRef.current = { userId, promise: run };
    return run;
  }, [navigateTo]);

  // Non-blocking Supabase Auth session management (short timeout, never stalls guest UI)
  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    const withAuthTimeout = <T,>(promise: PromiseLike<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('auth_timeout')), ms);
        Promise.resolve(promise).then(
          (val) => { window.clearTimeout(timer); resolve(val); },
          (err) => { window.clearTimeout(timer); reject(err); }
        );
      });

    const initializeAuth = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cancelled) setAuthReconnecting(true);
        return;
      }
      try {
        const { data: { session } } = await withAuthTimeout(supabase!.auth.getSession(), 3500);
        if (cancelled) return;
        setAuthReconnecting(false);
        if (session) {
          await resolveSessionUser(session, true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setAuthReconnecting(true);
          console.warn('[Auth] Non-blocking session check skipped:', err?.message || err);
        }
      } finally {
        if (!cancelled) setIsInitialized(true);
      }
    };

    initializeAuth();

    const handleRetry = () => {
      if (!cancelled) initializeAuth();
    };
    window.addEventListener('online', handleRetry);
    window.addEventListener('safmove:retry_connection', handleRetry);

    // Listen for global auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT') {
        setUserProfile(null);
        setDriverProfile(null);
        setAuthReconnecting(false);
        clearLocalPassengerProfile();
        clearDriverSession();
        const currentHash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
        const isOnAdminRoute =
          currentHash.includes('admin') || currentHash.includes('secret-admin-portal');
        if (!isOnAdminRoute) {
          window.location.hash = '#/passenger-map';
          setCurrentRoute('passengerMap');
        }
      } else if (event === 'SIGNED_IN' && session) {
        setAuthReconnecting(false);
        await resolveSessionUser(session);
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleRetry);
      window.removeEventListener('safmove:retry_connection', handleRetry);
      subscription.unsubscribe();
    };
  }, [resolveSessionUser]);

  // Global shared driver & trips state across Portals
  const [drivers, setDrivers] = useState<DriverProfile[]>(() => getLocalDrivers());
  const [trips, setTrips] = useState<TripOrder[]>(() => getLocalTrips());

  // Listen for storage / cross-tab driver & trips state synchronization
  useEffect(() => {
    const syncFromStorage = () => {
      setDrivers(getLocalDrivers());
      setTrips(getLocalTrips());
    };
    window.addEventListener('safmove:drivers_sync', syncFromStorage);
    window.addEventListener('safmove:trips_sync', syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener('safmove:drivers_sync', syncFromStorage);
      window.removeEventListener('safmove:trips_sync', syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  // Capture driver registration into state & pending queue
  // NOTE: DriverRegistration.tsx already does the Supabase insert directly.
  // This callback only needs to sync local React state — do NOT call
  // SafMoveAPI.registerDriver() here as that would cause a duplicate insert.
  const handleRegisterDriver = useCallback(
    async (
      driverData: Omit<DriverProfile, 'id' | 'status' | 'registeredAt' | 'totalTrips' | 'rating'>
    ): Promise<DriverProfile> => {
      // Just sync local state — the Supabase insert already happened in DriverRegistration.tsx
      setDrivers(getLocalDrivers());
      return driverData as DriverProfile;
    },
    []
  );

  // Admin approval: Update status to 'approved' & remove from pending queue
  const handleApproveDriver = useCallback(async (driverId: string) => {
    await SafMoveAPI.updateDriverStatus(driverId, 'approved');
    setDrivers(getLocalDrivers());
  }, []);

  // Admin rejection: Cleanly remove from pending queue (status 'rejected')
  const handleRejectDriver = useCallback(async (driverId: string, reason?: string) => {
    await SafMoveAPI.updateDriverStatus(driverId, 'rejected', reason || 'Application rejected by central dispatch');
    setDrivers(getLocalDrivers());
  }, []);

  // Update driver profile details (photo, name, phone, username)
  const handleUpdateDriver = useCallback(
    async (
      driverId: string,
      updates: Partial<Pick<DriverProfile, 'fullName' | 'username' | 'phone' | 'avatarUrl'>>
    ): Promise<DriverProfile | null> => {
      const updated = await SafMoveAPI.updateDriverProfile(driverId, updates);
      setDrivers(getLocalDrivers());
      return updated;
    },
    []
  );

  // Keep hash in sync with React state (only after initialization)
  useEffect(() => {
    if (!isInitialized) return;

    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();

      // ── Public / onboarding routes (no auth required) ──────────────────
      if (
        hash.includes('passenger-register') ||
        hash.includes('register-passenger')
      ) {
        setCurrentRoute('passengerRegister');
      } else if (hash.includes('driver-register')) {
        setCurrentRoute('driverRegister');
      } else if (hash.includes('driver-pending')) {
        setCurrentRoute('driverPending');
      } else if (hash.includes('driver-rejected')) {
        setCurrentRoute('driverRejected');
      } else if (hash.includes('role-select')) {
        setCurrentRoute('roleSelect');

        // ── Authenticated app routes ────────────────────────────────────────
      } else if (hash.includes('passenger-map')) {
        setCurrentRoute('passengerMap');
      } else if (hash.includes('dashboard')) {
        setCurrentRoute('dashboard');
      } else if (hash.includes('map-trip')) {
        setCurrentRoute('mapTrip');
      } else if (hash.includes('admin') || hash.includes('secret-admin-portal')) {
        setCurrentRoute('admin');
      } else if (hash.includes('user')) {
        setCurrentRoute('user');
      } else if (hash.includes('driver')) {
        setCurrentRoute('driver');

        // ── Root / welcome (guest-first exploration by default) ────────────
      } else if (hash.includes('welcome') || hash.includes('splash')) {
        setCurrentRoute('splash');
      } else if (hash === '#/' || hash === '') {
        setCurrentRoute('passengerMap');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isInitialized]);

  return (
    <div className="min-h-screen bg-[#0B0F1A] text-slate-100 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Offline / reconnecting indicator banner (non-blocking) */}
      <OfflineIndicator />
      {authReconnecting && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[1400] flex items-center gap-2 rounded-full bg-slate-900/95 border border-yellow-400/35 px-3.5 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg"
        >
          <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse" />
          <span>Session check delayed — browsing as guest</span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('safmove:retry_connection'))}
            className="text-yellow-400 font-bold underline ml-1"
          >
            Retry
          </button>
        </div>
      )}

      <Suspense fallback={<RouteFallback />}>
      {/* ── Standalone pages (no legacy portal) ─────────────────────────── */}
      {isInitialized && currentRoute === 'splash' && (
        <WelcomeScreen onGo={() => navigateTo('passengerMap')} />
      )}

      {isInitialized && currentRoute === 'roleSelect' && (
        <RoleSelection
          onSelectRole={(role) => navigateTo(role === 'passenger' ? 'passengerRegister' : 'driverRegister')}
        />
      )}

      {isInitialized && currentRoute === 'passengerRegister' && (
        <PassengerRegister
          onBack={() => navigateTo('passengerMap')}
          onRegistered={(profile) => {
            setUserProfile(profile);
            navigateTo('passengerMap');
          }}
        />
      )}

      {isInitialized && currentRoute === 'driverRegister' && (
        <DriverRegistration
          onBack={() => navigateTo('passengerMap')}
          onRegistered={(driver) => setDriverProfile(driver)}
          onEnterDashboard={(driver) => {
            setDriverProfile(driver);
            navigateTo('driver');
          }}
        />
      )}

      {isInitialized && currentRoute === 'passengerMap' && (
        <PassengerMapScreen
          userProfile={userProfile}
          onSelectRole={(role) =>
            navigateTo(role === 'passenger' ? 'passengerRegister' : 'driverRegister')
          }
          onSignOut={() => {
            handleSignOut();
          }}
        />
      )}

      {isInitialized && currentRoute === 'dashboard' && (
        <UserDashboard
          userName={userProfile?.fullName || 'Daniel'}
          avatarUrl={userProfile?.avatarUrl}
          onFindRoute={() => navigateTo('mapTrip')}
          onPublicTransport={() => navigateTo('mapTrip')}
          onNavChange={(tab) => {
            if (tab === 'route') navigateTo('mapTrip');
            else if (tab === 'profile') navigateTo('user');
            else if (tab === 'home') navigateTo('dashboard');
          }}
        />
      )}

      {isInitialized && currentRoute === 'mapTrip' && (
        <MapTripView
          passengerName={userProfile?.fullName || 'Daniel'}
          passengerPhone={userProfile?.phone || '+233 24 123 4567'}
          onBack={() => navigateTo('dashboard')}
          onTicketPress={async () => {
            try {
              await SafMoveAPI.dispatchRideRequest({
                passenger_id: userProfile?.id || 'guest',
                passenger_name: userProfile?.fullName || 'Daniel',
                passenger_phone: userProfile?.phone || '+233 24 123 4567',
                pickup_address: 'Ashaiman Night Market',
                pickup_lat: 5.6983,
                pickup_lng: -0.0305,
                dropoff_address: 'Tulaku Junction',
                dropoff_lat: 5.7050,
                dropoff_lng: -0.0210,
                fare_amount: 18.0,
                status: 'searching',
              });
              showToast({
                type: 'ride',
                title: '🛵 Dispatch Request Submitted!',
                message: 'Looking for verified riders near Ashaiman Night Market...',
              });
              navigateTo('user');
            } catch (err: any) {
              showToast({
                type: 'error',
                title: 'Dispatch Failed',
                message: err?.message || 'Network error occurred.',
              });
            }
          }}
        />
      )}

      {/* ── Role-Based Portal Views ──────────────────────────────────────── */}
      {isInitialized && currentRoute === 'user' && (
        <UserPortal
          onBackToHome={() => navigateTo('splash')}
          onSwitchToDriver={() => navigateTo('driver')}
          drivers={drivers}
          userProfile={userProfile}
          onSignOut={handleSignOut}
        />
      )}

      {isInitialized && currentRoute === 'driver' && (
        driverProfile && (driverProfile.status === 'pending' || driverProfile.status === 'rejected') ? (
          <DriverPendingScreen
            driver={driverProfile}
            onApproved={(updatedDriver) => {
              setDriverProfile(updatedDriver);
              showToast({
                type: 'success',
                title: '🎉 Application Approved!',
                message: 'Welcome to the SafMove fleet. Online dispatch portal unlocked.',
              });
              navigateTo('driver');
            }}
            onReapply={() => navigateTo('driverRegister')}
            onSignOut={handleSignOut}
          />
        ) : (
          <DriverDashboard
            driverProfile={driverProfile}
            onBack={() => navigateTo('roleSelect')}
            onBackToHome={() => navigateTo('splash')}
            onSignOut={handleSignOut}
            onSwitchToUser={() => navigateTo('user')}
          />
        )
      )}

      {isInitialized && (currentRoute === 'driverPending' || currentRoute === 'driverRejected') && (
        <DriverPendingScreen
          driver={
            driverProfile || {
              id: 'pending-driver',
              fullName: 'SafMove Applicant',
              username: 'applicant',
              phone: '+233 24 000 0000',
              ghanaCardNumber: 'GHA-000000000-0',
              motorcycleModel: 'Haojue 125',
              motorcyclePlate: 'M-24-GT 0000',
              driverLicenseNumber: 'GH-DL-00000',
              guarantorName: 'Fleet Guarantor',
              guarantorPhone: '+233 24 111 2222',
              status: currentRoute === 'driverRejected' ? 'rejected' : 'pending',
              isOnline: false,
              currentZone: 'Ashaiman Roundabout Hub',
              currentLat: 5.6983,
              currentLng: -0.0305,
              rating: 5.0,
              totalTrips: 0,
              helmetVerified: true,
              registeredAt: new Date().toISOString(),
            }
          }
          onApproved={(updatedDriver) => {
            setDriverProfile(updatedDriver);
            showToast({
              type: 'success',
              title: '🎉 Application Approved!',
              message: 'Welcome to the SafMove fleet. Online dispatch portal unlocked.',
            });
            navigateTo('driver');
          }}
          onReapply={() => {
            navigateTo('driverRegister');
          }}
          onSignOut={handleSignOut}
        />
      )}

      {isInitialized && currentRoute === 'admin' && (
        <AdminPortal
          onBackToHome={() => navigateTo('splash')}
          onSwitchToUser={() => navigateTo('user')}
          drivers={drivers}
          trips={trips}
          onApproveDriver={handleApproveDriver}
          onRejectDriver={handleRejectDriver}
        />
      )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
