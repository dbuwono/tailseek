import type { Database } from 'bun:sqlite'
import type { ConfigResponse } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { routePath } from 'hono/route'

import { authRoutes } from './auth/routes'
import { readSession, sessionToken } from './auth/sessions'
import type { Chain } from './chain'
import { dmRoutes } from './dm/routes'
import type { Env } from './env'
import { fail, gone } from './http'
import { exploreRoutes } from './explore/routes'
import { UpstreamError } from './metrics/coingecko'
import type { Metrics } from './metrics/engine'
import type { Live } from './rooms/live'
import { questRoutes } from './quests/routes'
import { demoRoutes } from './rooms/demo'
import { recapRoutes } from './rooms/recap'
import { roomRoutes } from './rooms/routes'
import { safetyRoutes } from './safety/routes'
import { networkRoutes } from './network/routes'
import type { MemoCheck } from './social/memo'
import { feedRoutes } from './social/feed'
import { profileRoutes } from './social/profile'
import { socialRoutes } from './social/routes'
import type { Hub, SocketData } from './ws/hub'

export type Deps = {
  env: Env
  db: Database
  now: () => number
  chain: Chain
  metrics: Metrics
  hub: Hub
  live: Live
  memos: MemoCheck
  /** Runs `run` once after `ms`: the demo crew's waves. Tests pass their own. */
  later: (run: () => void, ms: number) => void
}

type Server = {
  requestIP?: (request: Request) => { address: string } | null
  upgrade?: (request: Request, options: { data: SocketData }) => boolean
}

const RATE_LIMIT = 120
const RATE_WINDOW_MS = 60_000
const BODY_LIMIT_BYTES = 16 * 1024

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
 * The rate limit key. A request with a live session (the bearer header, or the token of a WebSocket upgrade) counts per
 * profile, because people at one venue share one Wi-Fi address, and one profile with many sessions still has one limit.
 * Every other request counts per client address: the last x-forwarded-for hop, which the host's proxy adds, else the
 * socket address. Thus a made-up token gets no limit of its own. Ceiling: the x-forwarded-for hop is only true behind a proxy that appends it.
 */
function clientKey(c: Context<{ Bindings: Server }>, db: Database, now: number): string {
  const token = sessionToken(c)
  const session = token ? readSession(db, token, now) : null
  if (session && !session.expired) return `profile:${session.profile.id}`
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return `ip:${forwarded.split(',').at(-1)?.trim()}`
  return `ip:${c.env?.requestIP?.(c.req.raw)?.address ?? 'unknown'}`
}

/**
 * The HTTP app: limits first, then routes. The log line names the route pattern, such as `/rooms/:id/join`: never a
 * room ID (a private room ID is its access key), a body, a header value or a query string.
 */
export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Server }>()
  const allow = createRateLimiter(deps.now)

  app.use(async (c, next) => {
    const started = performance.now()
    await next()
    console.log(`${c.req.method} ${routePath(c, -1)} ${c.res.status} ${(performance.now() - started).toFixed(0)}ms`)
  })
  app.use(async (c, next) => {
    if (!allow(clientKey(c, deps.db, deps.now())))
      return fail(c, 429, 'rate_limited', 'Too many requests. Wait one minute.')
    await next()
  })
  app.use(
    bodyLimit({
      maxSize: BODY_LIMIT_BYTES,
      onError: (c) => fail(c, 413, 'payload_too_large', 'The body is larger than 16 KB.'),
    }),
  )

  app.get('/health', (c) => c.json({ ok: true }))
  app.get('/config', (c) => c.json({ demoCrew: deps.env.demoCrew } satisfies ConfigResponse))
  app.route('/', authRoutes(deps))
  app.route('/', roomRoutes(deps))
  app.route('/', demoRoutes(deps))
  app.route('/', recapRoutes(deps))
  app.route('/', exploreRoutes(deps))
  app.route('/', socialRoutes(deps))
  app.route('/', networkRoutes(deps))
  app.route('/', profileRoutes(deps))
  app.route('/', feedRoutes(deps))
  app.route('/', safetyRoutes(deps))
  app.route('/', questRoutes(deps))
  app.route('/', dmRoutes(deps))

  app.get('/ws', (c) => {
    const token = sessionToken(c)
    const session = token ? readSession(deps.db, token, deps.now()) : null
    if (!session) return fail(c, 401, 'unauthorized', 'Sign in first.')
    if (session.expired) return fail(c, 401, 'session_expired', 'The session is over. Sign in again.')
    if (c.env?.upgrade?.(c.req.raw, { data: { profileId: session.profile.id, expiresAt: session.expiresAt } }))
      return new Response(null)
    return fail(c, 400, 'bad_request', 'Send a WebSocket upgrade request.')
  })

  app.notFound((c) => fail(c, 404, 'not_found', `No route for ${c.req.method} ${c.req.path}`))
  /**
   * A foreign key failure means that the profile of the request is gone: the account was deleted while the request
   * waited for its body. It answers 401, as a request with no session does.
   */
  app.onError((error, c) => {
    if ((error as { code?: unknown }).code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return gone(c)
    console.error(error instanceof UpstreamError ? `${error.name}: ${error.message}` : error)
    if (error instanceof UpstreamError) return fail(c, 502, 'upstream_error', 'CoinGecko did not answer. Try again.')
    return fail(c, 500, 'internal', 'Internal error.')
  })
  return app
}
