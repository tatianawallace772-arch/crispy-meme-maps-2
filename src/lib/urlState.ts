import type { MapViewState, StyleKey } from './types'

export interface UrlState {
  view: MapViewState
  style?: StyleKey
  place?: { lng: number; lat: number; name: string; address?: string }
  query?: string
}

function parseNum(value: string | null, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function readUrlState(): Partial<UrlState> {
  const hash = window.location.hash.replace(/^#/, '')
  if (!hash) return {}
  const params = new URLSearchParams(hash)
  const out: Partial<UrlState> = {}

  const ll = params.get('ll')
  if (ll) {
    const [lng, lat] = ll.split(',').map(Number)
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      const z = parseNum(params.get('z'), 12)
      out.view = {
        lng,
        lat,
        zoom: Math.max(1, Math.min(22, z)),
        bearing: parseNum(params.get('b'), 0),
        pitch: parseNum(params.get('p'), 0),
      }
    }
  }
  const style = params.get('s')
  if (style) out.style = style as StyleKey
  const q = params.get('q')
  if (q) out.query = q
  const pin = params.get('pin')
  if (pin) {
    const [lng, lat] = pin.split(',').map(Number)
    const name = params.get('pn') || 'Shared location'
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      out.place = { lng, lat, name, address: params.get('pa') || undefined }
    }
  }
  return out
}

let timer: number | undefined

export function writeUrlState(state: UrlState, immediate = false) {
  const apply = () => {
    const params = new URLSearchParams()
    params.set('ll', `${state.view.lng.toFixed(5)},${state.view.lat.toFixed(5)}`)
    params.set('z', state.view.zoom.toFixed(2))
    if (Math.abs(state.view.bearing) > 0.5) params.set('b', state.view.bearing.toFixed(0))
    if (Math.abs(state.view.pitch) > 0.5) params.set('p', state.view.pitch.toFixed(0))
    if (state.style) params.set('s', state.style)
    if (state.query) params.set('q', state.query)
    if (state.place) {
      params.set('pin', `${state.place.lng.toFixed(5)},${state.place.lat.toFixed(5)}`)
      params.set('pn', state.place.name.slice(0, 80))
      if (state.place.address) params.set('pa', state.place.address.slice(0, 160))
    }
    const next = `#${params.toString()}`
    if (window.location.hash !== next) {
      window.history.replaceState(null, '', next)
    }
  }
  if (immediate) {
    apply()
    return
  }
  window.clearTimeout(timer)
  timer = window.setTimeout(apply, 350)
}

export function shareUrl(state: UrlState): string {
  const url = new URL(window.location.href)
  url.hash = ''
  writeUrlState(state, true)
  url.hash = window.location.hash
  return url.toString()
}
