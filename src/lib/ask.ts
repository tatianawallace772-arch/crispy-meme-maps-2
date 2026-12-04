import { DEFAULT_ASK_URL } from '../../server/askCore'
import type { AskMapAction, AskPlace, ChatMessage, LngLat, TravelMode } from './types'

export const ASK_BASE_URL =
  (import.meta.env.VITE_ASK_BASE_URL as string | undefined)?.trim() || DEFAULT_ASK_URL

const TRANSPORT_KEY = 'arenamaps.ask.transport'
const URL_KEY = 'arenamaps.ask.url'
const WIDGET_KEY = 'arenamaps.ask.widget'

/**
 * The hosted Ask AI widget page. Dappier does not publish a JSON chat endpoint
 * for widgets, so this URL is rendered in an iframe rather than called with
 * fetch().
 */
export const ASK_WIDGET_URL =
  ((import.meta as any).env?.VITE_ASK_WIDGET_URL as string | undefined)?.trim() || DEFAULT_ASK_URL

/** Accepts `host/path`, `https://host/path`; returns '' when unusable. */
export function normaliseWidgetUrl(raw: string): string {
  const value = (raw || '').trim()
  if (!value) return ''
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    return url.toString()
  } catch {
    return ''
  }
}

export function getAskWidgetUrl(): string {
  try {
    const stored = localStorage.getItem(WIDGET_KEY)
    if (stored && normaliseWidgetUrl(stored)) return stored.trim()
  } catch {
    /* ignore */
  }
  return ASK_WIDGET_URL
}

export function setAskWidgetUrl(url: string) {
  try {
    const value = url.trim()
    if (!value) localStorage.removeItem(WIDGET_KEY)
    else localStorage.setItem(WIDGET_KEY, value)
  } catch {
    /* ignore */
  }
}

export function getAskUrl(): string {
  try {
    const stored = localStorage.getItem(URL_KEY)
    if (stored && /^https?:\/\//.test(stored.trim())) return stored.trim()
  } catch {
    /* ignore */
  }
  return ASK_BASE_URL
}

export function setAskUrl(url: string) {
  try {
    if (!url.trim()) localStorage.removeItem(URL_KEY)
    else localStorage.setItem(URL_KEY, url.trim())
  } catch {
    /* ignore */
  }
}

export interface AskCallResult {
  answer: string
  transport: 'proxy' | 'direct'
  detail?: string
}

export class AskError extends Error {
  detail?: string
  constructor(message: string, detail?: string) {
    super(message)
    this.name = 'AskError'
    this.detail = detail
  }
}

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number, outer?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  const onAbort = () => controller.abort()
  outer?.addEventListener('abort', onAbort)
  try {
    return await fn(controller.signal)
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', onAbort)
  }
}

function buildPayload(query: string, history: ChatMessage[], context: Record<string, unknown>) {
  const turns = history
    .filter((m) => !m.error && !m.pending && m.text.trim())
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.text.slice(0, 2000) }))
  return { query, history: turns, context }
}

async function postJson<T>(url: string, payload: unknown, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { answer: text }
  }
  if (!res.ok) {
    throw new AskError(data?.error || `Request failed (${res.status})`, data?.detail)
  }
  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
    throw new AskError('Ask Maps returned an empty answer.', typeof data === 'object' ? JSON.stringify(data).slice(0, 200) : undefined)
  }
  return data as T
}

/**
 * Calls Ask Maps, preferring the same-origin proxy (no CORS, hides the upstream
 * URL shape) and falling back to a direct browser call.
 */
export async function askMaps(
  query: string,
  history: ChatMessage[],
  context: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<AskCallResult> {
  const payload = buildPayload(query, history, context)
  const preferred = (() => {
    try {
      return localStorage.getItem(TRANSPORT_KEY)
    } catch {
      return null
    }
  })()

  const tryProxy = async (): Promise<AskCallResult> => {
    const data = await withTimeout(
      (sig) => postJson<{ answer: string; transport?: string }>('/api/ask', payload, sig),
      60_000,
      signal,
    )
    return { answer: data.answer, transport: 'proxy' }
  }

  const tryDirect = async (): Promise<AskCallResult> => {
    const data = await withTimeout(
      (sig) => postJson<{ answer: string; transport?: string }>(getAskUrl(), payload, sig),
      60_000,
      signal,
    )
    return { answer: data.answer, transport: 'direct' }
  }

  const order: ('proxy' | 'direct')[] = preferred === 'direct' ? ['direct', 'proxy'] : ['proxy', 'direct']
  const errors: string[] = []
  for (const mode of order) {
    try {
      const result = mode === 'proxy' ? await tryProxy() : await tryDirect()
      try {
        localStorage.setItem(TRANSPORT_KEY, result.transport)
      } catch {
        /* ignore */
      }
      return result
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) throw err
      const message = (err as Error).message || 'Unknown error'
      errors.push(`${mode}: ${message}`)
    }
  }
  throw new AskError(
    'Ask Maps is unreachable right now.',
    'Tried the server proxy and a direct browser request. The workflow endpoint may be offline or blocking this origin.',
  )
}

/* ------------------------------------------------------------------ */
/* Answer → map intent                                                 */
/* ------------------------------------------------------------------ */

export interface ParsedAnswer {
  text: string
  action: AskMapAction
  places: AskPlace[]
}

interface RawAction {
  say?: string
  center?: unknown
  zoom?: unknown
  places?: unknown
  route?: unknown
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function toLngLat(value: unknown): LngLat | undefined {
  if (Array.isArray(value) && value.length >= 2) {
    const [a, b] = value.map(Number)
    if (Number.isFinite(a) && Number.isFinite(b)) {
      if (Math.abs(a) <= 180 && Math.abs(b) <= 90) return { lng: a, lat: b }
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { lat: a, lng: b }
    }
    return undefined
  }
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    const lng = Number(o.lng ?? o.lon ?? o.longitude)
    const lat = Number(o.lat ?? o.latitude)
    if (Number.isFinite(lng) && Number.isFinite(lat)) return { lng, lat }
  }
  return undefined
}

function toPlaces(value: unknown): AskPlace[] {
  if (!Array.isArray(value)) return []
  const out: AskPlace[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, any>
    const coords = toLngLat(o)
    if (!coords) continue
    const name = String(o.name ?? o.title ?? o.label ?? 'Place').slice(0, 120)
    out.push({
      name,
      address: o.address || o.place_formatted || o.description,
      note: o.note || o.reason || o.summary,
      lng: coords.lng,
      lat: coords.lat,
    })
  }
  return out
}

function normaliseAction(raw: RawAction | null): AskMapAction {
  if (!raw) return {}
  const action: AskMapAction = {}
  const center = toLngLat(raw.center)
  if (center) action.center = center
  if (isFiniteNumber(raw.zoom)) action.zoom = Math.max(2, Math.min(19, raw.zoom))
  const places = toPlaces(raw.places)
  if (places.length) {
    action.places = places
    if (!action.center) {
      action.center = { lng: places[0].lng, lat: places[0].lat }
    }
  }
  if (raw.route && typeof raw.route === 'object') {
    const r = raw.route as Record<string, unknown>
    const from = typeof r.from === 'string' ? r.from : ''
    const to = typeof r.to === 'string' ? r.to : ''
    const mode = (['driving', 'walking', 'cycling'] as TravelMode[]).includes(r.mode as TravelMode)
      ? (r.mode as TravelMode)
      : 'driving'
    if (from && to) action.route = { from, to, mode }
  }
  return action
}

const JSON_BLOCK = /```(?:json|geojson|map)?\s*([\s\S]*?)```/gi
const DIRECTIVE = /\[\[(?:map|arena|places?)\s*:\s*([\s\S]*?)\]\]/gi

export function parseAskAnswer(rawAnswer: string): ParsedAnswer {
  const directiveActions: RawAction[] = []
  let text = rawAnswer.trim()

  // Inline [[map: {...}]] directives
  text = text.replace(DIRECTIVE, (_match, body: string) => {
    try {
      directiveActions.push(JSON.parse(body))
    } catch {
      /* ignore malformed */
    }
    return ''
  })

  // Fenced JSON blocks that describe map state
  text = text.replace(JSON_BLOCK, (_match, body: string) => {
    const trimmed = body.trim()
    if (!/^[{[]/.test(trimmed)) return _match
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const candidate = parsed as RawAction
        if (candidate.say && typeof candidate.say === 'string') {
          directiveActions.push(candidate)
          return candidate.say
        }
        if (candidate.places || candidate.center || candidate.route) {
          directiveActions.push(candidate)
          return ''
        }
      }
      if (Array.isArray(parsed)) {
        const places = toPlaces(parsed)
        if (places.length) {
          directiveActions.push({ places })
          return ''
        }
      }
    } catch {
      /* not JSON, keep the block */
    }
    return _match
  })

  // A raw JSON object as the whole answer
  const bare = text.trim()
  if (/^[[{]/.test(bare) && bare.length > 2) {
    try {
      const parsed = JSON.parse(bare)
      if (parsed && typeof parsed === 'object') {
        const candidate = parsed as RawAction
        if (candidate.say) text = String(candidate.say)
        else if (candidate.places || candidate.center || candidate.route) text = ''
        directiveActions.push(candidate)
      }
    } catch {
      /* plain text */
    }
  }

  const action = normaliseAction(directiveActions[0] ?? null)
  for (const extra of directiveActions.slice(1)) {
    const next = normaliseAction(extra)
    if (next.places?.length) action.places = [...(action.places ?? []), ...next.places]
    if (next.route && !action.route) action.route = next.route
  }

  text = text.replace(/\n{3,}/g, '\n\n').trim()
  return { text: text || rawAnswer.trim(), action, places: action.places ?? [] }
}

const NAME_NOISE = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'it',
  'is',
  'are',
  'here',
  'there',
  'this',
  'that',
  'you',
  'your',
  'we',
  'they',
  'best',
  'good',
  'great',
  'near',
  'around',
  'downtown',
  'today',
  'tonight',
  'note',
  'tip',
  'pro',
  'yes',
  'no',
  'map',
  'place',
  'places',
  'option',
  'address',
  'hours',
])

/** Heuristic extraction of place-looking names from a plain-text answer. */
export function extractCandidatePlaceNames(text: string, limit = 4): string[] {
  const found: string[] = []
  const push = (value: string) => {
    const name = value
      .replace(/[*_`#]/g, '')
      .replace(/^[\s:\-–—>]+/, '')
      .replace(/[\s,.;:!?]+$/, '')
      .trim()
    if (name.length < 3 || name.length > 72) return
    if (!/[a-zA-Z]/.test(name)) return
    if (name.split(/\s+/).length > 9) return
    if (NAME_NOISE.has(name.toLowerCase())) return
    if (!found.some((f) => f.toLowerCase() === name.toLowerCase())) found.push(name)
  }

  // Bold names: **Joe's Diner**
  for (const m of text.matchAll(/\*\*([^*\n]{3,72})\*\*/g)) push(m[1])

  // Quoted names: "Coolidge Park"
  for (const m of text.matchAll(/["“]([A-Z][^"”\n]{2,70})["”]/g)) push(m[1])

  // List items: 1. Name — note / - Name: note
  for (const m of text.matchAll(/^\s*(?:[-*•]|\d+[.)])\s+(.{3,90})$/gm)) {
    const line = m[1]
    const short = line.split(/\s+[—–-]\s+|\s*:\s*/)[0]
    push(short)
  }

  // Capitalised multi-word proper nouns in running text
  const capitals = text.match(/\b([A-Z][a-zA-Z'’&.-]+(?:\s+(?:of|the|and|&|de|la|del|on|at)\s+)?(?:[A-Z][a-zA-Z'’&.-]+\s*){0,4})/g) ?? []
  for (const c of capitals) {
    const trimmed = c.trim()
    if (trimmed.split(/\s+/).length <= 4) push(trimmed)
    if (found.length >= limit * 4) break
  }

  return found.slice(0, limit * 3)
}

export function looksLikeRouteQuestion(query: string): boolean {
  return /\b(from|to|route|directions?|drive|walk|bike|transit|how do i get)\b/i.test(query)
}
