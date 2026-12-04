# Arena Maps

A fast, Google-Maps-style web map built on **Mapbox GL JS** with an **AI copilot** ("Ask Maps") that answers questions about places and drops them on the map.

![stack](https://img.shields.io/badge/React-18-149eca) ![stack](https://img.shields.io/badge/Vite-6-646cff) ![stack](https://img.shields.io/badge/Mapbox%20GL-3-4264fb)

## What's inside

**Map**
- Vector basemap with six styles (Streets, Satellite, Outdoors, Light, Dark, Night drive) and live thumbnails
- 3D tilt toggle, compass reset, zoom controls, scale bar, attribution
- Click anywhere to drop a pin and reverse-geocode it
- Shareable URL state (`#ll=…&z=…&s=…&pin=…`) that restores the exact view
- Light/dark UI theme that also switches the basemap style

**Search**
- Debounced autocomplete (Mapbox Search Box with a geocoding fallback)
- POI-aware results with category, address, and distance from the map center
- Explore categories (restaurants, coffee, bars, hotels, groceries, parks, museums, gas, pharmacy, ATMs)
- Recent searches and saved places stored locally

**Place details**
- Category icon, address, coordinates (decimal + DMS), one-tap copy
- Directions, save/bookmark, share (Web Share API on mobile, clipboard elsewhere)
- "Ask Maps about this place" shortcut

**Directions**
- Driving, walking, and cycling profiles via the Mapbox Directions API
- Route drawn with casing and alternates; A/B endpoint pins
- Duration/distance summary, alternative routes, turn-by-turn steps with maneuver icons
- Auto-prompts for your location when no origin is set; "use my location" and swap

**Ask Maps**
- Chat UI with markdown rendering, typing indicator, retry, and follow-up chips
- Sends map context (center, zoom, style, visible places) with each question
- Parses answers for structured map actions (`places`, `center`, `zoom`, `route`) and falls back to geocoding place names found in the prose
- Results become numbered pins, auto-fit the map, and can be opened or routed to in one tap
- Resilient transport: server proxy first, direct browser call second, with an explicit error + retry state

## Quick start

```bash
npm install
cp .env.example .env   # add your Mapbox public token (pk.*)
npm run dev            # http://localhost:5173
```

No token handy? The app still runs: it opens a one-time setup screen where you can paste a token (kept in `localStorage`), or you can skip and explore the UI.

Build and preview:

```bash
npm run build
npm run preview
```

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_MAPBOX_TOKEN` | Mapbox public token (`pk.*`) for tiles, geocoding, and directions | none — the app shows a token setup screen |
| `VITE_ASK_BASE_URL` | Ask Maps workflow endpoint | the workflow URL in `src/lib/ask.ts` |
| `ASK_BASE_URL` | Server-side override for the same workflow (Vercel function) | derived from `VITE_ASK_BASE_URL` / default |

Both can be changed at runtime in **Settings** (stored in `localStorage`), which is useful when a token hits its rate limit or is domain-restricted. Settings → *Save & reload* applies them.

## Ask Maps: how the integration works

The workflow endpoint doesn't publish a request schema, so the client and the proxy are deliberately tolerant:

1. **Request shapes** — probes `{query}` / `{message}` / `{prompt}` / `{input}` / `{text}` (plus `messages` history and a `context` object) and remembers whichever the endpoint accepts.
2. **Response formats** — normalises JSON, OpenAI-style `choices[].message.content`, nested `data.answer`, SSE (`data:` chunks), NDJSON, and plain text/markdown.
3. **Map actions** — extracts ` ```json {say, places[], center, zoom, route} ``` ` blocks or `[[map: {...}]]` directives. If the answer is prose, place names are extracted heuristically, geocoded near the current view, and verified against the text.
4. **Transport** — `/api/ask` (Vercel function or Vite middleware) keeps the upstream URL server-side and avoids CORS; if the proxy is unavailable the browser calls the workflow directly.

The API key/URL is never required in the browser to render the map, and all user data (saved places, recents, theme, token overrides) stays in `localStorage`.

## Deploying

The repo is Vercel-ready:

- `vercel.json` pins the Vite framework, build command, output directory, and a 60s max duration for `api/ask`
- `api/ask.ts` is a serverless proxy around `server/askCore.ts` (shared with the dev middleware)
- `api/config.ts` hands the browser the public token at runtime, so an env var change doesn't require a code change
- Add `VITE_MAPBOX_TOKEN` in the Vercel project (Production + Preview) before the first build; without it the deployed app shows the token setup screen
- `ASK_BASE_URL` can be set server-side to point the proxy at a different workflow

## Architecture

```
api/ask.ts                 Vercel serverless Ask proxy
server/askCore.ts          Upstream probing + response normalisation (shared)
server/askMiddleware.ts    Same /api/ask contract for vite dev/preview
src/App.tsx                State machine: search, routing, ask, sharing, persistence
src/components/MapCanvas    Mapbox GL lifecycle, markers, route layers, geolocate halo
src/components/SearchPanel  Search, suggestions, explore/recents/saved tabs
src/components/PlaceDetails Place card and actions
src/components/DirectionsPanel  Place inputs, modes, alternatives, steps
src/components/AskPanel     Chat, markdown, place chips, retry
src/components/MapControls  Zoom, styles, 3D, locate, share
src/lib/mapbox.ts          Geocoding, Search Box, Directions, styles
src/lib/ask.ts             Ask transport + answer → map intent parsing
src/lib/geo.ts             Distance/duration formatting, bounds, coordinates
src/lib/storage.ts         localStorage persistence
src/lib/urlState.ts        Deep-link/hash state
tests/                     Logic tests + jsdom UI smoke test (stubbed Mapbox)
```

## Tests

```bash
npm test          # logic suite + jsdom UI smoke test
npm run test:logic
npm run test:ui
```

The UI smoke test stubs the Mapbox GL module and network, then drives the real React tree: opening Ask, failing and retrying a request, rendering places, opening details, computing a route with mocked Directions, saving a place, searching, and toggling the theme.

## Notes & limits

- Transit, traffic-aware ETAs, and street-level imagery are not exposed by the current product scope. Driving directions use the standard profile rather than `driving-traffic`.
- Search Box and Directions require the Mapbox token to have the corresponding scopes enabled. Geocoding is used automatically as a fallback when POI search isn't available on a token.
- The Ask workflow's answer quality and map actions depend on what that workflow returns; the UI degrades to prose plus geocoded guesses when no structured output is present.
