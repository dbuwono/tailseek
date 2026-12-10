import type { ConfigResponse } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { routePath } from 'hono/route'

import { authRoutes } from './auth/routes'
import { readSession, sessionToken } from './auth/sessions'
import type { Chain } from './chain'
import { dmRoutes } from './dm/routes'
import { sqlState, type Sql, type Write } from './db'
import type { Env } from './env'
import { fail, gone } from './http'
import { exploreRoutes } from './explore/routes'
import { UpstreamError } from './metrics/coingecko'
import type { Metrics } from './metrics/engine'
import type { Live } from './rooms/live'
import type { Push } from './push/fcm'
import { pushRoutes } from './push/routes'
import { questRoutes } from './quests/routes'
import { demoRoutes } from './rooms/demo'
import { recapRoutes } from './rooms/recap'
import { roomRoutes } from './rooms/routes'
import { safetyRoutes } from './safety/routes'
import { networkRoutes } from './network/routes'
import type { MemoCheck } from './social/memo'
import type { Tasks } from './tasks'
import { feedRoutes } from './social/feed'
import { siteRoutes } from './site/routes'
import { profileRoutes } from './social/profile'
import { socialRoutes } from './social/routes'
import type { Hub, SocketData } from './ws/hub'

export type Deps = {
  env: Env
  /** The pool: reads, and the single-statement writes that `writes.test.ts` allows. */
  db: Sql
  /** The one way to write: a transaction under the write lock (db.ts). */
  write: Write
  /** All background work: logged, never escaping, awaited by the test preload. */
  tasks: Tasks
  now: () => number
  chain: Chain
  metrics: Metrics
  hub: Hub
  live: Live
  memos: MemoCheck
  /** Notifications to phones: a new direct message. */
  push: Push
  /** Runs `run` once after `ms`: the demo crew's waves and answers. Tests pass their own; production uses `tasks`. */
  later: (run: () => Promise<void>, ms: number) => void
}

type Server = {
  requestIP?: (request: Request) => { address: string } | null
  upgrade?: (request: Request, options: { data: SocketData }) => boolean
}

const RATE_LIMIT = 120
const RATE_WINDOW_MS = 60_000
const BODY_LIMIT_BYTES = 16 * 1024
/** `/health` waits this long for the database, below the 5-second timeout of the image health check. */
const HEALTH_DB_MS = 2_000

/** True when the database answers `select 1` within `HEALTH_DB_MS`; a query that hangs or fails gives false. */
async function databaseAnswers(db: Sql) {
  let timer: Timer | undefined
  const late = new Promise<false>((resolve) => (timer = setTimeout(resolve, HEALTH_DB_MS, false)))
  const answered = await Promise.race([
    db`select 1`.then(
      () => true,
      () => false,
    ),
    late,
  ])
  clearTimeout(timer)
  return answered
}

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
async function clientKey(c: Context<{ Bindings: Server }>, db: Sql, now: number): Promise<string> {
  const token = sessionToken(c)
  const session = token ? await readSession(c, db, token, now) : null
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
    if (c.req.url.includes('%00')) return fail(c, 400, 'bad_request', 'The URL holds a NUL character.')
    if (!allow(await clientKey(c, deps.db, deps.now())))
      return fail(c, 429, 'rate_limited', 'Too many requests. Wait one minute.')
    await next()
  })
  app.use(
    bodyLimit({
      maxSize: BODY_LIMIT_BYTES,
      onError: (c) => fail(c, 413, 'payload_too_large', 'The body is larger than 16 KB.'),
    }),
  )

  app.route('/', siteRoutes())
  /**
   * 200 only while the database answers, else 503. The Dockerfile health check calls it, so the host restarts a server
   * whose database pool is stuck.
   */
  app.get('/health', async (c) =>
    (await databaseAnswers(deps.db)) ? c.json({ ok: true }) : c.json({ ok: false }, 503),
  )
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
  app.route('/', pushRoutes(deps))

  app.get('/ws', async (c) => {
    const token = sessionToken(c)
    const session = token ? await readSession(c, deps.db, token, deps.now()) : null
    if (!session) return fail(c, 401, 'unauthorized', 'Sign in first.')
    if (session.expired) return fail(c, 401, 'session_expired', 'The session is over. Sign in again.')
    if (c.env?.upgrade?.(c.req.raw, { data: { profileId: session.profile.id, expiresAt: session.expiresAt } }))
      return new Response(null)
    return fail(c, 400, 'bad_request', 'Send a WebSocket upgrade request.')
  })

  app.notFound((c) => fail(c, 404, 'not_found', `No route for ${c.req.method} ${c.req.path}`))
  /**
   * A foreign key failure (23503) means that the profile of the request is gone: the account was deleted while the
   * request waited for its body. It answers 401, as a request with no session does, and the log names the constraint,
   * so a foreign key bug that is not a deleted account shows in the log. Any other database error is a
   * bug: every unique key is written with `on conflict` or checked in the same `write` as its insert. It answers 500
   * and the log names the SQLSTATE and the constraint, never a value.
   */
  app.onError((error, c) => {
    const state = sqlState(error)
    const constraint = (error as { constraint?: string }).constraint ?? ''
    if (state === '23503') {
      console.error(`postgres 23503 ${constraint}: answered as a gone account`)
      return gone(c)
    }
    if (error instanceof UpstreamError) {
      console.error(`${error.name}: ${error.message}`)
      return fail(c, 502, 'upstream_error', 'CoinGecko did not answer. Try again.')
    }
    console.error(state ? `postgres ${state} ${constraint}` : error)
    return fail(c, 500, 'internal', 'Internal error.')
  })
  return app
}
