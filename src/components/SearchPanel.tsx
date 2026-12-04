import { useEffect, useMemo, useRef, useState } from 'react'
import type { LngLat, Place, RecentSearch, SavedPlace } from '../lib/types'
import { EXPLORE_CATEGORIES, prettyCategory, suggestPlaces, type SuggestionItem } from '../lib/mapbox'
import { formatDistance, haversine } from '../lib/geo'
import {
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  LocateIcon,
  PinIcon,
  SearchIcon,
  SettingsIcon,
  SparkleIcon,
  StarIcon,
  TrashIcon,
  MoonIcon,
  SunIcon,
  SpinnerIcon,
} from './Icons'

export type PanelTab = 'explore' | 'recents' | 'saved'

interface Props {
  query: string
  onQueryChange: (value: string) => void
  onSearch: (term: string) => void
  onSuggestionPick: (suggestion: SuggestionItem) => void
  results: Place[]
  searching: boolean
  searchedTerm: string
  proximity: LngLat | null
  activeId: string | null
  onHoverResult: (id: string | null) => void
  onOpenPlace: (place: Place) => void
  tab: PanelTab
  onTabChange: (tab: PanelTab) => void
  recents: RecentSearch[]
  saved: SavedPlace[]
  onClearRecents: () => void
  onOpenSaved: (place: SavedPlace) => void
  onRemoveSaved: (place: SavedPlace) => void
  onCategory: (categoryId: string) => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onOpenSettings: () => void
  userLocation: LngLat | null
  onLocate: () => void
  locating: boolean
  onAsk: (seed?: string) => void
  onClearResults: () => void
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

export default function SearchPanel(props: Props) {
  const {
    query,
    onQueryChange,
    onSearch,
    onSuggestionPick,
    results,
    searching,
    searchedTerm,
    proximity,
    activeId,
    onHoverResult,
    onOpenPlace,
    tab,
    onTabChange,
    recents,
    saved,
    onClearRecents,
    onOpenSaved,
    onRemoveSaved,
    onCategory,
    theme,
    onToggleTheme,
    onOpenSettings,
    userLocation,
    onLocate,
    locating,
    onAsk,
    onClearResults,
  } = props

  const [focused, setFocused] = useState(false)
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([])
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const debouncedQuery = useDebounced(query, 220)

  useEffect(() => {
    const term = debouncedQuery.trim()
    if (term.length < 2) {
      setSuggestions([])
      setSuggestLoading(false)
      return
    }
    const controller = new AbortController()
    setSuggestLoading(true)
    suggestPlaces(term, proximity ?? undefined, controller.signal)
      .then((next) => {
        setSuggestions(next)
        setActiveIndex(-1)
      })
      .catch(() => setSuggestions([]))
      .finally(() => setSuggestLoading(false))
    return () => controller.abort()
  }, [debouncedQuery, proximity?.lng, proximity?.lat])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((event.key === '/' && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const showSuggestions = focused && suggestions.length > 0
  const center = proximity

  const distanceLabel = useMemo(() => {
    return (place: Place) => (center ? formatDistance(haversine(center, place)) : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.lng, center?.lat])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (activeIndex >= 0 && suggestions[activeIndex]) {
        onSuggestionPick(suggestions[activeIndex])
        setFocused(false)
      } else if (query.trim()) {
        onSearch(query.trim())
        setFocused(false)
      }
    } else if (event.key === 'Escape') {
      setFocused(false)
      setActiveIndex(-1)
      inputRef.current?.blur()
    }
  }

  return (
    <div className="panel__head">
      <div className="brand">
        <div className="brand__mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="19" height="19">
            <path d="M12 2.6c-3.9 0-7 3.1-7 7 0 5.2 7 11.8 7 11.8s7-6.6 7-11.8c0-3.9-3.1-7-7-7Z" fill="currentColor" />
            <circle cx="12" cy="9.6" r="2.6" fill="#fff" />
          </svg>
        </div>
        <div className="brand__text">
          <span className="brand__name">Arena Maps</span>
          <span className="brand__tag">maps, with an answer</span>
        </div>
        <div className="brand__actions">
          <button className="icon-btn" onClick={onToggleTheme} aria-label="Toggle dark mode" title="Toggle theme">
            {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>
          <button className="icon-btn" onClick={onOpenSettings} aria-label="Settings" title="Settings">
            <SettingsIcon size={18} />
          </button>
        </div>
      </div>

      <div className={`searchbox ${focused ? 'is-focused' : ''}`}>
        <SearchIcon size={19} className="searchbox__icon" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 140)}
          onKeyDown={handleKeyDown}
          placeholder="Search places, addresses, or ask anything"
          aria-label="Search"
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button
            className="searchbox__clear"
            onClick={() => {
              onQueryChange('')
              setSuggestions([])
              inputRef.current?.focus()
            }}
            aria-label="Clear search"
          >
            <CloseIcon size={16} />
          </button>
        ) : (
          <kbd className="searchbox__kbd">⌘K</kbd>
        )}
        {suggestLoading && <span className="searchbox__spinner"><SpinnerIcon size={16} /></span>}

        {showSuggestions && (
          <div className="suggestions">
            {suggestions.map((s, index) => (
              <button
                key={`${s.id}-${index}`}
                className={`suggestion ${index === activeIndex ? 'is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSuggestionPick(s)
                  setFocused(false)
                }}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className="suggestion__icon">{s.category ? iconFor(s.category) : <PinIcon size={16} />}</span>
                <span className="suggestion__text">
                  <span className="suggestion__name">{s.name}</span>
                  {s.placeFormatted && <span className="suggestion__meta">{s.placeFormatted}</span>}
                </span>
                <ChevronRightIcon size={15} className="suggestion__chev" />
              </button>
            ))}
            <button
              className="suggestion suggestion--search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSearch(query.trim())
                setFocused(false)
              }}
            >
              <span className="suggestion__icon"><SearchIcon size={16} /></span>
              <span className="suggestion__text">
                <span className="suggestion__name">Search for “{query.trim()}”</span>
              </span>
              <ChevronRightIcon size={15} className="suggestion__chev" />
            </button>
          </div>
        )}
      </div>

      {results.length > 0 && (
        <div className="result-head">
          <span>
            {results.length} result{results.length > 1 ? 's' : ''}
            {searchedTerm ? ` for “${searchedTerm}”` : ''}
          </span>
          <button className="link-btn" onClick={onClearResults}>
            Clear
          </button>
        </div>
      )}

      <div className="tabs" role="tablist">
        {(
          [
            ['explore', 'Explore'],
            ['recents', 'Recent'],
            ['saved', `Saved${saved.length ? ` · ${saved.length}` : ''}`],
          ] as [PanelTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'is-active' : ''}`}
            onClick={() => onTabChange(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="panel__scroll">
        {searching && (
          <div className="results">
            {[0, 1, 2, 3].map((i) => (
              <div className="result result--skeleton" key={i}>
                <span className="result__badge skeleton-box" />
                <span className="result__body">
                  <span className="skeleton-line" style={{ width: `${62 - i * 8}%` }} />
                  <span className="skeleton-line skeleton-line--short" style={{ width: `${44 - i * 4}%` }} />
                </span>
              </div>
            ))}
          </div>
        )}

        {!searching && results.length > 0 && (
          <div className="results">
            {results.map((place, index) => (
              <button
                key={`${place.id}-${index}`}
                className={`result ${activeId === place.id ? 'is-active' : ''}`}
                onMouseEnter={() => onHoverResult(place.id)}
                onMouseLeave={() => onHoverResult(null)}
                onClick={() => onOpenPlace(place)}
              >
                <span className="result__badge">{index + 1}</span>
                <span className="result__body">
                  <span className="result__name">{place.name}</span>
                  <span className="result__meta">{place.address}</span>
                  <span className="result__tags">
                    {place.category && <span className="tag">{prettyCategory(place.category)}</span>}
                    <span className="tag tag--ghost">{distanceLabel(place)}</span>
                  </span>
                </span>
                <ChevronRightIcon size={16} className="result__chev" />
              </button>
            ))}
          </div>
        )}

        {!searching && !results.length && tab === 'explore' && (
          <>
            <button className="ask-card" onClick={() => onAsk()}>
              <span className="ask-card__glow" aria-hidden />
              <span className="ask-card__icon"><SparkleIcon size={20} /></span>
              <span className="ask-card__text">
                <strong>Ask Maps anything</strong>
                <span>“Best coffee near me?” · “Plan my afternoon”</span>
              </span>
              <ChevronRightIcon size={16} />
            </button>

            <div className="section">
              <h3 className="section__title">Discover nearby</h3>
              <div className="category-grid">
                {EXPLORE_CATEGORIES.map((cat) => (
                  <button key={cat.id} className="category" onClick={() => onCategory(cat.id)}>
                    <span className="category__emoji">{cat.emoji}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="section">
              <h3 className="section__title">Quick routes</h3>
              <div className="chip-row">
                <button className="chip" onClick={() => onAsk('Plan a 3-hour afternoon around here')}>
                  <ClockIcon size={14} /> Half-day plan
                </button>
                <button className="chip" onClick={() => onAsk('Where should I eat within walking distance?')}>
                  <StarIcon size={14} /> Walkable eats
                </button>
                <button className="chip" onClick={onLocate}>
                  <LocateIcon size={14} /> {locating ? 'Locating…' : userLocation ? 'Back to me' : 'Find me'}
                </button>
              </div>
            </div>

            {recents.length > 0 && (
              <div className="section">
                <h3 className="section__title">Jump back in</h3>
                <div className="recent-list">
                  {recents.slice(0, 3).map((recent) => (
                    <button key={recent.query} className="recent" onClick={() => onSearch(recent.query)}>
                      <ClockIcon size={15} />
                      <span className="recent__text">{recent.query}</span>
                      <ChevronRightIcon size={14} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {!searching && !results.length && tab === 'recents' && (
          <div className="section">
            <div className="section__row">
              <h3 className="section__title">Recent searches</h3>
              {recents.length > 0 && (
                <button className="link-btn" onClick={onClearRecents}>
                  <TrashIcon size={14} /> Clear
                </button>
              )}
            </div>
            {recents.length === 0 ? (
              <EmptyState
                title="No searches yet"
                body="Your searches show up here. Try “coffee near me” or drop a pin on the map."
              />
            ) : (
              <div className="recent-list">
                {recents.map((recent) => (
                  <button
                    key={`${recent.query}-${recent.at}`}
                    className="recent"
                    onClick={() => (recent.place ? onOpenSaved({ ...recent.place, savedAt: 0 }) : onSearch(recent.query))}
                  >
                    <ClockIcon size={15} />
                    <span className="recent__text">{recent.query}</span>
                    <ChevronRightIcon size={14} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!searching && !results.length && tab === 'saved' && (
          <div className="section">
            <h3 className="section__title">Saved places</h3>
            {saved.length === 0 ? (
              <EmptyState
                title="Nothing saved yet"
                body="Tap Save on any place to keep it here — saved spots stay on this device."
              />
            ) : (
              <div className="results">
                {saved.map((place) => (
                  <div className="result result--row" key={place.id}>
                    <button className="result__main" onClick={() => onOpenSaved(place)}>
                      <span className="result__badge result__badge--saved">
                        <StarIcon size={14} />
                      </span>
                      <span className="result__body">
                        <span className="result__name">{place.name}</span>
                        <span className="result__meta">{place.address}</span>
                      </span>
                    </button>
                    <button
                      className="icon-btn icon-btn--danger"
                      onClick={() => onRemoveSaved(place)}
                      aria-label={`Remove ${place.name}`}
                    >
                      <TrashIcon size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <div className="empty__icon"><PinIcon size={22} /></div>
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}

export function iconFor(category?: string): string {
  const value = (category ?? '').toLowerCase()
  if (/restaurant|food|dining|eatery|meal/.test(value)) return '🍽️'
  if (/cafe|coffee|bakery|tea/.test(value)) return '☕'
  if (/bar|pub|brewery|night|wine|cocktail/.test(value)) return '🍸'
  if (/hotel|motel|inn|lodging|resort/.test(value)) return '🛏️'
  if (/grocery|supermarket|market|convenience/.test(value)) return '🛒'
  if (/park|garden|trail|nature|outdoor/.test(value)) return '🌳'
  if (/museum|art|gallery|culture/.test(value)) return '🏛️'
  if (/gas|fuel|petrol/.test(value)) return '⛽'
  if (/pharmacy|drug|medical|hospital|clinic/.test(value)) return '💊'
  if (/atm|bank|finance/.test(value)) return '💵'
  if (/gym|fitness|sport/.test(value)) return '🏋️'
  if (/school|university|college|education/.test(value)) return '🎓'
  if (/address|street|road/.test(value)) return '📍'
  if (/city|town|locality|place/.test(value)) return '🏙️'
  return '📍'
}
