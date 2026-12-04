import { useCallback, useEffect, useRef } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { MAP_STYLES, getMapboxToken, styleUrls } from '../lib/mapbox'
import type { LngLat, MapViewState, RouteResult, StyleKey, Place } from '../lib/types'

export interface MapMarker {
  id: string
  lng: number
  lat: number
  label?: string
  kind: 'result' | 'ask' | 'saved' | 'selected'
  title?: string
}

export interface MapFocus {
  center?: LngLat
  zoom?: number
  bbox?: [number, number, number, number]
  ts: number
  padding?: { top: number; right: number; bottom: number; left: number }
}

export interface MapApi {
  zoomIn: () => void
  zoomOut: () => void
  resetNorth: () => void
  flyTo: (center: LngLat, zoom?: number) => void
  fitBounds: (bbox: [number, number, number, number]) => void
  getView: () => MapViewState | null
  getCenter: () => LngLat | null
}

interface Props {
  styleKey: StyleKey
  initialView: MapViewState
  markers: MapMarker[]
  activeId?: string | null
  route: RouteResult | null
  routeFrom: LngLat | null
  routeTo: LngLat | null
  selected: Place | null
  userLocation: LngLat | null
  focus: MapFocus | null
  threeD: boolean
  padding: { top: number; right: number; bottom: number; left: number }
  onReady: (api: MapApi) => void
  onViewChange: (view: MapViewState, live?: boolean) => void
  onMapClick: (lngLat: LngLat) => void
  onMarkerClick: (id: string) => void
  onError: (message: string, status?: number) => void
}

const EMPTY_FC = { type: 'FeatureCollection' as const, features: [] as any[] }

function circleGeoJSON(center: LngLat, radiusMeters: number, points = 64) {
  const coords: [number, number][] = []
  const km = radiusMeters / 1000
  const distanceX = km / (111.32 * Math.cos((center.lat * Math.PI) / 180))
  const distanceY = km / 110.574
  for (let i = 0; i < points; i++) {
    const theta = (i / points) * (2 * Math.PI)
    coords.push([center.lng + distanceX * Math.cos(theta), center.lat + distanceY * Math.sin(theta)])
  }
  coords.push(coords[0])
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [coords] },
  }
}

export default function MapCanvas(props: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const markerObjects = useRef<Map<string, mapboxgl.Marker>>(new Map())
  const routeMarkers = useRef<mapboxgl.Marker[]>([])
  const userMarker = useRef<mapboxgl.Marker | null>(null)
  const readyRef = useRef(false)
  const appliedStyle = useRef(props.styleKey)
  const styleChain = useRef<{ key: StyleKey; urls: string[]; index: number } | null>(null)
  const styleTimer = useRef<number | null>(null)

  const clearStyleTimer = useCallback(() => {
    if (styleTimer.current !== null) {
      window.clearTimeout(styleTimer.current)
      styleTimer.current = null
    }
  }, [])

  /**
   * Switches styles, walking MAP_STYLES[key].fallbacks if a style never loads
   * (satellite imagery in particular can be rate-limited or retired upstream).
   */
  const applyStyle = useCallback(
    (key: StyleKey, index = 0) => {
      const map = mapRef.current
      if (!map) return
      const urls = styleUrls(key)
      const url = urls[Math.min(index, urls.length - 1)]
      styleChain.current = { key, urls, index }
      clearStyleTimer()
      readyRef.current = false
      try {
        map.setStyle(url)
      } catch (err) {
        propsRef.current.onError(`Could not switch to ${MAP_STYLES[key].label}: ${(err as Error).message}`)
        return
      }
      styleTimer.current = window.setTimeout(() => {
        const chain = styleChain.current
        if (!chain || chain.index !== index) return
        if (index + 1 < urls.length) {
          applyStyle(key, index + 1)
          return
        }
        const keptKey = appliedStyle.current
        styleChain.current = null
        propsRef.current.onError(
          `The ${MAP_STYLES[key].label} style didn't load, so the map stayed on ${MAP_STYLES[keptKey].label}. ` +
            'Satellite imagery is served by Mapbox and can be rate-limited or retired for some accounts.',
        )
        readyRef.current = true
        map.setStyle(MAP_STYLES[keptKey].url)
      }, 12_000)
    },
    [clearStyleTimer],
  )

  /* ----------------------------- overlay sync ---------------------------- */

  const applyRoute = useCallback(() => {
    const map = mapRef.current
    const { route } = propsRef.current
    if (!map || !readyRef.current || !map.getSource('arena-route')) return
    const features: any[] = []
    if (route) {
      features.push({
        type: 'Feature',
        properties: { main: 1 },
        geometry: route.geometry,
      })
      route.alternatives.forEach((alt) => {
        features.push({ type: 'Feature', properties: { main: 0 }, geometry: alt.geometry })
      })
    }
    ;(map.getSource('arena-route') as mapboxgl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features,
    } as any)
  }, [])

  const applyUser = useCallback(() => {
    const map = mapRef.current
    const { userLocation } = propsRef.current
    if (!map || !readyRef.current || !map.getSource('arena-user')) return
    ;(map.getSource('arena-user') as mapboxgl.GeoJSONSource).setData(
      userLocation ? circleGeoJSON(userLocation, 380) : (EMPTY_FC as any),
    )
  }, [])

  const ensureOverlays = useCallback(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    const layers = map.getStyle()?.layers ?? []
    const firstSymbol = layers.find((l) => l.type === 'symbol')?.id

    if (!map.getSource('arena-route')) {
      map.addSource('arena-route', { type: 'geojson', data: EMPTY_FC as any })
      map.addLayer(
        {
          id: 'arena-route-casing',
          type: 'line',
          source: 'arena-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#0b1220',
            'line-width': ['case', ['==', ['get', 'main'], 1], 11, 6],
            'line-opacity': ['case', ['==', ['get', 'main'], 1], 0.32, 0.16],
            'line-blur': 1.2,
          },
        },
        firstSymbol,
      )
      map.addLayer(
        {
          id: 'arena-route-line',
          type: 'line',
          source: 'arena-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['case', ['==', ['get', 'main'], 1], '#4f46e5', '#8b93a7'],
            'line-width': ['case', ['==', ['get', 'main'], 1], 6, 4],
            'line-opacity': ['case', ['==', ['get', 'main'], 1], 1, 0.55],
          },
        },
        firstSymbol,
      )
    }

    if (!map.getSource('arena-user')) {
      map.addSource('arena-user', { type: 'geojson', data: EMPTY_FC as any })
      map.addLayer(
        {
          id: 'arena-user-halo',
          type: 'fill',
          source: 'arena-user',
          paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.16 },
        },
        firstSymbol,
      )
      map.addLayer(
        {
          id: 'arena-user-edge',
          type: 'line',
          source: 'arena-user',
          paint: { 'line-color': '#3b82f6', 'line-width': 1.4, 'line-opacity': 0.5 },
        },
        firstSymbol,
      )
    }

    applyRoute()
    applyUser()
  }, [applyRoute, applyUser])

  /* -------------------------------- markers ------------------------------ */

  const syncMarkers = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const { markers, activeId } = propsRef.current
    const seen = new Set<string>()
    for (const m of markers) {
      seen.add(m.id)
      let marker = markerObjects.current.get(m.id)
      const el = marker?.getElement()
      const desired = `map-pin map-pin--${m.kind}${activeId === m.id ? ' is-active' : ''}`
      if (!marker || !el) {
        const node = document.createElement('button')
        node.type = 'button'
        node.className = desired
        node.dataset.kind = m.kind
        const dot = document.createElement('span')
        dot.className = 'map-pin__dot'
        dot.textContent = m.label ?? ''
        node.appendChild(dot)
        const tail = document.createElement('span')
        tail.className = 'map-pin__tail'
        node.appendChild(tail)
        node.addEventListener('click', (event) => {
          event.stopPropagation()
          propsRef.current.onMarkerClick(m.id)
        })
        if (m.title) node.setAttribute('aria-label', m.title)
        marker = new mapboxgl.Marker(node, { anchor: 'bottom', offset: [0, 2] })
          .setLngLat([m.lng, m.lat])
          .addTo(map)
        markerObjects.current.set(m.id, marker)
      } else {
        el.className = desired
        el.dataset.kind = m.kind
        const dot = el.querySelector('.map-pin__dot')
        if (dot && (dot.textContent ?? '') !== (m.label ?? '')) dot.textContent = m.label ?? ''
        marker.setLngLat([m.lng, m.lat])
      }
    }
    for (const [id, marker] of markerObjects.current) {
      if (!seen.has(id)) {
        marker.remove()
        markerObjects.current.delete(id)
      }
    }

    // A/B endpoints for directions
    routeMarkers.current.forEach((m) => m.remove())
    routeMarkers.current = []
    const endpoints: { point: LngLat | null; label: string }[] = [
      { point: propsRef.current.routeFrom, label: 'A' },
      { point: propsRef.current.routeTo, label: 'B' },
    ]
    for (const ep of endpoints) {
      if (!ep.point) continue
      const node = document.createElement('div')
      node.className = `route-endpoint route-endpoint--${ep.label.toLowerCase()}`
      node.textContent = ep.label
      const marker = new mapboxgl.Marker(node, { anchor: 'center' })
        .setLngLat([ep.point.lng, ep.point.lat])
        .addTo(map)
      routeMarkers.current.push(marker)
    }
  }, [])

  const syncUserDot = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const { userLocation } = propsRef.current
    if (!userLocation) {
      userMarker.current?.remove()
      userMarker.current = null
      return
    }
    if (!userMarker.current) {
      const node = document.createElement('div')
      node.className = 'user-dot'
      node.innerHTML = '<span class="user-dot__pulse"></span><span class="user-dot__core"></span>'
      userMarker.current = new mapboxgl.Marker(node, { anchor: 'center' })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map)
    } else {
      userMarker.current.setLngLat([userLocation.lng, userLocation.lat])
    }
  }, [])

  /* -------------------------------- effects ------------------------------ */

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const token = getMapboxToken()
    if (!token) {
      // No token yet — the app shows a setup screen, so don't spam map errors.
      propsRef.current.onError('Add a Mapbox token to load the map.')
      return
    }
    mapboxgl.accessToken = token
    let map: mapboxgl.Map
    try {
      map = new mapboxgl.Map({
        container,
        style: MAP_STYLES[propsRef.current.styleKey].url,
        center: [propsRef.current.initialView.lng, propsRef.current.initialView.lat],
        zoom: propsRef.current.initialView.zoom,
        bearing: propsRef.current.initialView.bearing,
        pitch: propsRef.current.initialView.pitch,
        antialias: true,
        maxPitch: 75,
        attributionControl: false,
        logoPosition: 'bottom-left',
        cooperativeGestures: false,
      })
    } catch (err) {
      propsRef.current.onError((err as Error).message || 'The map could not start.')
      return
    }
    mapRef.current = map

    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right')
    map.addControl(new mapboxgl.ScaleControl({ maxWidth: 96, unit: 'imperial' }), 'bottom-left')

    const emitView = (live = false) => {
      const center = map.getCenter()
      propsRef.current.onViewChange(
        {
          lng: center.lng,
          lat: center.lat,
          zoom: map.getZoom(),
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        },
        live,
      )
    }

    map.on('load', () => {
      readyRef.current = true
      ensureOverlays()
      syncMarkers()
      syncUserDot()
      propsRef.current.onReady({
        zoomIn: () => map.zoomIn({ duration: 260 }),
        zoomOut: () => map.zoomOut({ duration: 260 }),
        resetNorth: () => map.easeTo({ bearing: 0, pitch: 0, duration: 500 }),
        flyTo: (center, zoom) =>
          map.flyTo({
            center: [center.lng, center.lat],
            zoom: zoom ?? Math.max(map.getZoom(), 14),
            duration: 1100,
            essential: true,
          }),
        fitBounds: (bbox) =>
          map.fitBounds(
            [
              [bbox[0], bbox[1]],
              [bbox[2], bbox[3]],
            ],
            { padding: propsRef.current.padding, maxZoom: 16, duration: 900 },
          ),
        getView: () => {
          const c = map.getCenter()
          return {
            lng: c.lng,
            lat: c.lat,
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          }
        },
        getCenter: () => {
          const c = map.getCenter()
          return { lng: c.lng, lat: c.lat }
        },
      })
      emitView()
    })

    map.on('style.load', () => {
      const chain = styleChain.current
      if (chain) {
        appliedStyle.current = chain.key
        styleChain.current = null
      }
      clearStyleTimer()
      readyRef.current = true
      ensureOverlays()
      syncMarkers()
      syncUserDot()
    })

    map.on('click', (event) => {
      propsRef.current.onMapClick({ lng: event.lngLat.lng, lat: event.lngLat.lat })
    })

    map.on('moveend', () => emitView())
    map.on('move', () => emitView(true))
    map.on('rotate', () => emitView(true))

    map.on('error', (event: any) => {
      const error = event?.error
      const status: number | undefined = typeof error?.status === 'number' ? error.status : undefined
      const message = String(error?.message ?? '')
      const label = MAP_STYLES[propsRef.current.styleKey]?.label ?? 'map'

      if (status === 401 || status === 403) {
        propsRef.current.onError(
          'Mapbox rejected the access token. Add a valid public token in Settings.',
          status,
        )
        return
      }
      if (status === 429) {
        propsRef.current.onError(
          `Mapbox is rate-limiting ${label.toLowerCase()} tiles right now (HTTP 429). Try another style, or retry in a minute.`,
          status,
        )
        return
      }
      // A single tile, sprite or glyph failing is noisy and usually transient —
      // it should not take over the screen as a map error.
      if (event?.sourceId || /tile|sprite|glyph|source/i.test(message)) return

      if (/style/i.test(message)) {
        const chain = styleChain.current
        if (chain && chain.index + 1 < chain.urls.length) {
          applyStyle(chain.key, chain.index + 1)
          return
        }
      }
      if (!/Failed to fetch|NetworkError|TypeError/i.test(message)) {
        propsRef.current.onError(message || 'Map error', status)
      }
    })

    const observer = new ResizeObserver(() => map.resize())
    observer.observe(container)

    return () => {
      clearStyleTimer()
      observer.disconnect()
      markerObjects.current.forEach((m) => m.remove())
      markerObjects.current.clear()
      routeMarkers.current.forEach((m) => m.remove())
      routeMarkers.current = []
      userMarker.current?.remove()
      userMarker.current = null
      readyRef.current = false
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Style switching
  useEffect(() => {
    if (!mapRef.current) return
    if (appliedStyle.current === props.styleKey) return
    applyStyle(props.styleKey, 0)
  }, [props.styleKey, applyStyle])

  useEffect(() => {
    if (!readyRef.current) return
    applyRoute()
  }, [props.route, applyRoute])

  useEffect(() => {
    if (!readyRef.current) return
    applyUser()
    syncUserDot()
  }, [props.userLocation, applyUser, syncUserDot])

  useEffect(() => {
    syncMarkers()
  }, [props.markers, props.activeId, props.routeFrom, props.routeTo, syncMarkers, props.selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    map.easeTo({ pitch: props.threeD ? Math.max(map.getPitch(), 55) : 0, duration: 700 })
  }, [props.threeD])

  // Fly / fit when the parent asks for a focus change
  useEffect(() => {
    const map = mapRef.current
    const focus = props.focus
    if (!map || !focus || !readyRef.current) return
    const padding = focus.padding ?? propsRef.current.padding
    if (focus.bbox) {
      map.fitBounds(
        [
          [focus.bbox[0], focus.bbox[1]],
          [focus.bbox[2], focus.bbox[3]],
        ],
        { padding, maxZoom: focus.zoom ?? 16, duration: 900 },
      )
    } else if (focus.center) {
      map.flyTo({
        center: [focus.center.lng, focus.center.lat],
        zoom: focus.zoom ?? Math.max(map.getZoom(), 13),
        duration: 1200,
        essential: true,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus?.ts])

  // Fit the route whenever a new one arrives
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current || !props.route) return
    const coords = props.route.geometry.coordinates as [number, number][]
    if (!coords.length) return
    let west = coords[0][0]
    let east = coords[0][0]
    let south = coords[0][1]
    let north = coords[0][1]
    for (const [lng, lat] of coords) {
      west = Math.min(west, lng)
      east = Math.max(east, lng)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: propsRef.current.padding, maxZoom: 16.5, duration: 1000 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.route])

  return <div className="map-canvas" ref={containerRef} aria-label="Interactive map" />
}
