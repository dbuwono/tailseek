import type { ConfigResponse } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { routePath } from 'hono/route'

import { authRoutes } from './auth/routes'
import { readSession, sessionToken } from './auth/sessions'
import type { Chain } from './chain'
import { dmRoutes } from './dm/routes'
import { databaseState, sqlState, type Sql, type Write } from './db'
import type { Env } from './env'
import { fail, gone } from './http'
import { clientIp, createRateLimiter } from './limits'
import { exploreRoutes } from './explore/routes'
import { linkRoutes } from './links/routes'
import { UpstreamError } from './metrics/coingecko'
import type { Metrics } from './metrics/engine'
import type { Live } from './rooms/live'
import type { Push } from './push/fcm'
import { pushRoutes } from './push/routes'
import { questRoutes } from './quests/routes'
import { demoRoutes } from './rooms/demo'
import { recapRoutes } from './rooms/recap'
import { roomRoutes } from './rooms/routes'
import { rpcRoutes, type RpcRelay } from './rpc/routes'
import { safetyRoutes } from './safety/routes'
import { networkRoutes } from './network/routes'
import { payRoutes, type Pay } from './pay/routes'
import type { MemoCheck } from './social/memo'
import type { Tasks } from './tasks'
import { feedRoutes } from './social/feed'
import { siteRoutes } from './site/routes'
import { profileRoutes } from './social/profile'
import { socialRoutes } from './social/routes'
import type { Hub, SocketData } from './ws/hub'

export type Deps = {
  env: Env
  db: Sql
  write: Write
  tasks: Tasks
  now: () => number
  chain: Chain
  metrics: Metrics
  hub: Hub
  live: Live
  memos: MemoCheck
  push: Push
  pay: Pay
  rpc: RpcRelay
  /** Inject the timer so tests can control when demo waves run. */
  later: (run: () => Promise<void>, ms: number) => void
}

type Server = {
  requestIP?: (request: Request) => { address: string } | null
  upgrade?: (request: Request, options: { data: SocketData }) => boolean
}

const RATE_LIMIT = 120
const PAY_RATE_LIMIT = 15
const RPC_RATE_LIMIT = 60
const JUPITER_PATHS = new Set(['/pay/quote', '/pay/tx'])
const BODY_LIMIT_BYTES = 16 * 1024
/** `/health` waits this long for the database, below the 4-second timeout of the image health check. */
const HEALTH_DB_MS = 2_000

/** Limit signed-in calls by profile so people on the same venue Wi-Fi get independent quotas. */
async function clientKey(c: Context<{ Bindings: Server }>, db: Sql, now: number): Promise<string> {
  const token = sessionToken(c)
  const session = token ? await readSession(c, db, token, now) : null
  if (session && !session.expired) return `profile:${session.profile.id}`
  return `ip:${clientIp(c)}`
}

/** Log route patterns only because a private room ID grants access and request data can identify users. */
export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Server }>()
  const allow = createRateLimiter(deps.now, RATE_LIMIT)
  const allowPay = createRateLimiter(deps.now, PAY_RATE_LIMIT)
  const allowRpc = createRateLimiter(deps.now, RPC_RATE_LIMIT)

  app.use(async (c, next) => {
    const started = performance.now()
    await next()
    console.log(`${c.req.method} ${routePath(c, -1)} ${c.res.status} ${(performance.now() - started).toFixed(0)}ms`)
  })
  app.use(async (c, next) => {
    if (c.req.url.includes('%00')) return fail(c, 400, 'bad_request', 'The URL holds a NUL character.')
    const key = await clientKey(c, deps.db, deps.now())
    if (
      !allow(key) ||
      (JUPITER_PATHS.has(c.req.path) && !allowPay(key)) ||
      (c.req.path === '/rpc' && !allowRpc(key))
    )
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
  app.route('/', linkRoutes())
  /** Restart only when the server stalls because restarting cannot fix an unavailable database. */
  app.get('/health', async (c) => {
    const database = deps.write.stuck?.() ? 'stuck' : await databaseState(deps.db, HEALTH_DB_MS)
    return database === 'stuck' ? c.json({ ok: false, database }, 503) : c.json({ ok: true, database })
  })
  app.get('/config', (c) =>
    c.json({ demoCrew: deps.env.demoCrew, cluster: deps.env.solanaCluster } satisfies ConfigResponse),
  )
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
  app.route('/', payRoutes(deps))
  app.route('/', rpcRoutes(deps))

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
  /** Log SQLSTATE and constraint names so database failures can be diagnosed without logging user data. */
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
