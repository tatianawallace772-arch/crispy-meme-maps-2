/**
 * Shared "Ask Maps" upstream client.
 *
 * The workflow endpoint does not publish a request schema, so we probe a small
 * set of common shapes (query / message / prompt / input / text) until one is
 * accepted, then remember the winner. Responses are normalised from JSON, SSE,
 * NDJSON or plain text into a single `answer` string.
 */

export const DEFAULT_ASK_URL =
  'https://askmapsonm990.web.dappier.com/askai2/wd_01m91bv07ve5t9wdfa0e795gvn'

export interface AskTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface AskInput {
  query: string
  history?: AskTurn[]
  context?: Record<string, unknown>
}

export interface AskAnswer {
  answer: string
  transport: string
  shape: number
  status: number
  raw?: unknown
}

type BodyShape = (input: AskInput) => Record<string, unknown>

const SHAPES: { name: string; method: 'POST' | 'GET'; toBody: BodyShape }[] = [
  {
    name: 'query',
    method: 'POST',
    toBody: (i) => ({ query: i.query, messages: i.history ?? [], context: i.context ?? {} }),
  },
  {
    name: 'message',
    method: 'POST',
    toBody: (i) => ({ message: i.query, history: i.history ?? [], context: i.context ?? {} }),
  },
  {
    name: 'query-plain',
    method: 'POST',
    toBody: (i) => ({ query: i.query }),
  },
  {
    name: 'prompt',
    method: 'POST',
    toBody: (i) => ({ prompt: i.query }),
  },
  {
    name: 'input',
    method: 'POST',
    toBody: (i) => ({ input: i.query }),
  },
  {
    name: 'text',
    method: 'POST',
    toBody: (i) => ({ text: i.query }),
  },
  { name: 'query-string', method: 'GET', toBody: (i) => ({ q: i.query }) },
]

let preferredShape = 0

export function askUrl(): string {
  const env = typeof process !== 'undefined' ? process.env?.ASK_BASE_URL : undefined
  return (env || DEFAULT_ASK_URL).trim()
}

const TEXT_KEYS = [
  'answer',
  'response',
  'reply',
  'message',
  'text',
  'content',
  'output_text',
  'completion',
  'result',
  'output',
  'data',
  'body',
  'generated_text',
  'choices',
]

function isPrimitiveText(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

/** Recursively pull the most plausible answer string out of an arbitrary payload. */
export function extractAnswer(payload: unknown, depth = 0): string {
  if (payload == null) return ''
  if (typeof payload === 'string') return payload
  if (typeof payload === 'number' || typeof payload === 'boolean') return String(payload)
  if (depth > 6) return ''
  if (Array.isArray(payload)) {
    const parts = payload
      .map((p) => extractAnswer(p, depth + 1))
      .filter((p) => p && p.trim().length)
    return parts.join('\n')
  }
  if (typeof payload !== 'object') return ''
  const obj = payload as Record<string, unknown>

  // OpenAI / Anthropic-ish chat completions
  const choices = obj.choices
  if (Array.isArray(choices) && choices.length) {
    const c = choices[0] as any
    const text =
      (typeof c?.message?.content === 'string' && c.message.content) ||
      (Array.isArray(c?.message?.content)
        ? c.message.content.map((part: any) => part?.text ?? '').join('')
        : '') ||
      (typeof c?.delta?.content === 'string' && c.delta.content) ||
      (typeof c?.text === 'string' && c.text) ||
      ''
    if (text.trim()) return text
  }

  for (const key of TEXT_KEYS) {
    if (!(key in obj)) continue
    const value = obj[key]
    if (isPrimitiveText(value)) return value
    const nested = extractAnswer(value, depth + 1)
    if (nested.trim()) return nested
  }

  // Last resort: the longest string anywhere in the object.
  let best = ''
  for (const value of Object.values(obj)) {
    if (isPrimitiveText(value) && value.length > best.length && value.length > 24) best = value
  }
  if (best) return best
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      const nested = extractAnswer(value, depth + 1)
      if (nested.length > best.length) best = nested
    }
  }
  return best
}

function sseToText(body: string): string {
  let out = ''
  const lines = body.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const data = trimmed.slice(5).trim()
    if (!data || data === '[DONE]') continue
    try {
      const parsed = JSON.parse(data)
      const chunk =
        parsed?.choices?.[0]?.delta?.content ??
        parsed?.choices?.[0]?.text ??
        parsed?.token ??
        parsed?.delta ??
        extractAnswer(parsed)
      if (typeof chunk === 'string') out += chunk
    } catch {
      out += data
    }
  }
  return out
}

function normaliseBody(contentType: string, body: string): { answer: string; raw: unknown } {
  const ct = contentType.toLowerCase()
  const trimmed = body.trim()
  if (!trimmed) return { answer: '', raw: body }
  if (ct.includes('event-stream') || /^data:\s?/m.test(trimmed)) {
    return { answer: sseToText(trimmed), raw: trimmed.slice(0, 2000) }
  }
  if (ct.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed)
      return { answer: extractAnswer(parsed), raw: parsed }
    } catch {
      // Maybe newline-delimited JSON chunks
      const chunks = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith('{'))
      if (chunks.length > 1) {
        let acc = ''
        for (const line of chunks) {
          try {
            acc += extractAnswer(JSON.parse(line))
          } catch {
            /* skip */
          }
        }
        if (acc.trim()) return { answer: acc, raw: trimmed.slice(0, 2000) }
      }
    }
  }
  if (/^<!doctype html/i.test(trimmed) || /^<html/i.test(trimmed)) {
    return { answer: '', raw: trimmed.slice(0, 500) }
  }
  // Markdown / HTML / plain text
  const stripped = trimmed
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
  return { answer: stripped, raw: body.slice(0, 2000) }
}

async function attempt(
  shapeIndex: number,
  input: AskInput,
  signal?: AbortSignal,
  timeoutMs = 45_000,
): Promise<AskAnswer> {
  const shape = SHAPES[shapeIndex]
  const base = askUrl()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)

  try {
    let url = base
    const init: RequestInit = { method: shape.method, signal: controller.signal }
    if (shape.method === 'GET') {
      const params = new URLSearchParams()
      for (const [k, v] of Object.entries(shape.toBody(input))) {
        params.set(k, String(v))
      }
      url = `${base}${base.includes('?') ? '&' : '?'}${params.toString()}`
      init.headers = { accept: 'application/json, text/event-stream, text/plain, */*' }
    } else {
      init.headers = {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream, text/plain, */*',
      }
      init.body = JSON.stringify(shape.toBody(input))
    }

    const res = await fetch(url, init)
    const text = await res.text()
    if (!res.ok) {
      throw Object.assign(new Error(`Ask API responded ${res.status}`), {
        status: res.status,
        detail: text.slice(0, 400),
      })
    }
    const { answer, raw } = normaliseBody(res.headers.get('content-type') ?? '', text)
    if (!answer.trim()) {
      throw Object.assign(new Error('Ask API returned an empty answer'), {
        status: res.status,
        detail: text.slice(0, 400),
      })
    }
    return { answer: answer.trim(), transport: shape.name, shape: shapeIndex, status: res.status, raw }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/** Try the last known-good shape first, then the rest. */
export async function askUpstream(input: AskInput, signal?: AbortSignal): Promise<AskAnswer> {
  const order = [preferredShape, ...SHAPES.keys()].filter(
    (v, i, arr) => arr.indexOf(v) === i,
  ) as number[]
  const errors: string[] = []

  for (const index of order) {
    try {
      const result = await attempt(index, input, signal)
      preferredShape = index
      return result
    } catch (err) {
      const status = (err as any)?.status
      const name = (err as Error)?.name
      if (name === 'AbortError') throw err
      errors.push(`${SHAPES[index].name}: ${(err as Error).message}`)
      // 2xx-with-empty-body is worth retrying with another shape; auth errors are not.
      if (status === 401 || status === 403 || status === 404) continue
    }
  }

  const detail = errors.join(' · ')
  throw Object.assign(new Error(`Ask Maps upstream unavailable. ${detail}`), {
    status: 502,
    detail,
    attempts: errors,
  })
}
