/**
 * Exposes the public, non-secret runtime configuration the browser needs.
 * The Mapbox token is a public `pk.*` token by design — keeping it here means a
 * deployment only needs the env var set in Vercel, with no rebuild required.
 */
export default function handler(req: any, res: any) {
  res.statusCode = 200
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'public, max-age=60, s-maxage=300')
  res.end(
    JSON.stringify({
      mapboxToken: (process.env.VITE_MAPBOX_TOKEN || process.env.MAPBOX_TOKEN || '').trim(),
      askProxy: true,
    }),
  )
}
