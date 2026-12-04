import { useEffect, useRef, useState } from 'react'
import type { MapViewState, StyleKey } from '../lib/types'
import { MAP_STYLES } from '../lib/mapbox'
import {
  CheckIcon,
  CompassIcon,
  CubeIcon,
  LocateIcon,
  MinusIcon,
  PlusIcon,
  ShareIcon,
  SpinnerIcon,
} from './Icons'

interface Props {
  view: MapViewState
  styleKey: StyleKey
  threeD: boolean
  locating: boolean
  hasUserLocation: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onResetNorth: () => void
  onStyleChange: (style: StyleKey) => void
  onLocate: () => void
  onShare: () => void
  onToggle3D: () => void
}

export default function MapControls({
  view,
  styleKey,
  threeD,
  locating,
  hasUserLocation,
  onZoomIn,
  onZoomOut,
  onResetNorth,
  onStyleChange,
  onLocate,
  onShare,
  onToggle3D,
}: Props) {
  const [stylesOpen, setStylesOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!stylesOpen) return
    const onDocClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setStylesOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStylesOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [stylesOpen])

  const rotation = Math.round(view.bearing)

  return (
    <div className="map-controls">
      <div className="control-stack">
        <button
          className={`map-btn ${hasUserLocation ? 'has-user' : ''}`}
          onClick={onLocate}
          aria-label="Show my location"
          title="My location"
        >
          {locating ? <SpinnerIcon size={19} /> : <LocateIcon size={19} />}
          {hasUserLocation && <span className="map-btn__dot" />}
        </button>
        <div className="control-divider" />
        <button className="map-btn" onClick={onZoomIn} aria-label="Zoom in" title="Zoom in">
          <PlusIcon size={19} />
        </button>
        <button className="map-btn" onClick={onZoomOut} aria-label="Zoom out" title="Zoom out">
          <MinusIcon size={19} />
        </button>
      </div>

      {(Math.abs(rotation) > 2 || view.pitch > 3) && (
        <button
          className="map-btn map-btn--compass"
          onClick={onResetNorth}
          aria-label="Reset north and tilt"
          title="Reset north"
        >
          <CompassIcon size={20} style={{ transform: `rotate(${-rotation}deg)` }} />
          <span className="map-btn__bearing">{rotation}°</span>
        </button>
      )}

      <div className="control-stack" ref={menuRef}>
        <div className="styles-wrap">
          {stylesOpen && (
            <div className="styles-menu" role="menu" aria-label="Map style">
              <div className="styles-menu__title">Map style</div>
              <div className="styles-menu__grid">
                {(Object.keys(MAP_STYLES) as StyleKey[]).map((key) => (
                  <button
                    key={key}
                    className={`style-option ${styleKey === key ? 'is-active' : ''}`}
                    onClick={() => {
                      onStyleChange(key)
                      setStylesOpen(false)
                    }}
                    role="menuitemradio"
                    aria-checked={styleKey === key}
                  >
                    <span className="style-option__thumb">
                      <span
                        className="style-option__swatch"
                        style={{ backgroundImage: MAP_STYLES[key].swatch }}
                        aria-hidden="true"
                      />
                      {styleKey === key && (
                        <span className="style-option__check">
                          <CheckIcon size={13} />
                        </span>
                      )}
                    </span>
                    <span className="style-option__label">{MAP_STYLES[key].label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            className={`map-btn ${stylesOpen ? 'is-active' : ''}`}
            onClick={() => setStylesOpen((v) => !v)}
            aria-label="Map styles"
            aria-expanded={stylesOpen}
            title="Map style"
          >
            <LayersIconButton />
          </button>
        </div>
        <button
          className={`map-btn ${threeD ? 'is-active' : ''}`}
          onClick={onToggle3D}
          aria-label="Toggle 3D buildings"
          title="3D view"
          aria-pressed={threeD}
        >
          <CubeIcon size={19} />
        </button>
        <div className="control-divider" />
        <button className="map-btn" onClick={onShare} aria-label="Share this map" title="Share map">
          <ShareIcon size={18} />
        </button>
      </div>
    </div>
  )
}

function LayersIconButton() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  )
}
