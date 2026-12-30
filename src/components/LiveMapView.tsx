import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { ASHAIMAN_MAP_CENTER } from '../data/ashaimanHubs';

export interface MapPoint {
  lat: number;
  lng: number;
  label?: string;
}

export interface NearbyDriverMarker {
  lat: number;
  lng: number;
  name: string;
}

export interface RouteMetrics {
  distanceKm: number;
  durationMin: number;
}

export interface LiveMapViewHandle {
  recenter: () => void;
}

export interface LiveMapViewProps {
  pickup: MapPoint | null;
  destination: MapPoint | null;
  nearbyDrivers?: NearbyDriverMarker[];
  activeDriver?: MapPoint | null;
  onRouteComputed?: (metrics: RouteMetrics | null) => void;
  onRecenterFeedback?: (message: string) => void;
}

const GOLD = '#FACC15';
const EMERALD = '#10B981';
const ROUTE_SOURCE_ID = 'safmove-route';
const ROUTE_CASING_LAYER_ID = 'safmove-route-casing';
const ROUTE_LINE_LAYER_ID = 'safmove-route-line';
const ROUTE_CACHE_STORAGE_KEY = 'safmove_route_cache_v1';

interface CachedRouteEntry {
  geometry: GeoJSON.LineString;
  metrics: RouteMetrics;
  cachedAt: number;
}

const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const routeMemoryCache = new Map<string, CachedRouteEntry>();

function buildRouteCacheKey(p: MapPoint, d: MapPoint): string {
  return `${p.lat.toFixed(4)},${p.lng.toFixed(4)}->${d.lat.toFixed(4)},${d.lng.toFixed(4)}`;
}

function getCachedRoute(key: string): CachedRouteEntry | null {
  const now = Date.now();
  const mem = routeMemoryCache.get(key);
  if (mem && now - mem.cachedAt < ROUTE_CACHE_TTL_MS) {
    return mem;
  }
  try {
    const raw = sessionStorage.getItem(ROUTE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, CachedRouteEntry>;
    const entry = map[key];
    if (entry && now - entry.cachedAt < ROUTE_CACHE_TTL_MS) {
      routeMemoryCache.set(key, entry);
      return entry;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function setCachedRoute(key: string, entry: CachedRouteEntry): void {
  routeMemoryCache.set(key, entry);
  try {
    const raw = sessionStorage.getItem(ROUTE_CACHE_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, CachedRouteEntry>) : {};
    map[key] = entry;
    const keys = Object.keys(map);
    if (keys.length > 30) {
      keys
        .sort((a, b) => (map[a]?.cachedAt ?? 0) - (map[b]?.cachedAt ?? 0))
        .slice(0, keys.length - 30)
        .forEach((k) => delete map[k]);
    }
    sessionStorage.setItem(ROUTE_CACHE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

const getMapboxToken = (): string =>
  (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN as string | undefined) ||
  (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined) ||
  '';

function createPinElement(letter: string, bg: string, fg: string, title?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '34px';
  el.style.height = '34px';
  el.style.borderRadius = '50%';
  el.style.background = bg;
  el.style.color = fg;
  el.style.border = '3px solid #ffffff';
  el.style.boxShadow = '0 4px 14px rgba(0,0,0,0.55)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.fontFamily = "'Plus Jakarta Sans', 'Inter', sans-serif";
  el.style.fontWeight = '900';
  el.style.fontSize = '12px';
  el.style.cursor = 'pointer';
  el.textContent = letter;
  if (title) el.title = title;
  return el;
}

function createDriverBadgeElement(name: string, isActive = false): HTMLDivElement {
  const el = document.createElement('div');
  const size = isActive ? 38 : 28;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.borderRadius = '50%';
  el.style.background = isActive ? '#ffffff' : GOLD;
  el.style.border = isActive ? `3px solid ${GOLD}` : '2px solid #ffffff';
  el.style.boxShadow = isActive
    ? '0 0 0 6px rgba(250,204,21,0.28), 0 6px 18px rgba(0,0,0,0.6)'
    : '0 3px 10px rgba(0,0,0,0.45)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.cursor = 'pointer';
  el.title = name;
  // Crisp inline motorcycle/bike glyph
  el.innerHTML = `<svg width="${isActive ? 19 : 14}" height="${isActive ? 19 : 14}" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3"/><circle cx="18.5" cy="17.5" r="3"/><path d="M15 6h3l2 5"/><path d="M5.5 17.5 9 11h5l4.5 6.5"/><path d="M12 11 9.5 8H7"/></svg>`;
  return el;
}

function createGpsDotElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '18px';
  el.style.height = '18px';
  el.style.borderRadius = '50%';
  el.style.background = '#3B82F6';
  el.style.border = '3px solid #ffffff';
  el.style.boxShadow = '0 0 0 6px rgba(59,130,246,0.28), 0 3px 10px rgba(0,0,0,0.45)';
  el.title = 'Your GPS location';
  return el;
}

function clearRouteLayer(map: mapboxgl.Map) {
  if (map.getLayer(ROUTE_LINE_LAYER_ID)) map.removeLayer(ROUTE_LINE_LAYER_ID);
  if (map.getLayer(ROUTE_CASING_LAYER_ID)) map.removeLayer(ROUTE_CASING_LAYER_ID);
  if (map.getSource(ROUTE_SOURCE_ID)) map.removeSource(ROUTE_SOURCE_ID);
}

export const LiveMapView = React.forwardRef<LiveMapViewHandle, LiveMapViewProps>(
  ({ pickup, destination, nearbyDrivers = [], activeDriver, onRouteComputed, onRecenterFeedback }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<mapboxgl.Map | null>(null);
    const pickupMarkerRef = useRef<mapboxgl.Marker | null>(null);
    const destMarkerRef = useRef<mapboxgl.Marker | null>(null);
    const driverMarkersRef = useRef<mapboxgl.Marker[]>([]);
    const activeDriverMarkerRef = useRef<mapboxgl.Marker | null>(null);
    const gpsMarkerRef = useRef<mapboxgl.Marker | null>(null);
    const onRouteComputedRef = useRef(onRouteComputed);
    const onRecenterFeedbackRef = useRef(onRecenterFeedback);
    const pickupRef = useRef(pickup);
    const [mapReady, setMapReady] = useState(false);

    const token = getMapboxToken();

    useEffect(() => {
      onRouteComputedRef.current = onRouteComputed;
    }, [onRouteComputed]);

    useEffect(() => {
      onRecenterFeedbackRef.current = onRecenterFeedback;
    }, [onRecenterFeedback]);

    useEffect(() => {
      pickupRef.current = pickup;
    }, [pickup]);

    useImperativeHandle(
      ref,
      () => ({
        recenter: () => {
          const map = mapRef.current;
          if (!map) return;

          const fallbackToPickup = () => {
            const p = pickupRef.current;
            const target: [number, number] = p ? [p.lng, p.lat] : ASHAIMAN_MAP_CENTER;
            map.flyTo({ center: target, zoom: 14.5, duration: 650 });
            onRecenterFeedbackRef.current?.(
              p?.label ? `Centered on ${p.label}` : 'Centered on Ashaiman'
            );
          };

          if (typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const { latitude, longitude } = pos.coords;
                const lngLat: [number, number] = [longitude, latitude];
                if (!gpsMarkerRef.current) {
                  gpsMarkerRef.current = new mapboxgl.Marker({ element: createGpsDotElement() })
                    .setLngLat(lngLat)
                    .addTo(map);
                } else {
                  gpsMarkerRef.current.setLngLat(lngLat);
                }
                map.flyTo({ center: lngLat, zoom: 15, duration: 700 });
                onRecenterFeedbackRef.current?.('Centered on your GPS location');
              },
              () => {
                fallbackToPickup();
              },
              { enableHighAccuracy: true, timeout: 5000, maximumAge: 15000 }
            );
          } else {
            fallbackToPickup();
          }
        },
      }),
      []
    );

    // 1. Initialize Mapbox GL instance once
    useEffect(() => {
      if (!token || !containerRef.current || mapRef.current) return;

      mapboxgl.accessToken = token;
      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: 'mapbox://styles/mapbox/dark-v11',
        center: ASHAIMAN_MAP_CENTER,
        zoom: 14,
        attributionControl: false,
      });

      map.on('load', () => {
        setMapReady(true);
        map.resize();
      });

      const resizeObserver = new ResizeObserver(() => {
        map.resize();
      });
      resizeObserver.observe(containerRef.current);

      mapRef.current = map;

      return () => {
        resizeObserver.disconnect();
        pickupMarkerRef.current?.remove();
        destMarkerRef.current?.remove();
        activeDriverMarkerRef.current?.remove();
        gpsMarkerRef.current?.remove();
        driverMarkersRef.current.forEach((m) => m.remove());
        driverMarkersRef.current = [];
        pickupMarkerRef.current = null;
        destMarkerRef.current = null;
        activeDriverMarkerRef.current = null;
        gpsMarkerRef.current = null;
        map.remove();
        mapRef.current = null;
        setMapReady(false);
      };
    }, [token]);

    // 2. Sync Pickup (green A) marker
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      pickupMarkerRef.current?.remove();
      pickupMarkerRef.current = null;

      if (!pickup) return;
      pickupMarkerRef.current = new mapboxgl.Marker({
        element: createPinElement('A', EMERALD, '#ffffff', pickup.label || 'Pickup'),
      })
        .setLngLat([pickup.lng, pickup.lat])
        .setPopup(new mapboxgl.Popup({ offset: 22 }).setText(`Pickup · ${pickup.label || 'Selected'}`))
        .addTo(map);
    }, [pickup?.lat, pickup?.lng, pickup?.label, mapReady]);

    // 3. Sync Destination (gold B) marker
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      destMarkerRef.current?.remove();
      destMarkerRef.current = null;

      if (!destination) return;
      destMarkerRef.current = new mapboxgl.Marker({
        element: createPinElement('B', GOLD, '#111827', destination.label || 'Destination'),
      })
        .setLngLat([destination.lng, destination.lat])
        .setPopup(new mapboxgl.Popup({ offset: 22 }).setText(`Destination · ${destination.label || 'Selected'}`))
        .addTo(map);
    }, [destination?.lat, destination?.lng, destination?.label, mapReady]);

    // 4. Sync nearby driver badges & active driver marker
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      driverMarkersRef.current.forEach((m) => m.remove());
      driverMarkersRef.current = [];

      nearbyDrivers.forEach((driver) => {
        const marker = new mapboxgl.Marker({
          element: createDriverBadgeElement(driver.name, false),
        })
          .setLngLat([driver.lng, driver.lat])
          .setPopup(new mapboxgl.Popup({ offset: 18 }).setText(`${driver.name} · Available`))
          .addTo(map);
        driverMarkersRef.current.push(marker);
      });
    }, [nearbyDrivers, mapReady]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      activeDriverMarkerRef.current?.remove();
      activeDriverMarkerRef.current = null;

      if (!activeDriver) return;
      activeDriverMarkerRef.current = new mapboxgl.Marker({
        element: createDriverBadgeElement(activeDriver.label || 'Assigned Rider', true),
      })
        .setLngLat([activeDriver.lng, activeDriver.lat])
        .setPopup(new mapboxgl.Popup({ offset: 22 }).setText(activeDriver.label || 'Assigned Rider'))
        .addTo(map);
    }, [activeDriver?.lat, activeDriver?.lng, activeDriver?.label, mapReady]);

    // 5. Fetch driving route from Mapbox Directions API and draw gold GeoJSON layer
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !mapReady || !token) return;

      if (
        !pickup ||
        !destination ||
        (Math.abs(pickup.lat - destination.lat) < 0.0001 &&
          Math.abs(pickup.lng - destination.lng) < 0.0001)
      ) {
        clearRouteLayer(map);
        onRouteComputedRef.current?.(null);
        return;
      }

      const controller = new AbortController();

      const drawRoute = (
        geometry: GeoJSON.LineString,
        metrics: RouteMetrics | null
      ) => {
        if (!mapRef.current || controller.signal.aborted) return;

        const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
          type: 'Feature',
          properties: {},
          geometry,
        };

        const existingSource = map.getSource(ROUTE_SOURCE_ID) as mapboxgl.GeoJSONSource | undefined;
        if (existingSource) {
          existingSource.setData(geojson);
        } else {
          map.addSource(ROUTE_SOURCE_ID, {
            type: 'geojson',
            data: geojson,
          });

          map.addLayer({
            id: ROUTE_CASING_LAYER_ID,
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#0f172a',
              'line-width': 9,
              'line-opacity': 0.75,
            },
          });

          map.addLayer({
            id: ROUTE_LINE_LAYER_ID,
            type: 'line',
            source: ROUTE_SOURCE_ID,
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': GOLD,
              'line-width': 5,
              'line-opacity': 0.96,
            },
          });
        }

        const bounds = new mapboxgl.LngLatBounds();
        geometry.coordinates.forEach((coord) => {
          bounds.extend([coord[0], coord[1]]);
        });
        bounds.extend([pickup.lng, pickup.lat]);
        bounds.extend([destination.lng, destination.lat]);

        map.fitBounds(bounds, {
          padding: { top: 64, right: 56, bottom: 72, left: 56 },
          maxZoom: 15.5,
          duration: 650,
        });

        onRouteComputedRef.current?.(metrics);
      };

      const cacheKey = buildRouteCacheKey(pickup, destination);
      const cached = getCachedRoute(cacheKey);
      if (cached) {
        drawRoute(cached.geometry, cached.metrics);
        return () => {
          controller.abort();
        };
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        drawRoute(
          {
            type: 'LineString',
            coordinates: [
              [pickup.lng, pickup.lat],
              [destination.lng, destination.lat],
            ],
          },
          null
        );
        return () => {
          controller.abort();
        };
      }

      const url =
        `https://api.mapbox.com/directions/v5/mapbox/driving/` +
        `${pickup.lng},${pickup.lat};${destination.lng},${destination.lat}` +
        `?geometries=geojson&overview=full&access_token=${encodeURIComponent(token)}`;

      fetch(url, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error(`Directions API error (${res.status})`);
          return res.json();
        })
        .then((json) => {
          const route = json?.routes?.[0];
          if (!route?.geometry?.coordinates?.length) {
            throw new Error('No driving route returned');
          }
          const geometry = route.geometry as GeoJSON.LineString;
          const metrics: RouteMetrics = {
            distanceKm: Math.max(0.5, Number((route.distance / 1000).toFixed(1))),
            durationMin: Math.max(1, Math.round(route.duration / 60)),
          };
          setCachedRoute(cacheKey, {
            geometry,
            metrics,
            cachedAt: Date.now(),
          });
          drawRoute(geometry, metrics);
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return;
          console.warn('[LiveMapView] Directions fallback to straight line:', err);
          drawRoute(
            {
              type: 'LineString',
              coordinates: [
                [pickup.lng, pickup.lat],
                [destination.lng, destination.lat],
              ],
            },
            null
          );
        });

      return () => {
        controller.abort();
      };
    }, [pickup?.lat, pickup?.lng, destination?.lat, destination?.lng, mapReady, token]);

    if (!token) {
      return (
        <div
          className="w-full h-full min-h-[340px] flex flex-col items-center justify-center p-6 text-center"
          style={{ background: '#0f172a' }}
        >
          <p className="text-sm font-extrabold text-white mb-1">Mapbox token missing</p>
          <p className="text-xs text-white/55 max-w-xs">
            Set <code className="text-yellow-400">VITE_MAPBOX_ACCESS_TOKEN</code> (or{' '}
            <code className="text-yellow-400">VITE_MAPBOX_TOKEN</code>) in your <code>.env</code> file to load the live Ashaiman map.
          </p>
        </div>
      );
    }

    return (
      <div
        ref={containerRef}
        className="w-full h-full min-h-[340px]"
        style={{ background: '#0f172a' }}
      />
    );
  }
);

LiveMapView.displayName = 'LiveMapView';
export default LiveMapView;
