import type { Plugin } from 'vite'
import { askUpstream } from './askCore'

/** Serves the same /api/ask contract that the Vercel function provides, in dev/preview. */
export function askMiddleware(): Plugin {
  return {
    name: 'arena-maps-ask-proxy',
    configureServer(server) {
      server.middlewares.use('/api/config', (_req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(
          JSON.stringify({
            mapboxToken: (process.env.VITE_MAPBOX_TOKEN || '').trim(),
            askProxy: true,
          }),
        )
      })

      server.middlewares.use('/api/ask', async (req, res) => {
        if (req.url?.includes('mode=config')) {
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(
            JSON.stringify({
              mapboxToken: (process.env.VITE_MAPBOX_TOKEN || '').trim(),
              askProxy: true,
            }),
          )
          return
        }
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(Buffer.from(chunk as any))
        const raw = Buffer.concat(chunks).toString('utf8')
        let body: any = {}
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          body = { query: raw }
        }
        const query = String(body.query ?? body.message ?? '').trim()
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        if (!query) {
          res.statusCode = 400
          res.end(JSON.stringify({ error: 'A "query" string is required.' }))
          return
        }
        try {
          const result = await askUpstream({
            query,
            history: Array.isArray(body.history) ? body.history.slice(-10) : undefined,
            context: body.context && typeof body.context === 'object' ? body.context : undefined,
          })
          res.statusCode = 200
          res.end(
            JSON.stringify({
              answer: result.answer,
              transport: result.transport,
              shape: result.shape,
              upstreamStatus: result.status,
            }),
          )
        } catch (err: any) {
          res.statusCode = err?.status ?? 502
          res.end(
            JSON.stringify({
              error: err?.message ?? 'Ask Maps request failed',
              detail: err?.detail,
            }),
          )
        }
      })
    },
  }
}
