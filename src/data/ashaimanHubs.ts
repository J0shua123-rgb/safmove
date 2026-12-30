export interface AshaimanHub {
  id: string;
  label: string;
  emoji: string;
  lat: number;
  lng: number;
}

/** Ashaiman default map center in Mapbox [lng, lat] order */
export const ASHAIMAN_MAP_CENTER: [number, number] = [-0.0321, 5.6944];

/** Canonical Ashaiman transit hubs for exploration, quick pills, and routing */
export const ASHAIMAN_HUBS: readonly AshaimanHub[] = [
  { id: 'night_market', label: 'Night Market', emoji: '🌙', lat: 5.6983, lng: -0.0305 },
  { id: 'tulaku', label: 'Tulaku Junction', emoji: '🔀', lat: 5.7050, lng: -0.0210 },
  { id: 'official_town', label: 'Official Town', emoji: '🏛️', lat: 5.6940, lng: -0.0360 },
  { id: 'lebanon_zone_2', label: 'Lebanon Zone 2', emoji: '📍', lat: 5.7010, lng: -0.0420 },
  { id: 'zenu', label: 'Zenu', emoji: '🔄', lat: 5.6870, lng: -0.0270 },
  { id: 'ashaiman_overhead', label: 'Ashaiman Overhead', emoji: '🌉', lat: 5.7010, lng: -0.0180 },
  { id: 'roman_down', label: 'Roman Down', emoji: '🏘️', lat: 5.6968, lng: -0.0258 },
  { id: 'bethlehem', label: 'Bethlehem', emoji: '📍', lat: 5.7082, lng: -0.0245 },
  { id: 'tsui_bleo', label: 'Tsui Bleo', emoji: '🛣️', lat: 5.6915, lng: -0.0332 },
  { id: 'community_22', label: 'Community 22', emoji: '🏙️', lat: 5.6798, lng: -0.0155 },
  { id: 'afariwaa', label: 'Afariwaa', emoji: '📍', lat: 5.6890, lng: -0.0190 },
] as const;
