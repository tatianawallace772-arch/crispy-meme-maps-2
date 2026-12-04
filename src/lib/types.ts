export type LngLat = { lng: number; lat: number }

export type PlaceSource = 'search' | 'reverse' | 'ask' | 'saved' | 'coordinate' | 'category'

export interface Place {
  id: string
  name: string
  address: string
  category?: string
  lng: number
  lat: number
  mapboxId?: string
  bbox?: [number, number, number, number]
  phone?: string
  website?: string
  source: PlaceSource
  note?: string
}

export type TravelMode = 'driving' | 'walking' | 'cycling'

export interface LineStringGeometry {
  type: 'LineString'
  coordinates: [number, number][]
}

export interface RouteStep {
  instruction: string
  distance: number
  duration: number
  maneuver: string
  modifier?: string
}

export interface RouteResult {
  distance: number
  duration: number
  geometry: LineStringGeometry
  steps: RouteStep[]
  mode: TravelMode
  alternatives: { distance: number; duration: number; geometry: LineStringGeometry }[]
}

export interface AskPlace {
  name: string
  address?: string
  lng: number
  lat: number
  note?: string
}

export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  places?: AskPlace[]
  pending?: boolean
  error?: boolean
  createdAt: number
}

export interface AskMapAction {
  center?: LngLat
  zoom?: number
  places?: AskPlace[]
  route?: { from: string; to: string; mode: TravelMode }
}

export interface MapViewState {
  lng: number
  lat: number
  zoom: number
  bearing: number
  pitch: number
}

export type StyleKey = 'streets' | 'satellite' | 'outdoors' | 'light' | 'dark' | 'night'

export interface SavedPlace extends Place {
  savedAt: number
}

export interface RecentSearch {
  query: string
  at: number
  place?: Place
}
