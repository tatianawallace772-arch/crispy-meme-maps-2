import { askUpstream } from '../server/askCore'

export const config = { maxDuration: 60 }

function send(res: any, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readBody(req: any): Promise<any> {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body)
    } catch {
      return { query: req.body }
    }
  }
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk))
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return {}
  }
}

function configPayload() {
  return {
    mapboxToken: (process.env.VITE_MAPBOX_TOKEN || process.env.MAPBOX_TOKEN || '').trim(),
    askProxy: true,
  }
}

export default async function handler(req: any, res: any) {
  const requestUrl = new URL(req.url ?? '/api/ask', 'http://localhost')
  // `/api/ask?mode=config` is a fallback for `/api/config` (see main.tsx).
  if (requestUrl.searchParams.get('mode') === 'config') {
    send(res, 200, configPayload())
    return
  }
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.setHeader('allow', 'POST, GET, OPTIONS')
    res.end()
    return
  }
  if (req.method !== 'POST' && req.method !== 'GET') {
    send(res, 405, { error: 'Method not allowed' })
    return
  }
  try {
    const body = req.method === 'GET' ? {} : await readBody(req)
    const url = new URL(req.url ?? '/api/ask', 'http://localhost')
    const query = String(body?.query ?? body?.message ?? body?.prompt ?? url.searchParams.get('q') ?? '').trim()
    if (!query) {
      send(res, 400, { error: 'A "query" string is required.' })
      return
    }
    const result = await askUpstream({
      query,
      history: Array.isArray(body?.history) ? body.history.slice(-10) : undefined,
      context: body?.context && typeof body.context === 'object' ? body.context : undefined,
    })
    send(res, 200, {
      answer: result.answer,
      transport: result.transport,
      shape: result.shape,
      upstreamStatus: result.status,
    })
  } catch (err: any) {
    send(res, err?.status ?? 502, {
      error: err?.message ?? 'Ask Maps request failed',
      detail: err?.detail,
      attempts: err?.attempts,
    })
  }
}
