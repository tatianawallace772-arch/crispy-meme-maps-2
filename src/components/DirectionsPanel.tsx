import { useEffect, useRef, useState } from 'react'
import type { LngLat, Place, RouteResult, TravelMode } from '../lib/types'
import { forwardGeocode, maneuverIcon, retrievePlace, suggestPlaces } from '../lib/mapbox'
import { formatDistance, formatDuration } from '../lib/geo'
import {
  ArrowLeftIcon,
  BikeIcon,
  CarIcon,
  ChevronDownIcon,
  CloseIcon,
  DirectionsIcon,
  LocateIcon,
  SpinnerIcon,
  SwapIcon,
  WalkIcon,
} from './Icons'

interface Props {
  from: Place | null
  to: Place | null
  mode: TravelMode
  route: RouteResult | null
  altIndex: number
  loading: boolean
  error: string | null
  userLocation: LngLat | null
  locating: boolean
  proximity: LngLat | null
  onSetFrom: (place: Place | null) => void
  onSetTo: (place: Place | null) => void
  onMode: (mode: TravelMode) => void
  onSwap: () => void
  onLocate: () => void
  onClose: () => void
  onRetry: () => void
  onSelectAlternative: (index: number) => void
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function PlaceInput({
  label,
  value,
  placeholder,
  proximity,
  onSelect,
  onClear,
  tone,
  onEnterText,
}: {
  label: string
  value: Place | null
  placeholder: string
  proximity: LngLat | null
  onSelect: (place: Place) => void
  onClear: () => void
  tone: 'from' | 'to'
  onEnterText?: (text: string) => void
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<{ id: string; name: string; placeFormatted: string }[]>([])
  const [loading, setLoading] = useState(false)
  const debounced = useDebounced(text, 220)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (value) setText(value.name)
  }, [value])

  useEffect(() => {
    if (!open || debounced.trim().length < 2 || (value && debounced === value.name)) {
      setItems([])
      return
    }
    const controller = new AbortController()
    setLoading(true)
    suggestPlaces(debounced.trim(), proximity ?? undefined, controller.signal)
      .then((next) => setItems(next.slice(0, 5)))
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [debounced, open, proximity?.lng, proximity?.lat, value])

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const pick = async (id: string, name: string) => {
    setOpen(false)
    setText(name)
    try {
      const place = await retrievePlace(id, name, proximity ?? undefined)
      onSelect(place)
    } catch {
      const fallback = await forwardGeocode(name, proximity ?? undefined).catch(() => [])
      if (fallback[0]) onSelect(fallback[0])
    }
  }

  return (
    <div className="place-input" ref={containerRef}>
      <span className={`place-input__dot place-input__dot--${tone}`} aria-hidden />
      <div className="place-input__field">
        <label>{label}</label>
        <input
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value)
            setOpen(true)
            if (value) onClear()
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) {
              setOpen(false)
              if (items[0]) pick(items[0].id, items[0].name)
              else onEnterText?.(text.trim())
            }
          }}
          spellCheck={false}
        />
      </div>
      {loading && <span className="place-input__spinner"><SpinnerIcon size={15} /></span>}
      {text && (
        <button
          className="place-input__clear"
          aria-label="Clear"
          onClick={() => {
            setText('')
            onClear()
          }}
        >
          <CloseIcon size={14} />
        </button>
      )}
      {open && items.length > 0 && (
        <div className="place-input__menu">
          {items.map((item) => (
            <button key={item.id} onClick={() => pick(item.id, item.name)}>
              <span>{item.name}</span>
              <small>{item.placeFormatted}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function DirectionsPanel(props: Props) {
  const {
    from,
    to,
    mode,
    route,
    altIndex,
    loading,
    error,
    userLocation,
    locating,
    proximity,
    onSetFrom,
    onSetTo,
    onMode,
    onSwap,
    onLocate,
    onClose,
    onRetry,
    onSelectAlternative,
  } = props
  const [showSteps, setShowSteps] = useState(true)
  const [resolveError, setResolveError] = useState<string | null>(null)

  const options = route ? [route, ...route.alternatives.map((alt, i) => ({ ...alt, altIndex: i + 1 }))] : []

  const resolveText = async (text: string, target: 'from' | 'to') => {
    const results = await forwardGeocode(text, proximity ?? undefined).catch(() => [])
    if (results[0]) {
      if (target === 'from') onSetFrom(results[0])
      else onSetTo(results[0])
      setResolveError(null)
    } else {
      setResolveError(`Couldn’t find “${text}”.`)
    }
  }

  return (
    <div className="directions">
      <div className="details__top">
        <button className="icon-btn" onClick={onClose} aria-label="Close directions">
          <ArrowLeftIcon size={18} />
        </button>
        <span className="directions__title">Directions</span>
        <button className="icon-btn" onClick={onClose} aria-label="Close directions">
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="waypoints">
        <div className="waypoints__rail" aria-hidden>
          <span className="waypoints__dot waypoints__dot--from" />
          <span className="waypoints__line" />
          <span className="waypoints__dot waypoints__dot--to" />
        </div>
        <div className="waypoints__inputs">
          <PlaceInput
            label="From"
            tone="from"
            value={from}
            placeholder={userLocation ? 'Your location' : 'Choose a starting point'}
            proximity={proximity}
            onSelect={onSetFrom}
            onClear={() => onSetFrom(null)}
            onEnterText={(text) => resolveText(text, 'from')}
          />
          <PlaceInput
            label="To"
            tone="to"
            value={to}
            placeholder="Choose a destination"
            proximity={proximity}
            onSelect={onSetTo}
            onClear={() => onSetTo(null)}
            onEnterText={(text) => resolveText(text, 'to')}
          />
        </div>
        <div className="waypoints__tools">
          <button className="icon-btn" onClick={onSwap} aria-label="Swap start and end" title="Swap">
            <SwapIcon size={17} />
          </button>
          <button
            className={`icon-btn ${locating ? 'is-busy' : ''}`}
            onClick={onLocate}
            aria-label="Use my location"
            title="Use my location"
          >
            <LocateIcon size={17} />
          </button>
        </div>
      </div>

      <div className="modes" role="tablist" aria-label="Travel mode">
        {(
          [
            ['driving', 'Drive', <CarIcon size={17} key="d" />],
            ['walking', 'Walk', <WalkIcon size={17} key="w" />],
            ['cycling', 'Bike', <BikeIcon size={17} key="b" />],
          ] as [TravelMode, string, JSX.Element][]
        ).map(([key, label, icon]) => (
          <button
            key={key}
            role="tab"
            aria-selected={mode === key}
            className={`mode ${mode === key ? 'is-active' : ''}`}
            onClick={() => onMode(key)}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {resolveError && <div className="inline-error">{resolveError}</div>}

      {loading && (
        <div className="route-loading">
          <SpinnerIcon size={18} />
          <span>Finding the best {mode === 'driving' ? 'drive' : mode === 'walking' ? 'walk' : 'ride'}…</span>
        </div>
      )}

      {error && !loading && (
        <div className="route-empty">
          <strong>No route available</strong>
          <p>{error}</p>
          <button className="btn btn--ghost" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && route && (
        <>
          <div className="route-summary">
            <div className="route-summary__headline">
              <span className="route-summary__time">{formatDuration(route.duration)}</span>
              <span className="route-summary__distance">{formatDistance(route.distance)}</span>
            </div>
            <div className="route-summary__meta">
              <DirectionsIcon size={14} />
              <span>
                {from?.name ?? 'Your location'} → {to?.name ?? 'Destination'}
              </span>
            </div>
          </div>

          {route.alternatives.length > 0 && (
            <div className="alternatives">
              {route.alternatives.map((alt, index) => (
                <button
                  key={index}
                  className={`alt ${altIndex === index + 1 ? 'is-active' : ''}`}
                  onClick={() => onSelectAlternative(index + 1)}
                >
                  <span className="alt__time">{formatDuration(alt.duration)}</span>
                  <span className="alt__distance">{formatDistance(alt.distance)}</span>
                  <span className="alt__label">Alternative {index + 1}</span>
                </button>
              ))}
            </div>
          )}
          {altIndex !== 0 && (
            <button className="link-btn link-btn--block" onClick={() => onSelectAlternative(0)}>
              ← Back to the fastest route ({formatDuration(options[0]?.duration ?? route.duration)})
            </button>
          )}

          <button className="steps-toggle" onClick={() => setShowSteps((v) => !v)} aria-expanded={showSteps}>
            <span>Turn-by-turn</span>
            <span className="steps-toggle__count">{route.steps.length} steps</span>
            <ChevronDownIcon size={16} className={showSteps ? 'is-flipped' : ''} />
          </button>

          {showSteps && (
            <ol className="steps">
              {route.steps.map((step, index) => (
                <li className="step" key={index}>
                  <span className="step__icon">{maneuverIcon(step.maneuver, step.modifier)}</span>
                  <span className="step__text">
                    <span className="step__instruction">{step.instruction}</span>
                    <span className="step__meta">
                      {formatDistance(step.distance)} · {formatDuration(step.duration)}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}

          <div className="route-note">
            Traffic and closures are not included in this preview. Distances update as you change the mode.
          </div>
        </>
      )}

      {!loading && !error && !route && (
        <div className="route-empty">
          <div className="route-empty__icon"><DirectionsIcon size={22} /></div>
          <strong>{to ? 'Add a starting point' : 'Where are we going?'}</strong>
          <p>
            {to
              ? 'Tap the locate button to start from your position, or type an address above.'
              : 'Search for a place or type a destination to see time and distance.'}
          </p>
          {!userLocation && (
            <button className="btn btn--ghost" onClick={onLocate}>
              <LocateIcon size={16} /> Use my location
            </button>
          )}
        </div>
      )}
    </div>
  )
}
