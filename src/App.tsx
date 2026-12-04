import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapCanvas, { type MapApi, type MapFocus, type MapMarker } from './components/MapCanvas'
import SearchPanel, { type PanelTab } from './components/SearchPanel'
import PlaceDetails from './components/PlaceDetails'
import DirectionsPanel from './components/DirectionsPanel'
import AskPanel from './components/AskPanel'
import MapControls from './components/MapControls'
import ToastStack, { type Toast } from './components/Toasts'
import SettingsModal, { TokenGate } from './components/SettingsModal'
import {
  MAP_STYLES,
  getMapboxToken,
  setMapboxToken,
  forwardGeocode,
  getDirections,
  retrievePlace,
  reverseGeocode,
  searchCategory,
  searchPlaces,
  type SuggestionItem,
} from './lib/mapbox'
import {
  clearRecents,
  loadRecents,
  loadSaved,
  loadStyle,
  loadTheme,
  loadView,
  persistSaved,
  persistTheme,
  persistStyle,
  persistView,
  pushRecent,
} from './lib/storage'
import { readUrlState, shareUrl, writeUrlState } from './lib/urlState'
import { askMaps, extractCandidatePlaceNames, parseAskAnswer } from './lib/ask'
import { boundsOf, formatCoords, haversine } from './lib/geo'
import type {
  AskPlace,
  ChatMessage,
  LngLat,
  MapViewState,
  Place,
  RouteResult,
  SavedPlace,
  StyleKey,
  TravelMode,
} from './lib/types'
import { MenuIcon, SparkleIcon, SpinnerIcon, WarningIcon } from './components/Icons'

const HOME: MapViewState = { lng: -85.3097, lat: 35.0456, zoom: 12.2, bearing: 0, pitch: 0 }

const isStyleKey = (value: unknown): value is StyleKey =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(MAP_STYLES, value)

const boot = (() => {
  const url = readUrlState()
  const storedStyle = loadStyle()
  const styleKey: StyleKey = isStyleKey(url.style)
    ? url.style
    : isStyleKey(storedStyle)
      ? storedStyle
      : 'streets'
  const view = url.view ?? loadView() ?? HOME
  return { url, styleKey, view }
})()

function sharedPlaceFromUrl(): Place | null {
  const pin = boot.url.place
  if (!pin) return null
  return {
    id: `shared-${pin.lat.toFixed(5)}-${pin.lng.toFixed(5)}`,
    name: pin.name,
    address: pin.address ?? formatCoords(pin.lat, pin.lng),
    lng: pin.lng,
    lat: pin.lat,
    source: 'coordinate',
  }
}

interface DirectionState {
  from: Place | null
  to: Place | null
  mode: TravelMode
  route: RouteResult | null
  altIndex: number
  loading: boolean
  error: string | null
}

const emptyDirections: DirectionState = {
  from: null,
  to: null,
  mode: 'driving',
  route: null,
  altIndex: 0,
  loading: false,
  error: null,
}

export default function App() {
  const initialPlace = useMemo(sharedPlaceFromUrl, [])

  const [view, setView] = useState<MapViewState>(boot.view)
  const [styleKey, setStyleKey] = useState<StyleKey>(boot.styleKey)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme())
  const prevTheme = useRef(theme)
  const [threeD, setThreeD] = useState(false)
  const [panel, setPanel] = useState<'search' | 'directions'>('search')
  const [tab, setTab] = useState<PanelTab>('explore')

  const [query, setQuery] = useState(boot.url.query ?? '')
  const [searchedTerm, setSearchedTerm] = useState(boot.url.query ?? '')
  const [results, setResults] = useState<Place[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<Place | null>(initialPlace)
  const [hoverId, setHoverId] = useState<string | null>(null)

  const [recents, setRecents] = useState(() => loadRecents())
  const [saved, setSaved] = useState<SavedPlace[]>(() => loadSaved())

  const [dir, setDir] = useState<DirectionState>(emptyDirections)
  const [routeNonce, setRouteNonce] = useState(0)

  const [askOpen, setAskOpen] = useState(false)
  const [askDraft, setAskDraft] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [askPending, setAskPending] = useState(false)
  const [askStatus, setAskStatus] = useState<string | null>(null)
  const [askPlaces, setAskPlaces] = useState<AskPlace[]>([])

  const [userLocation, setUserLocation] = useState<LngLat | null>(null)
  const [locating, setLocating] = useState(false)

  const [focus, setFocus] = useState<MapFocus | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [needsToken, setNeedsToken] = useState(() => !getMapboxToken())
  const [toasts, setToasts] = useState<Toast[]>([])
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 880)
  const [mobileOpen, setMobileOpen] = useState(false)

  const mapApi = useRef<MapApi | null>(null)
  const viewRef = useRef<MapViewState>(boot.view)
  const lastLiveUpdate = useRef(0)
  const askAbort = useRef<AbortController | null>(null)
  const bootSearched = useRef(false)
  const lastMapError = useRef<string | null>(null)

  const pushToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }])
  }, [])
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const center = useMemo<LngLat>(
    () => ({ lng: Math.round(view.lng * 1000) / 1000, lat: Math.round(view.lat * 1000) / 1000 }),
    [view.lng, view.lat],
  )

  const padding = useMemo(
    () =>
      isMobile
        ? { top: 76, right: 28, bottom: mobileOpen ? 300 : 140, left: 28 }
        : { top: 84, right: 100, bottom: 88, left: 456 },
    [isMobile, mobileOpen],
  )

  /* --------------------------------- theme -------------------------------- */

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.body.classList.toggle('dark', theme === 'dark')
    persistTheme(theme)
  }, [theme])

  useEffect(() => {
    persistStyle(styleKey)
  }, [styleKey])

  useEffect(() => {
    if (prevTheme.current === theme) return
    prevTheme.current = theme
    setStyleKey((prev) => {
      if (theme === 'dark' && (prev === 'streets' || prev === 'light' || prev === 'outdoors')) return 'dark'
      if (theme === 'light' && (prev === 'dark' || prev === 'night')) return 'streets'
      return prev
    })
  }, [theme])

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 880)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!isMobile) setMobileOpen(false)
  }, [isMobile])

  /* -------------------------------- view state ----------------------------- */

  const handleViewChange = useCallback(
    (next: MapViewState, live?: boolean) => {
      if (live) {
        const now = performance.now()
        if (now - lastLiveUpdate.current < 110) return
        lastLiveUpdate.current = now
        viewRef.current = next
        setView(next)
        return
      }
      viewRef.current = next
      setView(next)
      persistView(next)
      writeUrlState({
        view: next,
        style: styleKey,
        query: searchedTerm || undefined,
        place: selected
          ? { lng: selected.lng, lat: selected.lat, name: selected.name, address: selected.address }
          : undefined,
      })
    },
    [styleKey, searchedTerm, selected],
  )

  useEffect(() => {
    writeUrlState({
      view: viewRef.current,
      style: styleKey,
      query: searchedTerm || undefined,
      place: selected
        ? { lng: selected.lng, lat: selected.lat, name: selected.name, address: selected.address }
        : undefined,
    })
  }, [styleKey, searchedTerm, selected])

  /* --------------------------------- search -------------------------------- */

  const focusOnPlaces = useCallback((places: Place[]) => {
    if (!places.length) return
    if (places.length === 1 || places[0].bbox) {
      const only = places[0]
      setFocus({ center: only, bbox: only.bbox, zoom: only.bbox ? 16 : 15, ts: Date.now() })
      return
    }
    const bbox = boundsOf(places.slice(0, 10))
    if (bbox) setFocus({ bbox, ts: Date.now(), zoom: 15.5 })
    else setFocus({ center: places[0], zoom: 14, ts: Date.now() })
  }, [])

  const runSearch = useCallback(
    async (term: string) => {
      const cleaned = term.trim()
      if (!cleaned) return
      setPanel('search')
      setTab('explore')
      setSelected(null)
      setSearchedTerm(cleaned)
      setSearching(true)
      setMobileOpen(true)
      try {
        let places = await searchPlaces(cleaned, center, undefined, 10)
        if (!places.length) {
          places = await forwardGeocode(cleaned, center, undefined, 8)
        }
        if (!places.length) {
          setResults([])
          pushToast({ message: `No places found for “${cleaned}”.`, tone: 'info' })
          return
        }
        setResults(places)
        setAskPlaces([])
        setRecents(pushRecent(cleaned))
        focusOnPlaces(places)
      } catch (err) {
        pushToast({ message: (err as Error).message || 'Search failed', tone: 'error' })
        setResults([])
      } finally {
        setSearching(false)
      }
    },
    [center, focusOnPlaces, pushToast],
  )

  const openPlace = useCallback(
    (place: Place, keepDirections = false) => {
      setSelected(place)
      setHoverId(null)
      if (!keepDirections) setPanel('search')
      setMobileOpen(true)
      setRecents(pushRecent(place.name, place))
      const ts = Date.now()
      if (place.bbox) setFocus({ bbox: place.bbox, ts, zoom: 16 })
      else
        setFocus({
          center: place,
          ts,
          zoom: Math.max(viewRef.current.zoom, place.source === 'reverse' ? 16 : 14.5),
        })
    },
    [],
  )

  const pickSuggestion = useCallback(
    async (suggestion: SuggestionItem) => {
      setQuery(suggestion.name)
      setMobileOpen(true)
      setSearching(true)
      try {
        const place = await retrievePlace(suggestion.id, suggestion.name, center)
        setResults((prev) => {
          const next = [place, ...prev.filter((p) => p.id !== place.id)]
          return next.slice(0, 12)
        })
        openPlace(place)
        setRecents(pushRecent(suggestion.name, place))
      } catch (err) {
        pushToast({ message: (err as Error).message || 'Could not open that place', tone: 'error' })
      } finally {
        setSearching(false)
      }
    },
    [center, openPlace, pushToast],
  )

  const clearResults = useCallback(() => {
    setResults([])
    setSearchedTerm('')
    setSelected(null)
    setQuery('')
    setHoverId(null)
  }, [])

  const runCategory = useCallback(
    async (categoryId: string) => {
      setSearching(true)
      setTab('explore')
      setPanel('search')
      setSelected(null)
      setMobileOpen(true)
      try {
        const places = await searchCategory(categoryId, center)
        setResults(places)
        setSearchedTerm('')
        setAskPlaces([])
        if (places.length) focusOnPlaces(places)
        else pushToast({ message: 'Nothing found in this area — try zooming out.', tone: 'info' })
      } catch (err) {
        pushToast({ message: (err as Error).message || 'Category search failed', tone: 'error' })
      } finally {
        setSearching(false)
      }
    },
    [center, focusOnPlaces, pushToast],
  )

  /* ------------------------------ map callbacks ---------------------------- */

  const handleMapReady = useCallback((api: MapApi) => {
    mapApi.current = api
    setMapReady(true)
  }, [])

  const handleMapClick = useCallback(
    async (lngLat: LngLat) => {
      if (panel === 'directions' && !dir.to) {
        const place = await reverseGeocode(lngLat.lng, lngLat.lat)
        if (place) setDir((prev) => ({ ...prev, to: place }))
        return
      }
      const place = await reverseGeocode(lngLat.lng, lngLat.lat)
      if (place) {
        setResults([])
        openPlace(place)
      }
    },
    [dir.to, openPlace, panel],
  )

  const handleMarkerClick = useCallback(
    (id: string) => {
      const fromResults = results.find((p) => p.id === id)
      if (fromResults) {
        openPlace(fromResults)
        return
      }
      const askIndex = askPlaces.findIndex(
        (p) => `ask-${p.lat.toFixed(4)}-${p.lng.toFixed(4)}` === id,
      )
      if (askIndex >= 0) {
        const askPlace = askPlaces[askIndex]
        openPlace({
          id,
          name: askPlace.name,
          address: askPlace.address ?? formatCoords(askPlace.lat, askPlace.lng),
          lng: askPlace.lng,
          lat: askPlace.lat,
          source: 'ask',
          note: askPlace.note,
        })
        return
      }
      if (selected?.id === id) openPlace(selected, true)
    },
    [askPlaces, openPlace, results, selected],
  )

  const handleMapError = useCallback(
    (message: string, status?: number) => {
      if (!message) return
      setMapError(message)
      if (lastMapError.current !== message) {
        lastMapError.current = message
        pushToast({
          message: status === 401 || status === 403 ? 'Map tiles rejected — check your Mapbox token in Settings.' : message,
          tone: 'error',
          action: { label: 'Settings', onClick: () => setSettingsOpen(true) },
        })
      }
    },
    [pushToast],
  )

  /* -------------------------------- markers -------------------------------- */

  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = []
    const seen = new Set<string>()
    askPlaces.forEach((place, index) => {
      const id = `ask-${place.lat.toFixed(4)}-${place.lng.toFixed(4)}`
      if (seen.has(id)) return
      seen.add(id)
      out.push({ id, lng: place.lng, lat: place.lat, label: String(index + 1), kind: 'ask', title: place.name })
    })
    results.forEach((place, index) => {
      if (seen.has(place.id)) return
      seen.add(place.id)
      out.push({
        id: place.id,
        lng: place.lng,
        lat: place.lat,
        label: String(index + 1),
        kind: 'result',
        title: place.name,
      })
    })
    if (selected && !seen.has(selected.id)) {
      out.push({
        id: selected.id,
        lng: selected.lng,
        lat: selected.lat,
        label: '',
        kind: 'selected',
        title: selected.name,
      })
    }
    return out
  }, [askPlaces, results, selected])

  /* -------------------------------- routing -------------------------------- */

  const routeOrigin = useMemo<LngLat | null>(
    () => (dir.from ? { lng: dir.from.lng, lat: dir.from.lat } : userLocation),
    [dir.from, userLocation],
  )

  useEffect(() => {
    if (!dir.to || !routeOrigin) {
      setDir((prev) => (prev.route || prev.loading || prev.error ? { ...prev, route: null, loading: false, error: null } : prev))
      return
    }
    const controller = new AbortController()
    let active = true
    setDir((prev) => ({ ...prev, loading: true, error: null }))
    getDirections(routeOrigin, { lng: dir.to.lng, lat: dir.to.lat }, dir.mode, controller.signal)
      .then((route) => {
        if (!active) return
        setDir((prev) => ({ ...prev, route, loading: false, error: null, altIndex: 0 }))
      })
      .catch((err) => {
        if (!active || (err as Error).name === 'AbortError') return
        setDir((prev) => ({
          ...prev,
          route: null,
          loading: false,
          error: (err as Error).message || 'Could not build a route.',
        }))
      })
    return () => {
      active = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeOrigin?.lng, routeOrigin?.lat, dir.to?.lng, dir.to?.lat, dir.to?.id, dir.mode, routeNonce])

  const mapRoute = useMemo<RouteResult | null>(() => {
    if (!dir.route) return null
    if (dir.altIndex === 0) return dir.route
    const alt = dir.route.alternatives[dir.altIndex - 1]
    if (!alt) return dir.route
    return { ...dir.route, distance: alt.distance, duration: alt.duration, geometry: alt.geometry }
  }, [dir.route, dir.altIndex])

  const geoDenied = useRef(false)

  const requestLocation = useCallback(
    (silent = false) => {
      if (!navigator.geolocation) {
        if (!silent)
          pushToast({ message: 'This browser does not support geolocation.', tone: 'error' })
        return
      }
      setLocating(true)
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const loc = { lng: position.coords.longitude, lat: position.coords.latitude }
          geoDenied.current = false
          setUserLocation(loc)
          setLocating(false)
          setFocus({ center: loc, zoom: Math.max(viewRef.current.zoom, 14), ts: Date.now() })
        },
        (error) => {
          setLocating(false)
          geoDenied.current = error?.code === 1
          if (silent) return
          pushToast({
            message:
              error?.code === 1
                ? 'Location access is blocked. Enable it for this site to start from where you are.'
                : 'We couldn’t get your location. Check browser permissions.',
            tone: 'error',
          })
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 30_000 },
      )
    },
    [pushToast],
  )

  const locate = useCallback(() => requestLocation(false), [requestLocation])

  const useMyLocationAsOrigin = useCallback(() => {
    if (userLocation) {
      setDir((prev) => ({ ...prev, from: null }))
      return
    }
    requestLocation(false)
  }, [requestLocation, userLocation])

  const openDirections = useCallback(
    (to?: Place | null, from?: Place | null) => {
      setPanel('directions')
      setDir((prev) => ({
        ...emptyDirections,
        mode: prev.mode,
        from: from ?? null,
        to: to ?? prev.to ?? null,
      }))
      setMobileOpen(true)
      if (!from && !userLocation && !geoDenied.current) requestLocation(true)
    },
    [requestLocation, userLocation],
  )

  const closeDirections = useCallback(() => {
    setPanel('search')
    setDir((prev) => ({ ...emptyDirections, mode: prev.mode }))
  }, [])

  /* ---------------------------------- save --------------------------------- */

  const isSaved = useMemo(
    () => (selected ? saved.some((p) => p.id === selected.id) : false),
    [saved, selected],
  )

  const toggleSave = useCallback(
    (place: Place | null) => {
      if (!place) return
      setSaved((prev) => {
        const exists = prev.find((p) => p.id === place.id)
        const next = exists
          ? prev.filter((p) => p.id !== place.id)
          : [{ ...place, savedAt: Date.now() }, ...prev].slice(0, 100)
        persistSaved(next)
        pushToast({
          message: exists ? `Removed ${place.name} from saved` : `Saved ${place.name}`,
          tone: exists ? 'info' : 'success',
        })
        return next
      })
    },
    [pushToast],
  )

  const removeSaved = useCallback(
    (place: SavedPlace) => {
      setSaved((prev) => {
        const next = prev.filter((p) => p.id !== place.id)
        persistSaved(next)
        return next
      })
      pushToast({ message: `Removed ${place.name}`, tone: 'info' })
    },
    [pushToast],
  )

  /* ---------------------------------- share -------------------------------- */

  const shareCurrent = useCallback(async () => {
    const url = shareUrl({
      view: viewRef.current,
      style: styleKey,
      query: searchedTerm || undefined,
      place: selected
        ? { lng: selected.lng, lat: selected.lat, name: selected.name, address: selected.address }
        : undefined,
    })
    try {
      if (navigator.share && isMobile) {
        await navigator.share({ title: 'Arena Maps', url })
        return
      }
      await navigator.clipboard.writeText(url)
      pushToast({ message: 'Link copied to clipboard', tone: 'success' })
    } catch {
      pushToast({ message: url, tone: 'info' })
    }
  }, [isMobile, pushToast, searchedTerm, selected, styleKey])

  const copyCoords = useCallback(
    async (place: Place) => {
      const text = formatCoords(place.lat, place.lng)
      try {
        await navigator.clipboard.writeText(text)
        pushToast({ message: 'Coordinates copied', tone: 'success' })
      } catch {
        pushToast({ message: text, tone: 'info' })
      }
    },
    [pushToast],
  )

  /* ----------------------------------- ask --------------------------------- */

  const openAsk = useCallback((seed?: string) => {
    setAskOpen(true)
    if (seed) setAskDraft(seed)
  }, [])

  const placesFromText = useCallback(
    async (text: string): Promise<AskPlace[]> => {
      const names = extractCandidatePlaceNames(text, 4)
      const found: AskPlace[] = []
      for (const name of names) {
        try {
          const matches = await searchPlaces(name, center, undefined, 2)
          const match = matches.find((place) => {
            const haystack = `${place.name} ${place.address}`.toLowerCase()
            const tokens = name
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((token) => token.length > 2)
            return tokens.some((token) => haystack.includes(token))
          })
          if (!match) continue
          if (found.some((p) => Math.abs(p.lat - match.lat) < 0.0005 && Math.abs(p.lng - match.lng) < 0.0005))
            continue
          found.push({
            name: match.name,
            address: match.address,
            lng: match.lng,
            lat: match.lat,
          })
          if (found.length >= 4) break
        } catch {
          /* keep going */
        }
      }
      return found
    },
    [center],
  )

  const sendAsk = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || askPending) return
      const userMessage: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        createdAt: Date.now(),
      }
      const pendingMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: '',
        pending: true,
        createdAt: Date.now(),
      }
      const history = messages
      setMessages((prev) => [...prev, userMessage, pendingMessage])
      setAskPending(true)
      setAskStatus(null)
      setMobileOpen(false)
      const started = performance.now()
      const controller = new AbortController()
      askAbort.current = controller
      try {
        const response = await askMaps(
          trimmed,
          history,
          {
            center: { lat: center.lat, lng: center.lng },
            zoom: Number(viewRef.current.zoom.toFixed(2)),
            style: styleKey,
            visiblePlaces: results.slice(0, 5).map((p) => ({ name: p.name, address: p.address })),
            userLocation: userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : null,
          },
          controller.signal,
        )
        const parsed = parseAskAnswer(response.answer)
        let places = parsed.places
        if (!places.length && parsed.text.trim()) {
          places = await placesFromText(parsed.text)
        }
        const elapsed = Math.round(performance.now() - started)
        setAskStatus(`${response.transport === 'proxy' ? 'Server proxy' : 'Direct'} · ${elapsed} ms`)

        setMessages((prev) =>
          prev.map((message) =>
            message.id === pendingMessage.id
              ? { ...message, pending: false, text: parsed.text, places }
              : message,
          ),
        )

        if (places.length) {
          setAskPlaces(places)
          const bbox = boundsOf(places)
          if (bbox) setFocus({ bbox, ts: Date.now(), zoom: 15 })
          else setFocus({ center: places[0], zoom: 14.5, ts: Date.now() })
        } else if (parsed.action.center) {
          setFocus({
            center: parsed.action.center,
            zoom: parsed.action.zoom ?? Math.max(viewRef.current.zoom, 13),
            ts: Date.now(),
          })
        }

        if (parsed.action.route) {
          const routeRequest = parsed.action.route
          const [fromResult, toResult] = await Promise.all([
            routeRequest.from && !/my location|here|current location/i.test(routeRequest.from)
              ? forwardGeocode(routeRequest.from, center, undefined, 1).catch(() => [])
              : Promise.resolve([]),
            forwardGeocode(routeRequest.to, center, undefined, 1).catch(() => []),
          ])
          if (toResult[0]) {
            setPanel('directions')
            setMobileOpen(true)
            setDir((prev) => ({
              ...prev,
              from: fromResult[0] ?? null,
              to: toResult[0],
              mode: routeRequest.mode,
            }))
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          setMessages((prev) => prev.filter((message) => message.id !== pendingMessage.id))
          return
        }
        const message = (err as Error).message || 'Ask Maps failed.'
        setMessages((prev) =>
          prev.map((entry) =>
            entry.id === pendingMessage.id
              ? {
                  ...entry,
                  pending: false,
                  error: true,
                  text: 'Ask Maps is unreachable right now.',
                  places: [{ name: 'Details', lat: center.lat, lng: center.lng, note: (err as any)?.detail ?? message }],
                }
              : entry,
          ),
        )
      } finally {
        setAskPending(false)
        askAbort.current = null
      }
    },
    [askPending, center, messages, placesFromText, results, styleKey, userLocation],
  )

  const retryAsk = useCallback(() => {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user')
    setMessages((prev) => {
      const lastError = [...prev].reverse().find((message) => message.error)
      return lastError ? prev.filter((message) => message.id !== lastError.id) : prev
    })
    if (lastUser) sendAsk(lastUser.text)
  }, [messages, sendAsk])

  const clearChat = useCallback(() => {
    askAbort.current?.abort()
    setMessages([])
    setAskStatus(null)
    setAskPlaces([])
  }, [])

  const askPlaceToPlace = useCallback((place: AskPlace): Place => {
    return {
      id: `ask-${place.lat.toFixed(5)}-${place.lng.toFixed(5)}`,
      name: place.name,
      address: place.address ?? formatCoords(place.lat, place.lng),
      lng: place.lng,
      lat: place.lat,
      source: 'ask',
      category: 'ask',
      note: place.note,
    }
  }, [])

  /* -------------------------------- shortcuts ------------------------------ */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        openAsk()
        return
      }
      if (typing) return
      if (event.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false)
        else if (askOpen) setAskOpen(false)
        else if (panel === 'directions') closeDirections()
        else if (selected) setSelected(null)
      }
      if (event.key.toLowerCase() === 'n') mapApi.current?.resetNorth()
      if (event.key === '+' || event.key === '=') mapApi.current?.zoomIn()
      if (event.key === '-') mapApi.current?.zoomOut()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [askOpen, closeDirections, openAsk, panel, selected, settingsOpen])

  /* --------------------------------- startup ------------------------------- */

  useEffect(() => {
    if (!mapReady) return
    if (initialPlace) setFocus({ center: initialPlace, zoom: 15, ts: Date.now() })
    if (boot.url.query && !bootSearched.current) {
      bootSearched.current = true
      runSearch(boot.url.query)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady])

  const clearLocalData = useCallback(() => {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('arenamaps.')) localStorage.removeItem(key)
      }
    } catch {
      /* ignore */
    }
    setSaved([])
    setRecents(clearRecents())
    setMessages([])
    setAskPlaces([])
  }, [])

  const nearbyDistance = useMemo(() => {
    if (!userLocation || !selected) return null
    return formatCoords(selected.lat, selected.lng) + ` · ${Math.round(haversine(userLocation, selected) / 100) / 10} km`
  }, [selected, userLocation])

  /* ---------------------------------- render -------------------------------- */

  return (
    <div className={`app ${isMobile ? 'is-mobile' : ''} ${mobileOpen ? 'sheet-open' : ''}`}>
      <MapCanvas
        styleKey={styleKey}
        initialView={boot.view}
        markers={markers}
        activeId={selected?.id ?? hoverId}
        route={panel === 'directions' ? mapRoute : null}
        routeFrom={panel === 'directions' && routeOrigin ? routeOrigin : null}
        routeTo={panel === 'directions' && dir.to ? { lng: dir.to.lng, lat: dir.to.lat } : null}
        selected={selected}
        userLocation={userLocation}
        focus={focus}
        threeD={threeD}
        padding={padding}
        onReady={handleMapReady}
        onViewChange={handleViewChange}
        onMapClick={handleMapClick}
        onMarkerClick={handleMarkerClick}
        onError={handleMapError}
      />

      {!mapReady && !needsToken && (
        <div className="map-loading" role="status">
          <SpinnerIcon size={16} />
          <span>Loading map…</span>
        </div>
      )}

      {mapError && (
        <div className="map-error" role="alert">
          <WarningIcon size={16} />
          <span>{mapError}</span>
          <button className="btn btn--sm btn--ghost" onClick={() => setSettingsOpen(true)}>
            Fix
          </button>
          <button className="map-error__close" onClick={() => setMapError(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <aside className={`panel ${mobileOpen ? 'is-open' : ''}`} aria-label="Explore and directions">
        <div className="panel__handle" onClick={() => setMobileOpen((v) => !v)} role="presentation" />
        {panel === 'search' && selected && (
          <PlaceDetails
            place={selected}
            saved={isSaved}
            from={userLocation ?? center}
            onBack={() => setSelected(null)}
            onSave={() => toggleSave(selected)}
            onShare={shareCurrent}
            onCopy={() => copyCoords(selected)}
            onDirections={(mode) => openDirections(mode === 'from' ? null : selected, mode === 'from' ? selected : null)}
            onAsk={(place) => {
              openAsk(`Tell me about ${place.name} — what should I know before I go?`)
            }}
          />
        )}

        {panel === 'search' && !selected && (
          <SearchPanel
            query={query}
            onQueryChange={setQuery}
            onSearch={runSearch}
            onSuggestionPick={pickSuggestion}
            results={results}
            searching={searching}
            searchedTerm={searchedTerm}
            proximity={center}
            activeId={hoverId}
            onHoverResult={setHoverId}
            onOpenPlace={openPlace}
            tab={tab}
            onTabChange={setTab}
            recents={recents}
            saved={saved}
            onClearRecents={() => setRecents(clearRecents())}
            onOpenSaved={(place) => openPlace(place)}
            onRemoveSaved={removeSaved}
            onCategory={runCategory}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            onOpenSettings={() => setSettingsOpen(true)}
            userLocation={userLocation}
            onLocate={locate}
            locating={locating}
            onAsk={openAsk}
            onClearResults={clearResults}
          />
        )}

        {panel === 'directions' && (
          <DirectionsPanel
            from={dir.from}
            to={dir.to}
            mode={dir.mode}
            route={dir.route}
            altIndex={dir.altIndex}
            loading={dir.loading}
            error={dir.error}
            userLocation={userLocation}
            locating={locating}
            proximity={center}
            onSetFrom={(place) => setDir((prev) => ({ ...prev, from: place }))}
            onSetTo={(place) => setDir((prev) => ({ ...prev, to: place }))}
            onMode={(mode) => setDir((prev) => ({ ...prev, mode }))}
            onSwap={() =>
              setDir((prev) => {
                const myLocationPlace: Place | null = userLocation
                  ? {
                      id: 'my-location',
                      name: 'My location',
                      address: formatCoords(userLocation.lat, userLocation.lng),
                      lng: userLocation.lng,
                      lat: userLocation.lat,
                      source: 'coordinate',
                    }
                  : null
                return {
                  ...prev,
                  from: prev.to,
                  to: prev.from ?? myLocationPlace,
                }
              })
            }
            onLocate={useMyLocationAsOrigin}
            onClose={closeDirections}
            onRetry={() => setRouteNonce((n) => n + 1)}
            onSelectAlternative={(index) => setDir((prev) => ({ ...prev, altIndex: index }))}
          />
        )}
      </aside>

      {isMobile && !mobileOpen && (
        <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open search">
          <MenuIcon size={20} />
          <span>{selected ? selected.name : 'Search Arena Maps'}</span>
        </button>
      )}

      <MapControls
        view={view}
        styleKey={styleKey}
        threeD={threeD}
        locating={locating}
        hasUserLocation={!!userLocation}
        onZoomIn={() => mapApi.current?.zoomIn()}
        onZoomOut={() => mapApi.current?.zoomOut()}
        onResetNorth={() => mapApi.current?.resetNorth()}
        onStyleChange={setStyleKey}
        onLocate={locate}
        onShare={shareCurrent}
        onToggle3D={() => setThreeD((v) => !v)}
      />

      {!askOpen && (
        <button className="ask-fab" onClick={() => openAsk()}>
          <SparkleIcon size={18} />
          <span>Ask Maps</span>
        </button>
      )}

      {selected && !isMobile && panel === 'search' && (
        <div className="coordinates-chip">
          <span className="coordinates-chip__dot" />
          {nearbyDistance ?? formatCoords(selected.lat, selected.lng)}
        </div>
      )}

      <AskPanel
        open={askOpen}
        messages={messages}
        pending={askPending}
        draft={askDraft}
        onDraftChange={setAskDraft}
        onSend={sendAsk}
        onClose={() => setAskOpen(false)}
        onClear={clearChat}
        onPlaceClick={(place) => {
          const mapped = askPlaceToPlace(place)
          openPlace(mapped, true)
          setFocus({ center: place, zoom: Math.max(viewRef.current.zoom, 15), ts: Date.now() })
        }}
        onDirections={(place) => {
          openDirections(askPlaceToPlace(place))
          setAskOpen(false)
        }}
        onShowAll={(places) => {
          setAskPlaces(places)
          const bbox = boundsOf(places)
          if (bbox) setFocus({ bbox, ts: Date.now(), zoom: 15 })
        }}
        onRetry={retryAsk}
        status={askStatus}
      />

      {needsToken && (
        <TokenGate
          onSave={(token) => {
            setMapboxToken(token)
            setNeedsToken(false)
            window.location.reload()
          }}
          onSkip={() => setNeedsToken(false)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onClearData={clearLocalData}
        onNotify={(message) => pushToast({ message, tone: 'success' })}
        savedCount={saved.length}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div className="map-badge">
        <span className="map-badge__dot" />
        Mapbox GL · {MAP_STYLES[styleKey].label}
      </div>
    </div>
  )
}
