import React, { useState, useEffect, useCallback } from 'react';
import { LandingPage } from './components/landing/LandingPage';
import { UserPortal } from './components/user/UserPortal';
import { DriverPortal } from './components/driver/DriverPortal';
import { AdminPortal } from './components/admin/AdminPortal';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { ToastProvider, useToast } from './components/common/ToastNotification';
import { SplashScreen } from './pages/SplashScreen';
import { WelcomeScreen } from './pages/WelcomeScreen';
import { RoleSelection } from './components/landing/RoleSelection';
import { UserDashboard } from './pages/UserDashboard';
import { MapTripView } from './pages/MapTripView';
import { PassengerRegister } from './pages/PassengerRegister';
import { PassengerMapScreen } from './pages/PassengerMapScreen';
import { DriverRegistration } from './pages/DriverRegistration';
import { DriverDashboard } from './pages/DriverDashboard';
import { DriverPendingScreen } from './pages/DriverPendingScreen';
import { DriverProfile, TripOrder, UserProfile } from './types';
import {
  SafMoveAPI,
  getLocalDrivers,
  getLocalTrips,
  supabase,
  clearLocalPassengerProfile,
  clearDriverSession,
} from './lib/supabase';

export type AppRoute =
  | 'landing'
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
  const [currentRoute, setCurrentRoute] = useState<AppRoute>('splash');
  const [isInitialized, setIsInitialized] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(null);

  const navigateTo = useCallback((route: AppRoute) => {
    setCurrentRoute(route);
    switch (route) {
      case 'splash':            window.location.hash = '#/'; break;
      case 'landing':           window.location.hash = ''; break;
      case 'roleSelect':        window.location.hash = '#/role-select'; break;
      case 'passengerRegister': window.location.hash = '#/passenger-register'; break;
      case 'passengerMap':      window.location.hash = '#/passenger-map'; break;
      case 'driverRegister':    window.location.hash = '#/driver-register'; break;
      case 'driverPending':     window.location.hash = '#/driver-pending'; break;
      case 'driverRejected':    window.location.hash = '#/driver-rejected'; break;
      case 'dashboard':         window.location.hash = '#/dashboard'; break;
      case 'mapTrip':           window.location.hash = '#/map-trip'; break;
      case 'admin':             window.location.hash = '#/secret-admin-portal'; break;
      case 'user':              window.location.hash = '#/user'; break;
      case 'driver':            window.location.hash = '#/driver'; break;
      default:                  window.location.hash = `#/${route}`;
    }
  }, []);

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setUserProfile(null);
    setDriverProfile(null);
    clearLocalPassengerProfile();
    clearDriverSession();
    window.location.hash = '';
    setCurrentRoute('landing');
  };

  // ── Session Resolution & Strict Approval Guard ──────────────────────────────
  const resolveSessionUser = useCallback(async (session: any, checkHash = false) => {
    if (!session?.user) {
      setIsInitialized(true);
      return;
    }

    try {
      const userRole = session.user.user_metadata?.role;
      console.log('👤 Resolving live Supabase session for:', session.user.id, 'Metadata role:', userRole);

      // Check live drivers table in Supabase
      if (supabase) {
        const { data: driverRow, error: driverErr } = await supabase
          .from('drivers')
          .select('*')
          .or(`user_id.eq.${session.user.id},id.eq.${session.user.id}`)
          .order('registeredAt', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (driverErr) {
          console.error('❌ Error fetching driver row in auth guard:', driverErr);
        }

        if (driverRow || userRole === 'driver') {
          if (driverRow) {
            setDriverProfile(driverRow as DriverProfile);
            const status = (driverRow.status || 'pending').toLowerCase();
            console.log('🚦 Driver Approval Status from Supabase:', status);

            if (status === 'approved' || status === 'verified') {
              navigateTo('driver');
            } else if (status === 'rejected') {
              navigateTo('driverRejected');
            } else {
              // 'pending' -> Strictly lock access on the Pending Admin Approval screen
              navigateTo('driverPending');
            }
            setIsInitialized(true);
            return;
          } else {
            // Marked as driver but no drivers record exists in DB yet
            navigateTo('driverRegister');
            setIsInitialized(true);
            return;
          }
        }
      }

      // Passenger user: bypass landing/registration and land directly in PassengerMapScreen!
      const passenger: UserProfile = {
        id: session.user.id,
        username: session.user.email?.split('@')[0] || 'passenger',
        fullName: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Daniel',
        phone: session.user.user_metadata?.phone || '',
        email: session.user.email || '',
        avatarUrl: session.user.user_metadata?.avatar_url || '',
        role: 'user',
        trustedContactName: '',
        trustedContactPhone: '',
        createdAt: session.user.created_at,
      };
      setUserProfile(passenger);
      navigateTo('passengerMap');
    } catch (err) {
      console.error('❌ Exception in resolveSessionUser:', err);
    } finally {
      setIsInitialized(true);
    }
  }, [navigateTo]);

  // Strict Supabase Auth session management
  useEffect(() => {
    if (!supabase) {
      setIsInitialized(true);
      setCurrentRoute('landing');
      return;
    }

    // Check initial session
    const initializeAuth = async () => {
      const { data: { session } } = await supabase!.auth.getSession();
      if (session) {
        await resolveSessionUser(session, true);
      } else {
        // No session: determine route based on current hash or default to splash
        const hash = window.location.hash.toLowerCase();
        if (hash.includes('driver-register')) {
          setCurrentRoute('driverRegister');
        } else if (hash.includes('passenger-register')) {
          setCurrentRoute('passengerRegister');
        } else if (hash.includes('role-select')) {
          setCurrentRoute('roleSelect');
        } else if (hash.includes('admin') || hash.includes('secret-admin-portal')) {
          setCurrentRoute('admin');
        } else {
          setCurrentRoute('splash');
        }
        setIsInitialized(true);
      }
    };

    initializeAuth();

    // Listen for global auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('🔄 Supabase Auth State Changed:', event, session?.user?.id);
      if (event === 'SIGNED_OUT') {
        setUserProfile(null);
        setDriverProfile(null);
        clearLocalPassengerProfile();
        clearDriverSession();
        window.location.hash = '';
        setCurrentRoute('landing');
      } else if (event === 'SIGNED_IN' && session) {
        await resolveSessionUser(session);
      }
    });

    return () => {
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

      // ── Root / welcome ──────────────────────────────────────────────────
      } else if (hash === '#/' || hash === '') {
        setCurrentRoute('splash');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isInitialized]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Offline connectivity indicator banner */}
      <OfflineIndicator />

      {/* Show loading state during initialization */}
      {!isInitialized && (
        <div className="flex items-center justify-center min-h-screen bg-slate-50">
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-slate-600 font-medium">Loading SafMove...</p>
          </div>
        </div>
      )}

      {/* ── Standalone pages (no legacy portal) ─────────────────────────── */}
      {isInitialized && currentRoute === 'splash' && (
        <WelcomeScreen onGo={() => navigateTo('roleSelect')} />
      )}

      {isInitialized && currentRoute === 'roleSelect' && (
        <RoleSelection
          onSelectRole={(role) => navigateTo(role === 'passenger' ? 'passengerRegister' : 'driverRegister')}
        />
      )}

      {isInitialized && currentRoute === 'passengerRegister' && (
        <PassengerRegister
          onBack={() => navigateTo('roleSelect')}
          onRegistered={(profile) => {
            setUserProfile(profile);
            navigateTo('passengerMap');
          }}
        />
      )}

      {isInitialized && currentRoute === 'driverRegister' && (
        <DriverRegistration
          onBack={() => navigateTo('roleSelect')}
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
          onSignOut={() => {
            handleSignOut();
            navigateTo('splash');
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
      {isInitialized && currentRoute === 'landing' && (
        <LandingPage
          onSelectRole={(role) => navigateTo(role)}
        />
      )}

      {isInitialized && currentRoute === 'user' && (
        <UserPortal
          onBackToHome={() => navigateTo('landing')}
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
            onBackToHome={() => navigateTo('landing')}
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
          onBackToHome={() => navigateTo('landing')}
          onSwitchToUser={() => navigateTo('user')}
          drivers={drivers}
          trips={trips}
          onApproveDriver={handleApproveDriver}
          onRejectDriver={handleRejectDriver}
        />
      )}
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
