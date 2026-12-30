export interface ResolvedLocation {
  id: string;
  name: string;
  fullAddress: string;
  lng: number;
  lat: number;
}

export interface LocationSuggestion {
  id: string;
  name: string;
  fullAddress: string;
  lng?: number;
  lat?: number;
  mapboxId?: string;
  emoji?: string;
  source: 'hub' | 'mapbox';
}

const ASHAIMAN_PROXIMITY = '-0.0321,5.6944'; // lng,lat
const ASHAIMAN_BBOX = '-0.08,5.65,0.03,5.74'; // minLng,minLat,maxLng,maxLat
const COUNTRY = 'GH';
const LIMIT = '5';

const getMapboxToken = (): string =>
  (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined) ||
  (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN as string | undefined) ||
  '';

export function createSearchSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function searchGeocodingV6Fallback(
  query: string,
  token: string,
  signal?: AbortSignal
): Promise<LocationSuggestion[]> {
  const params = new URLSearchParams({
    q: query,
    country: COUNTRY,
    proximity: ASHAIMAN_PROXIMITY,
    bbox: ASHAIMAN_BBOX,
    limit: LIMIT,
    access_token: token,
  });

  const res = await fetch(
    `https://api.mapbox.com/search/geocode/v6/forward?${params.toString()}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`Geocoding v6 error (${res.status})`);
  }

  const json = await res.json();
  const features = Array.isArray(json?.features) ? json.features : [];

  return features
    .map((f: any): LocationSuggestion | null => {
      const coords = f?.geometry?.coordinates;
      const lng = Array.isArray(coords) ? Number(coords[0]) : NaN;
      const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
      const name = f?.properties?.name || f?.properties?.full_address || query;
      const fullAddress =
        f?.properties?.full_address ||
        f?.properties?.place_formatted ||
        name;
      return {
        id: String(f?.id || `v6-${lng}-${lat}`),
        name,
        fullAddress,
        lng,
        lat,
        source: 'mapbox',
      };
    })
    .filter((item: LocationSuggestion | null): item is LocationSuggestion => item !== null);
}

/**
 * Search places near Ashaiman / Greater Accra using Mapbox Search Box API (/suggest),
 * falling back seamlessly to Geocoding v6 (/forward) if unavailable or empty.
 */
export async function searchMapboxSuggestions(
  query: string,
  sessionToken: string,
  signal?: AbortSignal
): Promise<LocationSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const token = getMapboxToken();
  if (!token) return [];

  try {
    const params = new URLSearchParams({
      q: trimmed,
      country: COUNTRY,
      proximity: ASHAIMAN_PROXIMITY,
      bbox: ASHAIMAN_BBOX,
      limit: LIMIT,
      session_token: sessionToken,
      access_token: token,
    });

    const res = await fetch(
      `https://api.mapbox.com/search/searchbox/v1/suggest?${params.toString()}`,
      { signal }
    );
    if (!res.ok) {
      throw new Error(`Search Box suggest error (${res.status})`);
    }

    const json = await res.json();
    const suggestions = Array.isArray(json?.suggestions) ? json.suggestions : [];

    if (suggestions.length > 0) {
      return suggestions.slice(0, 5).map((s: any) => ({
        id: String(s.mapbox_id || s.name),
        mapboxId: s.mapbox_id,
        name: s.name || s.full_address || trimmed,
        fullAddress: s.full_address || s.place_formatted || s.name || trimmed,
        source: 'mapbox' as const,
      }));
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    console.warn('[mapboxSearch] Search Box suggest failed, using Geocoding v6 fallback:', err);
  }

  return searchGeocodingV6Fallback(trimmed, token, signal);
}

/**
 * Resolve exact coordinates for a selected suggestion.
 * Returns immediately for Ashaiman Hubs or Geocoding v6 items that already include lng/lat.
 */
export async function retrieveMapboxLocation(
  suggestion: LocationSuggestion,
  sessionToken: string
): Promise<ResolvedLocation | null> {
  if (
    typeof suggestion.lng === 'number' &&
    Number.isFinite(suggestion.lng) &&
    typeof suggestion.lat === 'number' &&
    Number.isFinite(suggestion.lat)
  ) {
    return {
      id: suggestion.id,
      name: suggestion.name,
      fullAddress: suggestion.fullAddress,
      lng: suggestion.lng,
      lat: suggestion.lat,
    };
  }

  const token = getMapboxToken();
  if (!token || !suggestion.mapboxId) return null;

  try {
    const params = new URLSearchParams({
      session_token: sessionToken,
      access_token: token,
    });
    const res = await fetch(
      `https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(suggestion.mapboxId)}?${params.toString()}`
    );
    if (!res.ok) {
      throw new Error(`Search Box retrieve error (${res.status})`);
    }
    const json = await res.json();
    const feature = json?.features?.[0];
    const coords = feature?.geometry?.coordinates;
    const lng = Array.isArray(coords) ? Number(coords[0]) : NaN;
    const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

    return {
      id: suggestion.id,
      name: feature?.properties?.name || suggestion.name,
      fullAddress:
        feature?.properties?.full_address ||
        feature?.properties?.place_formatted ||
        suggestion.fullAddress,
      lng,
      lat,
    };
  } catch (err) {
    console.warn('[mapboxSearch] Retrieve failed:', err);
    return null;
  }
}
