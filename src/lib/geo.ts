import type { LngLat } from './types'

const R = 6371000

export function haversine(a: LngLat, b: LngLat): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function formatDistance(meters: number): string {
  if (!isFinite(meters)) return '—'
  const feet = meters * 3.28084
  if (feet < 1000) return `${Math.round(feet / 10) * 10} ft`
  const miles = meters / 1609.344
  if (miles < 10) return `${miles.toFixed(1)} mi`
  if (miles < 1000) return `${Math.round(miles)} mi`
  return `${Math.round(miles).toLocaleString()} mi`
}

export function formatDuration(seconds: number): string {
  if (!isFinite(seconds)) return '—'
  const mins = Math.round(seconds / 60)
  if (mins < 1) return '<1 min'
  if (mins < 60) return `${mins} min`
  const hrs = Math.floor(mins / 60)
  const rem = mins % 60
  if (hrs < 24) return rem ? `${hrs} hr ${rem} min` : `${hrs} hr`
  const days = Math.floor(hrs / 24)
  return `${days} day${days > 1 ? 's' : ''}`
}

export function formatCoords(lat: number, lng: number, precision = 5): string {
  return `${lat.toFixed(precision)}, ${lng.toFixed(precision)}`
}

export function toDMS(value: number, axis: 'lat' | 'lng'): string {
  const dir = axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W'
  const abs = Math.abs(value)
  const deg = Math.floor(abs)
  const minFloat = (abs - deg) * 60
  const min = Math.floor(minFloat)
  const sec = (minFloat - min) * 60
  return `${deg}°${String(min).padStart(2, '0')}′${sec.toFixed(1).padStart(4, '0')}″${dir}`
}

export function boundsOf(coords: LngLat[]): [number, number, number, number] | null {
  if (!coords.length) return null
  let west = coords[0].lng
  let east = coords[0].lng
  let south = coords[0].lat
  let north = coords[0].lat
  for (const c of coords) {
    west = Math.min(west, c.lng)
    east = Math.max(east, c.lng)
    south = Math.min(south, c.lat)
    north = Math.max(north, c.lat)
  }
  return [west, south, east, north]
}

/** Pull "lat, lng" style pairs out of free text. */
export function extractCoords(text: string): LngLat | null {
  const m = text.match(/(-?\d{1,3}\.\d{2,8})\s*[,;/ ]\s*(-?\d{1,3}\.\d{2,8})/)
  if (!m) return null
  const a = Number(m[1])
  const b = Number(m[2])
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { lat: a, lng: b }
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { lat: b, lng: a }
  return null
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function dedupePlaces<T extends { name: string; lng: number; lat: number }>(places: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const p of places) {
    const key = `${p.name.toLowerCase().trim()}|${p.lng.toFixed(3)}|${p.lat.toFixed(3)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out
}
