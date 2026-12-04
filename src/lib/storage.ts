import type { MapViewState, Place, RecentSearch, SavedPlace } from './types'

const KEYS = {
  saved: 'arenamaps.saved',
  recents: 'arenamaps.recents',
  theme: 'arenamaps.theme',
  style: 'arenamaps.style',
  view: 'arenamaps.view',
  askHistory: 'arenamaps.ask.history',
} as const

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* quota or privacy mode */
  }
}

export function loadSaved(): SavedPlace[] {
  const value = read<SavedPlace[]>(KEYS.saved, [])
  return Array.isArray(value) ? value.filter((p) => p && typeof p.lat === 'number') : []
}

export function persistSaved(places: SavedPlace[]) {
  write(KEYS.saved, places.slice(0, 100))
}

export function loadRecents(): RecentSearch[] {
  const value = read<RecentSearch[]>(KEYS.recents, [])
  return Array.isArray(value) ? value.filter((r) => r && typeof r.query === 'string') : []
}

export function pushRecent(query: string, place?: Place): RecentSearch[] {
  const trimmed = query.trim()
  if (!trimmed) return loadRecents()
  const next = [
    { query: trimmed, at: Date.now(), place },
    ...loadRecents().filter((r) => r.query.toLowerCase() !== trimmed.toLowerCase()),
  ].slice(0, 12)
  write(KEYS.recents, next)
  return next
}

export function clearRecents(): RecentSearch[] {
  write(KEYS.recents, [])
  return []
}

export function loadTheme(): 'light' | 'dark' {
  const stored = read<string>(KEYS.theme, '')
  if (stored === 'light' || stored === 'dark') return stored
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function persistTheme(theme: 'light' | 'dark') {
  write(KEYS.theme, theme)
}

export function loadStyle(): string | null {
  return read<string | null>(KEYS.style, null)
}

export function persistStyle(style: string) {
  write(KEYS.style, style)
}

export function loadView(): MapViewState | null {
  const view = read<MapViewState | null>(KEYS.view, null)
  if (!view || typeof view.lng !== 'number' || typeof view.lat !== 'number') return null
  return view
}

export function persistView(view: MapViewState) {
  write(KEYS.view, view)
}

export function loadAskHistory(): unknown[] {
  const value = read<unknown[]>(KEYS.askHistory, [])
  return Array.isArray(value) ? value.slice(-40) : []
}

export function persistAskHistory(history: unknown[]) {
  write(KEYS.askHistory, history.slice(-40))
}
