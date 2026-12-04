import type { LngLat, Place, RouteResult, RouteStep, StyleKey, TravelMode } from './types'

/**
 * Public Mapbox token. Configure with VITE_MAPBOX_TOKEN (see .env.example) or
 * paste one in Settings — it is stored in this browser only.
 */
export const DEFAULT_TOKEN = ((import.meta.env.VITE_MAPBOX_TOKEN as string | undefined) ?? '').trim()

const TOKEN_KEY = 'arenamaps.token'

export function getMapboxToken(): string {
  try {
    const stored = localStorage.getItem(TOKEN_KEY)
    if (stored && stored.trim().startsWith('pk.')) return stored.trim()
  } catch {
    /* ignore */
  }
  const env = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined
  return (env && env.trim()) || DEFAULT_TOKEN
}

export function setMapboxToken(token: string) {
  try {
    if (!token.trim()) localStorage.removeItem(TOKEN_KEY)
    else localStorage.setItem(TOKEN_KEY, token.trim())
  } catch {
    /* ignore */
  }
}

export const MAP_STYLES: Record<
  StyleKey,
  { label: string; url: string; dark: boolean; icon: string; swatch: string; fallbacks?: string[] }
> = {
  streets: {
    label: 'Streets',
    url: 'mapbox://styles/mapbox/streets-v12',
    dark: false,
    icon: '🛣️',
    swatch: 'linear-gradient(135deg,#eef3f7 0%,#dbe4ec 55%,#c6d6c4 100%)',
  },
  satellite: {
    label: 'Satellite',
    url: 'mapbox://styles/mapbox/satellite-streets-v12',
    dark: true,
    icon: '🛰️',
    swatch: 'linear-gradient(135deg,#1f3a26 0%,#41693c 38%,#7c8a58 62%,#2b4a63 100%)',
    // Satellite imagery comes from Mapbox's raster tileset, which is
    // occasionally rate-limited or retired for some accounts, so degrade to
    // the plain imagery style before giving up on the switch.
    fallbacks: ['mapbox://styles/mapbox/satellite-v9'],
  },
  outdoors: {
    label: 'Outdoors',
    url: 'mapbox://styles/mapbox/outdoors-v12',
    dark: false,
    icon: '⛰️',
    swatch: 'linear-gradient(135deg,#e6eed6 0%,#bfd0a8 55%,#8fa87c 100%)',
  },
  light: {
    label: 'Light',
    url: 'mapbox://styles/mapbox/light-v11',
    dark: false,
    icon: '☀️',
    swatch: 'linear-gradient(135deg,#fbfcfd 0%,#eceff3 55%,#dfe5ec 100%)',
  },
  dark: {
    label: 'Dark',
    url: 'mapbox://styles/mapbox/dark-v11',
    dark: true,
    icon: '🌙',
    swatch: 'linear-gradient(135deg,#1c2433 0%,#141a26 55%,#0d111a 100%)',
  },
  night: {
    label: 'Night drive',
    url: 'mapbox://styles/mapbox/navigation-night-v1',
    dark: true,
    icon: '🌃',
    swatch: 'linear-gradient(135deg,#101c38 0%,#1b2b4d 55%,#2d4270 100%)',
  },
}

/** Primary style URL plus any stand-ins to try if it fails to load. */
export function styleUrls(key: StyleKey): string[] {
  const style = MAP_STYLES[key]
  return [style.url, ...(style.fallbacks ?? [])]
}

export class MapboxError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'MapboxError'
    this.status = status
  }
}

async function mb<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = body?.message || body?.error || ''
    } catch {
      /* ignore */
    }
    throw new MapboxError(detail || `Mapbox request failed (${res.status})`, res.status)
  }
  return (await res.json()) as T
}

function tokenParam(): string {
  return `access_token=${encodeURIComponent(getMapboxToken())}`
}

function featureToPlace(feature: any, source: Place['source'] = 'search'): Place {
  const p = feature?.properties ?? {}
  const coords = p.coordinates ?? {}
  const lng = Number(coords.longitude ?? feature?.geometry?.coordinates?.[0])
  const lat = Number(coords.latitude ?? feature?.geometry?.coordinates?.[1])
  const address =
    p.full_address ||
    p.place_formatted ||
    [p.address, p.context?.place?.name, p.context?.region?.name].filter(Boolean).join(', ') ||
    'Address unavailable'
  const bbox: [number, number, number, number] | undefined = Array.isArray(p.bbox)
    ? [p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]]
    : Array.isArray(feature?.bbox)
      ? [feature.bbox[0], feature.bbox[1], feature.bbox[2], feature.bbox[3]]
      : undefined
  return {
    id: p.mapbox_id || feature?.id || `${lat.toFixed(5)},${lng.toFixed(5)}`,
    mapboxId: p.mapbox_id,
    name: p.name || p.name_preferred || 'Unnamed place',
    address,
    category: prettyCategory(p.poi_category?.[0] || p.feature_type),
    lng,
    lat,
    bbox,
    source,
  }
}

const CATEGORY_LABELS: Record<string, string> = {
  address: 'Address',
  street: 'Street',
  place: 'City',
  locality: 'Town',
  neighborhood: 'Neighborhood',
  region: 'Region',
  postcode: 'Postal code',
  country: 'Country',
  poi: 'Place',
  poi_category: 'Place',
  district: 'District',
}

export function prettyCategory(raw?: string): string | undefined {
  if (!raw) return undefined
  const mapped = CATEGORY_LABELS[raw] ?? raw
  return mapped
    .replace(/^poi_category_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export interface SuggestionItem {
  id: string
  name: string
  placeFormatted: string
  featureType?: string
  category?: string
}

const SESSION_KEY = 'arenamaps.session'
function sessionToken(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY)
    if (existing) return existing
    const next = crypto.randomUUID()
    sessionStorage.setItem(SESSION_KEY, next)
    return next
  } catch {
    return `session-${Date.now()}`
  }
}

export async function suggestPlaces(
  query: string,
  proximity?: LngLat,
  signal?: AbortSignal,
): Promise<SuggestionItem[]> {
  if (!query.trim()) return []
  const params = new URLSearchParams({
    q: query,
    session_token: sessionToken(),
    limit: '8',
    language: 'en',
  })
  if (proximity) params.set('proximity', `${proximity.lng},${proximity.lat}`)
  try {
    const data = await mb<any>(
      `https://api.mapbox.com/search/searchbox/v1/suggest?${params}&${tokenParam()}`,
      signal,
    )
    const raw = Array.isArray(data.suggestions) ? data.suggestions : []
    if (!raw.length && Array.isArray(data.features)) {
      return data.features.map((feature: any) => {
        const place = featureToPlace(feature, 'search')
        return {
          id: place.mapboxId || place.id,
          name: place.name,
          placeFormatted: place.address,
          featureType: place.category,
          category: place.category,
        }
      })
    }
    return raw.map((s: any) => ({
      id: s.mapbox_id,
      name: s.name,
      placeFormatted: s.place_formatted || s.full_address || '',
      featureType: s.feature_type,
      category: prettyCategory(s.poi_category?.[0] || s.feature_type),
    }))
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    // Fall back to the geocoding API when Search Box is not enabled on the token.
    const places = await forwardGeocode(query, proximity, signal)
    return places.map((p) => ({
      id: p.mapboxId || p.id,
      name: p.name,
      placeFormatted: p.address,
      featureType: p.category,
      category: p.category,
    }))
  }
}

export async function retrievePlace(
  mapboxId: string,
  fallbackName: string,
  proximity?: LngLat,
  signal?: AbortSignal,
): Promise<Place> {
  try {
    const data = await mb<any>(
      `https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(mapboxId)}?session_token=${sessionToken()}&${tokenParam()}`,
      signal,
    )
    const feature = data.features?.[0]
    if (feature) return featureToPlace(feature, 'search')
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
  }
  const results = await forwardGeocode(fallbackName, proximity, signal)
  if (results[0]) return results[0]
  throw new MapboxError('Could not load that place.')
}

/**
 * POI-aware search: Search Box /forward finds businesses and categories, which
 * plain geocoding cannot. Falls back to geocoding if Search Box is unavailable.
 */
export async function searchPlaces(
  query: string,
  proximity?: LngLat,
  signal?: AbortSignal,
  limit = 10,
): Promise<Place[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit), language: 'en' })
  if (proximity) params.set('proximity', `${proximity.lng},${proximity.lat}`)
  try {
    const data = await mb<any>(
      `https://api.mapbox.com/search/searchbox/v1/forward?${params}&${tokenParam()}`,
      signal,
    )
    const places = (data.features ?? [])
      .map((f: any) => featureToPlace(f, 'search'))
      .filter((p: Place) => isFinite(p.lat) && isFinite(p.lng))
    if (places.length) return places
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
  }
  return forwardGeocode(query, proximity, signal, limit)
}

export async function forwardGeocode(
  query: string,
  proximity?: LngLat,
  signal?: AbortSignal,
  limit = 6,
): Promise<Place[]> {
  const params = new URLSearchParams({ q: query, limit: String(limit), language: 'en' })
  if (proximity) params.set('proximity', `${proximity.lng},${proximity.lat}`)
  const data = await mb<any>(
    `https://api.mapbox.com/search/geocode/v6/forward?${params}&${tokenParam()}`,
    signal,
  )
  return (data.features ?? [])
    .map((f: any) => featureToPlace(f, 'search'))
    .filter((p: Place) => isFinite(p.lat) && isFinite(p.lng))
}

export async function reverseGeocode(
  lng: number,
  lat: number,
  signal?: AbortSignal,
): Promise<Place | null> {
  const params = new URLSearchParams({
    longitude: String(lng),
    latitude: String(lat),
    language: 'en',
    limit: '1',
  })
  try {
    const data = await mb<any>(
      `https://api.mapbox.com/search/geocode/v6/reverse?${params}&${tokenParam()}`,
      signal,
    )
    const feature = data.features?.[0]
    if (!feature) {
      return {
        id: `coord-${lat}-${lng}`,
        name: 'Dropped pin',
        address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        lng,
        lat,
        source: 'reverse',
      }
    }
    const place = featureToPlace(feature, 'reverse')
    return place
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    return {
      id: `coord-${lat}-${lng}`,
      name: 'Dropped pin',
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lng,
      lat,
      source: 'reverse',
    }
  }
}

export interface CategoryDef {
  id: string
  label: string
  emoji: string
  query?: string
}

export const EXPLORE_CATEGORIES: CategoryDef[] = [
  { id: 'restaurant', label: 'Restaurants', emoji: '🍽️', query: 'restaurants' },
  { id: 'cafe', label: 'Coffee', emoji: '☕', query: 'coffee shops' },
  { id: 'bar', label: 'Bars', emoji: '🍸', query: 'bars' },
  { id: 'hotel', label: 'Hotels', emoji: '🛏️', query: 'hotels' },
  { id: 'grocery', label: 'Groceries', emoji: '🛒', query: 'grocery stores' },
  { id: 'park', label: 'Parks', emoji: '🌳', query: 'parks' },
  { id: 'museum', label: 'Museums', emoji: '🏛️', query: 'museums' },
  { id: 'gas_station', label: 'Gas', emoji: '⛽', query: 'gas stations' },
  { id: 'pharmacy', label: 'Pharmacy', emoji: '💊', query: 'pharmacies' },
  { id: 'atm', label: 'ATMs', emoji: '💵', query: 'atms' },
]

export async function searchCategory(
  categoryId: string,
  center: LngLat,
  signal?: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams({
    proximity: `${center.lng},${center.lat}`,
    limit: '12',
    language: 'en',
  })
  try {
    const data = await mb<any>(
      `https://api.mapbox.com/search/searchbox/v1/category/${encodeURIComponent(categoryId)}?${params}&${tokenParam()}`,
      signal,
    )
    return (data.features ?? [])
      .map((f: any) => featureToPlace(f, 'category'))
      .filter((p: Place) => isFinite(p.lat) && isFinite(p.lng))
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    const label = EXPLORE_CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId
    const results = await forwardGeocode(`${label} near me`, center, signal, 10)
    return results.map((p) => ({ ...p, source: 'category' as const }))
  }
}

const PROFILE: Record<TravelMode, string> = {
  driving: 'driving',
  walking: 'walking',
  cycling: 'cycling',
}

export async function getDirections(
  from: LngLat,
  to: LngLat,
  mode: TravelMode,
  signal?: AbortSignal,
): Promise<RouteResult> {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`
  const params = new URLSearchParams({
    geometries: 'geojson',
    overview: 'full',
    steps: 'true',
    alternatives: 'true',
    language: 'en',
    continue_straight: 'false',
  })
  const data = await mb<any>(
    `https://api.mapbox.com/directions/v5/mapbox/${PROFILE[mode]}/${coords}?${params}&${tokenParam()}`,
    signal,
  )
  const routes = data.routes ?? []
  if (!routes.length) throw new MapboxError('No route found between those points.')
  const main = routes[0]
  const steps: RouteStep[] = (main.legs?.[0]?.steps ?? []).map((s: any) => ({
    instruction: s.maneuver?.instruction ?? 'Continue',
    distance: s.distance ?? 0,
    duration: s.duration ?? 0,
    maneuver: s.maneuver?.type ?? 'continue',
    modifier: s.maneuver?.modifier,
  }))
  return {
    distance: main.distance,
    duration: main.duration,
    geometry: main.geometry as RouteResult['geometry'],
    steps,
    mode,
    alternatives: routes.slice(1, 3).map((r: any) => ({
      distance: r.distance,
      duration: r.duration,
      geometry: r.geometry as RouteResult['geometry'],
    })),
  }
}

export const MANEUVER_ICON: Record<string, string> = {
  'turn': '↱',
  'turn right': '↱',
  'turn left': '↰',
  'sharp right': '⤵',
  'sharp left': '⤴',
  'slight right': '↗',
  'slight left': '↖',
  'uturn': '↺',
  'straight': '↑',
  'depart': '◉',
  'arrive': '⚑',
  'merge': '⇥',
  'fork': '⤳',
  'roundabout': '⟳',
  'rotary': '⟳',
  'continue': '↑',
  'new name': '↑',
  'end of road': '⤵',
  'on ramp': '↗',
  'off ramp': '↘',
  'ramp': '↗',
  'exit': '↘',
}

export function maneuverIcon(type?: string, modifier?: string): string {
  if (type === 'turn' && modifier) return MANEUVER_ICON[`turn ${modifier.includes('left') ? 'left' : 'right'}`] ?? '↱'
  return MANEUVER_ICON[type ?? ''] ?? '↑'
}
