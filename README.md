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
- Hosts your Dappier Ask AI widget inside the app's Ask panel (iframe), with a one-click "open in new tab"
- Uses the widget link from Dappier directly, so answers, follow-ups, and styling stay in Dappier's hands
- Widget URL is configurable in Settings and via `VITE_ASK_WIDGET_URL`; no key or proxy is needed
- Answer → map parsing (`parseAskAnswer`, place extraction) is kept in `src/lib/ask.ts` for a future JSON endpoint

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
| `VITE_ASK_WIDGET_URL` | Ask Maps widget link (`https://…web.dappier.com/askai2/wd_…`) | the link in `src/lib/ask.ts` |
| `ASK_BASE_URL` | Optional JSON endpoint for the legacy `/api/ask` proxy | unset — the proxy is unused by the UI |

Both can be changed at runtime in **Settings** (stored in `localStorage`), which is useful when a token hits its rate limit or is domain-restricted. Settings → *Save & reload* applies them.

## Ask Maps: how the integration works

Dappier's Ask AI is a **hosted widget**, not a JSON API. The link you get from the Dappier dashboard
(`https://<tenant>.web.dappier.com/askai2/wd_…`) is the product itself; Dappier's own loader script mounts
that page in an iframe on publisher sites. Posting JSON to that URL only returns the page markup, which is why
a server-side proxy can never answer questions — every request "succeeds" with HTML and no text.

So the app embeds the widget:

1. **Embed** — `AskPanel` renders the widget URL in an iframe (`allow-scripts allow-same-origin allow-forms allow-popups`),
   so the widget keeps its own session, streaming, and styling.
2. **Configure** — the URL comes from `VITE_ASK_WIDGET_URL`, else the default in `src/lib/ask.ts`, and can be
   overridden in Settings (stored in `localStorage` as `arenamaps.ask.widget`).
3. **Fallback** — if the URL is empty the panel explains how to set it; the header and footer always offer
   "open in a new tab" for cases where a browser blocks third-party frames.
4. **Legacy path** — `api/ask.ts` + `server/askCore.ts` (shape probing, SSE/JSON normalisation, `ASK_BASE_URL`)
   are still in the repo for a real JSON endpoint, and `src/lib/ask.ts` still maps answers to map intents.

The API key/URL is never required in the browser to render the map, and all user data (saved places, recents, theme, token overrides) stays in `localStorage`.

## Deploying

The repo is Vercel-ready:

- `vercel.json` pins the Vite framework, build command, output directory, and a 60s max duration for `api/ask`
- `api/ask.ts` is an optional serverless proxy around `server/askCore.ts` (unused by the widget-based UI)
- `api/config.ts` hands the browser the public token at runtime, so an env var change doesn't require a code change
- Add `VITE_MAPBOX_TOKEN` in the Vercel project (Production + Preview) before the first build; without it the deployed app shows the token setup screen
- `VITE_ASK_WIDGET_URL` is optional; set it to your own Dappier widget link. `ASK_BASE_URL` only affects the legacy proxy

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

The UI smoke test stubs the Mapbox GL module and network, then drives the real React tree: opening Ask and asserting the embedded widget, opening place details, computing a route with mocked Directions, saving a place, searching, and toggling the theme.

## Notes & limits

- Transit, traffic-aware ETAs, and street-level imagery are not exposed by the current product scope. Driving directions use the standard profile rather than `driving-traffic`.
- Search Box and Directions require the Mapbox token to have the corresponding scopes enabled. Geocoding is used automatically as a fallback when POI search isn't available on a token.
- Ask Maps renders Dappier's widget in an iframe, so its answers cannot be parsed into map pins. If you need map actions driven by AI answers, point `ASK_BASE_URL` at an endpoint that returns the `{say, places[], route}` JSON contract and wire the panel back to `/api/ask`.
