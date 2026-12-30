import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import { ASHAIMAN_HUBS } from '../data/ashaimanHubs';
import {
  LocationSuggestion,
  ResolvedLocation,
  createSearchSessionToken,
  retrieveMapboxLocation,
  searchMapboxSuggestions,
} from '../services/mapboxSearch';

const YELLOW = '#FACC15';
const EMERALD = '#10b981';

export interface LocationSearchInputProps {
  id?: string;
  clearBtnId?: string;
  variant: 'pickup' | 'dropoff';
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSelect: (location: ResolvedLocation) => void;
  onClear: () => void;
}

export const LocationSearchInput: React.FC<LocationSearchInputProps> = ({
  id,
  clearBtnId,
  variant,
  value,
  placeholder,
  onChange,
  onSelect,
  onClear,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionTokenRef = useRef<string>(createSearchSessionToken());
  const abortRef = useRef<AbortController | null>(null);
  const isUserTypingRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [retrievingId, setRetrievingId] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [mapboxResults, setMapboxResults] = useState<LocationSuggestion[]>([]);

  // Instant local Ashaiman Hubs filter (zero API call)
  const matchingHubs = useMemo<LocationSuggestion[]>(() => {
    const q = value.trim().toLowerCase();
    const hubs = !q
      ? ASHAIMAN_HUBS
      : ASHAIMAN_HUBS.filter((h) => h.label.toLowerCase().includes(q));
    return hubs.map((h) => ({
      id: `hub-${h.id}`,
      name: h.label,
      fullAddress: 'Ashaiman, Greater Accra',
      lat: h.lat,
      lng: h.lng,
      emoji: h.emoji,
      source: 'hub' as const,
    }));
  }, [value]);

  // Debounced (300ms) Mapbox suggestion query when user types >= 2 chars
  useEffect(() => {
    if (!isOpen || !isUserTypingRef.current) return;

    const query = value.trim();
    if (query.length < 2) {
      abortRef.current?.abort();
      setMapboxResults([]);
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      try {
        const results = await searchMapboxSuggestions(
          query,
          sessionTokenRef.current,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setMapboxResults(results);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setMapboxResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, isOpen]);

  // Close on outside click or Escape key
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectSuggestion = async (suggestion: LocationSuggestion) => {
    setRetrievingId(suggestion.id);
    try {
      const resolved = await retrieveMapboxLocation(suggestion, sessionTokenRef.current);
      if (resolved) {
        isUserTypingRef.current = false;
        onChange(resolved.name);
        onSelect(resolved);
        setMapboxResults([]);
        setIsOpen(false);
        // Rotate session token after a completed search session
        sessionTokenRef.current = createSearchSessionToken();
      }
    } finally {
      setRetrievingId(null);
    }
  };

  const handleUseCurrentGps = () => {
    if (gpsLoading) return;
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('GPS not supported on this browser.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        isUserTypingRef.current = false;
        const resolved: ResolvedLocation = {
          id: 'current-gps',
          name: 'Current Location',
          fullAddress: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          lat: latitude,
          lng: longitude,
        };
        onChange(resolved.name);
        onSelect(resolved);
        setMapboxResults([]);
        setGpsLoading(false);
        setIsOpen(false);
        sessionTokenRef.current = createSearchSessionToken();
      },
      () => {
        setGpsLoading(false);
        setGpsError('Location permission denied. Choose an Ashaiman hub below.');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  };

  // Deduplicate Mapbox results whose name exactly matches a shown Ashaiman Hub
  const hubNames = new Set(matchingHubs.map((h) => h.name.toLowerCase()));
  const filteredMapbox = mapboxResults.filter(
    (item) => !hubNames.has(item.name.toLowerCase())
  );
  const isPickup = variant === 'pickup';
  const showDropdown =
    isOpen && (isPickup || matchingHubs.length > 0 || filteredMapbox.length > 0 || loading);

  return (
    <div ref={wrapperRef} className="relative">
      {/* Input shell */}
      <div
        className="flex items-center gap-2.5 rounded-2xl px-3.5 py-3 pr-12 transition-colors"
        style={{
          background: 'rgba(255,255,255,0.05)',
          border: isOpen
            ? `1px solid ${isPickup ? 'rgba(16,185,129,0.55)' : 'rgba(250,204,21,0.55)'}`
            : '1px solid rgba(255,255,255,0.09)',
        }}
      >
        <span
          className="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] font-black"
          style={{
            background: isPickup ? EMERALD : YELLOW,
            color: isPickup ? '#ffffff' : '#111827',
          }}
        >
          {isPickup ? 'A' : 'B'}
        </span>

        <input
          ref={inputRef}
          id={id}
          type="text"
          value={value}
          autoComplete="off"
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            isUserTypingRef.current = true;
            setIsOpen(true);
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder-white/30 outline-none font-semibold"
        />

        {loading && (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-yellow-400 flex-shrink-0" />
        )}

        {value && (
          <button
            id={clearBtnId}
            type="button"
            onClick={() => {
              isUserTypingRef.current = true;
              setMapboxResults([]);
              onClear();
              inputRef.current?.focus();
            }}
            aria-label={isPickup ? 'Clear pickup location' : 'Clear destination'}
            className="w-6 h-6 rounded-full flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Floating dark suggestions dropdown (z-50 overlay, never shifts layout) */}
      {showDropdown && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-2xl overflow-hidden shadow-2xl max-h-64 overflow-y-auto"
          style={{
            background: 'rgba(15,23,42,0.97)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {/* Pickup-only: Use current GPS location as very first item */}
          {isPickup && (
            <div
              className="p-1.5"
              style={{
                borderBottom:
                  matchingHubs.length > 0 || filteredMapbox.length > 0 || loading
                    ? '1px solid rgba(255,255,255,0.08)'
                    : undefined,
              }}
            >
              <button
                type="button"
                id="pms-use-gps-pickup-btn"
                role="option"
                disabled={gpsLoading || retrievingId !== null}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleUseCurrentGps}
                className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-colors hover:bg-emerald-500/15 active:scale-[0.99] disabled:opacity-60"
              >
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ background: 'rgba(16,185,129,0.18)', color: EMERALD }}
                >
                  {gpsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LocateFixed className="w-4 h-4" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-extrabold text-emerald-400 truncate">
                    {gpsLoading ? 'Getting GPS location…' : 'Use my current GPS location'}
                  </p>
                  <p className="text-[10px] text-white/45 truncate">
                    Set pickup from your device GPS
                  </p>
                </div>
              </button>
              {gpsError && (
                <p className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold text-rose-400">
                  {gpsError}
                </p>
              )}
            </div>
          )}
          {/* Ashaiman Hubs (instant, zero API call) */}
          {matchingHubs.length > 0 && (
            <div className="p-1.5">
              <p className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-widest text-white/35">
                Ashaiman Hubs
              </p>
              {matchingHubs.map((hub) => (
                <button
                  key={hub.id}
                  type="button"
                  role="option"
                  disabled={retrievingId !== null}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectSuggestion(hub)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-white/10 active:scale-[0.99]"
                >
                  <span className="text-sm flex-shrink-0">{hub.emoji || '📍'}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-white truncate">{hub.name}</p>
                    <p className="text-[10px] text-white/45 truncate">{hub.fullAddress}</p>
                  </div>
                  <span
                    className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md flex-shrink-0"
                    style={{
                      background: 'rgba(250,204,21,0.14)',
                      color: YELLOW,
                      border: '1px solid rgba(250,204,21,0.28)',
                    }}
                  >
                    Hub
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Live Mapbox suggestions */}
          {(filteredMapbox.length > 0 || loading) && (
            <div
              className="p-1.5"
              style={{
                borderTop: matchingHubs.length > 0 ? '1px solid rgba(255,255,255,0.08)' : undefined,
              }}
            >
              <p className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-widest text-white/35 flex items-center justify-between">
                <span>Search Results</span>
                {loading && <span className="text-yellow-400 normal-case font-semibold">Searching…</span>}
              </p>
              {filteredMapbox.map((item) => {
                const isRetrieving = retrievingId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    disabled={retrievingId !== null}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectSuggestion(item)}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-white/10 active:scale-[0.99]"
                  >
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: 'rgba(255,255,255,0.07)', color: YELLOW }}
                    >
                      {isRetrieving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MapPin className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{item.name}</p>
                      <p className="text-[10px] text-white/45 truncate">{item.fullAddress}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default LocationSearchInput;
