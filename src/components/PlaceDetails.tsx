import { useMemo } from 'react'
import type { LngLat, Place } from '../lib/types'
import { formatCoords, formatDistance, haversine, toDMS } from '../lib/geo'
import { prettyCategory } from '../lib/mapbox'
import { iconFor } from './SearchPanel'
import {
  ArrowLeftIcon,
  BookmarkIcon,
  CopyIcon,
  DirectionsIcon,
  PinIcon,
  ShareIcon,
  SparkleIcon,
  StarIcon,
} from './Icons'

interface Props {
  place: Place
  saved: boolean
  from: LngLat | null
  onBack: () => void
  onSave: () => void
  onShare: () => void
  onCopy: () => void
  onDirections: (mode?: 'to' | 'from') => void
  onAsk: (place: Place) => void
}

export default function PlaceDetails({
  place,
  saved,
  from,
  onBack,
  onSave,
  onShare,
  onCopy,
  onDirections,
  onAsk,
}: Props) {
  const distance = useMemo(() => (from ? formatDistance(haversine(from, place)) : null), [from, place])
  const category = prettyCategory(place.category)

  return (
    <div className="details">
      <div className="details__top">
        <button className="icon-btn" onClick={onBack} aria-label="Back to results">
          <ArrowLeftIcon size={18} />
        </button>
        <div className="details__top-actions">
          <button className="icon-btn" onClick={onShare} aria-label="Share place" title="Share">
            <ShareIcon size={17} />
          </button>
          <button
            className={`icon-btn ${saved ? 'is-saved' : ''}`}
            onClick={onSave}
            aria-label={saved ? 'Remove from saved' : 'Save place'}
            title={saved ? 'Saved' : 'Save'}
          >
            <BookmarkIcon size={17} filled={saved} />
          </button>
        </div>
      </div>

      <div className="details__hero">
        <div className="details__avatar">{iconFor(category)}</div>
        <div className="details__heading">
          <h2 className="details__name">{place.name}</h2>
          <div className="details__sub">
            {category && <span className="tag tag--accent">{category}</span>}
            {distance && <span className="tag tag--ghost">{distance} away</span>}
          </div>
        </div>
      </div>

      <p className="details__address">{place.address}</p>

      <div className="details__actions">
        <button className="action action--primary" onClick={() => onDirections('to')}>
          <DirectionsIcon size={18} />
          <span>Directions</span>
        </button>
        <button className="action" onClick={onSave}>
          {saved ? <StarIcon size={18} /> : <BookmarkIcon size={18} />}
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <button className="action" onClick={onShare}>
          <ShareIcon size={18} />
          <span>Share</span>
        </button>
      </div>

      <button className="ask-inline" onClick={() => onAsk(place)}>
        <SparkleIcon size={17} />
        <span>Ask Maps about {place.name.split(',')[0]}</span>
      </button>

      <div className="details__card">
        <button className="detail-row" onClick={onCopy}>
          <span className="detail-row__icon"><PinIcon size={16} /></span>
          <span className="detail-row__text">
            <span className="detail-row__label">Coordinates</span>
            <span className="detail-row__value">{formatCoords(place.lat, place.lng)}</span>
            <span className="detail-row__hint">
              {toDMS(place.lat, 'lat')} · {toDMS(place.lng, 'lng')}
            </span>
          </span>
          <span className="detail-row__cta"><CopyIcon size={15} /></span>
        </button>
        <button className="detail-row" onClick={() => onDirections('from')}>
          <span className="detail-row__icon"><DirectionsIcon size={16} /></span>
          <span className="detail-row__text">
            <span className="detail-row__label">Start here</span>
            <span className="detail-row__value">Use as the starting point</span>
          </span>
          <span className="detail-row__cta">›</span>
        </button>
      </div>

      <div className="details__footer">
        <span>Source · {place.source === 'ask' ? 'Ask Maps' : place.source === 'reverse' ? 'Map pin' : 'Mapbox'}</span>
        {place.mapboxId && <span className="details__id">{place.mapboxId.slice(0, 12)}…</span>}
      </div>
    </div>
  )
}
