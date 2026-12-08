import type { Database } from 'bun:sqlite'
import type { ApiErrorCode } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'

import type { Env } from './env'

export type Deps = { env: Env; db: Database; now: () => number }

type Server = { requestIP?: (request: Request) => { address: string } | null }

const RATE_LIMIT = 120
const RATE_WINDOW_MS = 60_000
const BODY_LIMIT_BYTES = 16 * 1024

const fail = (c: Context, status: 404 | 413 | 429 | 500, error: ApiErrorCode, message: string) =>
  c.json({ error, message }, status)

/**
 * A fixed window shared by all keys: every count resets at the end of the window, so the Map never grows without
 * limit. Ceiling: a client can send up to twice the limit across a window edge; a sliding window fixes that.
 */
function createRateLimiter(now: () => number) {
  let windowStart = now()
  let counts = new Map<string, number>()
  return (key: string): boolean => {
    if (now() - windowStart >= RATE_WINDOW_MS) {
      windowStart = now()
      counts = new Map()
    }
    const count = (counts.get(key) ?? 0) + 1
    counts.set(key, count)
    return count <= RATE_LIMIT
  }
}

/**
 * The rate limit key. A signed-in request counts per session token, because people at one venue share one Wi-Fi
 * address. Other requests count per client address: the last x-forwarded-for hop, which the host's proxy adds, else
 * the socket address.
 */
function clientKey(c: Context<{ Bindings: Server }>): string {
  const token = c.req.header('authorization')
  if (token) return `token:${token}`
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return `ip:${forwarded.split(',').at(-1)?.trim()}`
  return `ip:${c.env?.requestIP?.(c.req.raw)?.address ?? 'unknown'}`
}

/** The HTTP app: limits first, then routes. The log line never holds a body, a header value or a query string. */
export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Server }>()
  const allow = createRateLimiter(deps.now)

  app.use(async (c, next) => {
    const started = performance.now()
    await next()
    console.log(`${c.req.method} ${c.req.path} ${c.res.status} ${(performance.now() - started).toFixed(0)}ms`)
  })
  app.use(async (c, next) => {
    if (!allow(clientKey(c))) return fail(c, 429, 'rate_limited', 'Too many requests. Wait one minute.')
    await next()
  })
  app.use(
    bodyLimit({
      maxSize: BODY_LIMIT_BYTES,
      onError: (c) => fail(c, 413, 'payload_too_large', 'The body is larger than 16 KB.'),
    }),
  )

  app.get('/health', (c) => c.json({ ok: true }))

  app.notFound((c) => fail(c, 404, 'not_found', `No route for ${c.req.method} ${c.req.path}`))
  app.onError((error, c) => {
    console.error(error)
    return fail(c, 500, 'internal', 'Internal error.')
  })
  return app
}
