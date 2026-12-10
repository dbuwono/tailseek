import { isAddress } from '@solana/kit'
import type { Aggregates, TokenDetailResponse, TopToken, TopTokensResponse, TrendingResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { fail, iso } from '../http'
import { createCache } from '../metrics/cache'
import { STABLE_MINTS } from '../metrics/holdings'

const WINDOW_MS = 7 * 86_400_000
const CACHE_MS = 5 * 60_000
const MAX_TOKENS = 10
const MAX_TRENDING = 5
const MAX_ROOMS = 20

/**
 * `GET /explore/top-tokens` (spec 4.3, no session): the Shared Bag tokens of public rooms recorded in the last 7 days.
 * A demo room counts only with `DEMO_CREW=1`, and then `demo` says one did. One cached answer for everyone.
 */
export function exploreRoutes({ db, env, now, metrics }: Deps) {
  const app = new Hono()
  let cached: { until: number; body: TopTokensResponse } | undefined
  const cache = createCache(db, now)

  /**
   * The snapshots of the public rooms recorded since `since`, newest first, with the Shared Bag of each. A demo room
   * is in only with `DEMO_CREW=1`. Ceiling: it reads every snapshot of the window; add an index on `recorded_at` if
   * the table grows large.
   */
  function bagRooms(since: string) {
    const rows = db
      .query(
        `select r.id, r.name, r.demo, s.recorded_at, s.data from room_snapshots s join rooms r on r.id = s.room_id
         where r.is_public = 1 and r.demo <= ? and s.recorded_at >= ? order by s.recorded_at desc`,
      )
      .all(env.demoCrew ? 1 : 0, since) as {
      id: string
      name: string
      demo: number
      recorded_at: string
      data: string
    }[]
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      demo: row.demo === 1,
      recordedAt: row.recorded_at,
      sharedBag: (JSON.parse(row.data) as Aggregates).sharedBag,
    }))
  }

  /**
   * The Shared Bag tokens of public rooms recorded since `since`, with the rooms and holders of each, and whether a
   * demo room counted.
   */
  function bagTotals(since: string) {
    const totals = new Map<string, { token: string; symbol: string; events: number; holders: number }>()
    let demo = false
    for (const room of bagRooms(since))
      for (const { token, symbol, holders } of room.sharedBag) {
        const total = totals.get(token) ?? { token, symbol, events: 0, holders: 0 }
        total.events++
        total.holders += holders
        totals.set(token, total)
        demo ||= room.demo
      }
    return { totals, demo }
  }

  app.get('/explore/top-tokens', async (c) => {
    if (cached && now() < cached.until) return c.json(cached.body)
    const since = iso(now() - WINDOW_MS)
    const { totals, demo } = bagTotals(since)
    const top = [...totals.values()]
      .sort(
        (a, b) =>
          b.events - a.events || b.holders - a.holders || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0),
      )
      .slice(0, MAX_TOKENS)
    const quotes = await metrics.quotes(top)
    const tokens: TopToken[] = top.map((row) => ({ ...row, quote: quotes.find((q) => q.token === row.token) ?? null }))
    const body: TopTokensResponse = { tokens, since, ...(demo && { demo: true as const }) }
    cached = { until: now() + CACHE_MS, body }
    return c.json(body)
  })

  let trending: { until: number; body: TrendingResponse } | undefined

  /** `GET /explore/trending` (no session): see `TrendingResponse`. A failure is logged and is not cached. */
  app.get('/explore/trending', async (c) => {
    if (trending && now() < trending.until) return c.json(trending.body)
    try {
      const mints = [...new Set(await metrics.trendingTokens())]
        .filter((m) => !STABLE_MINTS.has(m))
        .slice(0, MAX_TRENDING)
      const held = bagTotals(iso(now() - WINDOW_MS)).totals
      const quotes = await metrics.quotes(mints.map((token) => ({ token, symbol: held.get(token)?.symbol ?? '' })))
      const body: TrendingResponse = {
        tokens: quotes.map((q) => ({ ...q, heldAtEvents: held.get(q.token)?.events ?? 0 })),
      }
      trending = { until: now() + CACHE_MS, body }
      return c.json(body)
    } catch (error) {
      console.error(`trending failed: ${error instanceof Error ? error.name : 'unknown'}`)
      return c.json<TrendingResponse>({ tokens: [] })
    }
  })

  /**
   * `GET /explore/tokens/:mint` (no session): see `TokenDetailResponse`. Cached 5 minutes per mint in `token_cache`,
   * whose writes delete the expired rows. A stablecoin is answered too: only the ranking leaves them out.
   */
  app.get('/explore/tokens/:mint', async (c) => {
    const mint = c.req.param('mint')
    if (!isAddress(mint)) return fail(c, 400, 'bad_request', 'mint must be a Solana address.')
    const body = await cache(`explore-token:${mint}`, CACHE_MS, async (): Promise<TokenDetailResponse> => {
      const since = iso(now() - WINDOW_MS)
      const held = bagRooms(since).flatMap((room) => {
        const entry = room.sharedBag.find((row) => row.token === mint)
        return entry ? [{ room, entry }] : []
      })
      const [found] = await metrics.quotes([{ token: mint, symbol: held[0]?.entry.symbol ?? '' }])
      // CoinGecko answers every asked token; one it does not know (or a failed call) has neither price nor logo
      const quote = found && (found.priceUsd !== null || found.imageUrl !== null) ? found : null
      return {
        token: mint,
        symbol: held[0]?.entry.symbol || quote?.symbol || null,
        quote,
        events: held.length,
        holders: held.reduce((sum, { entry }) => sum + entry.holders, 0),
        rooms: held.slice(0, MAX_ROOMS).map(({ room, entry }) => ({
          id: room.id,
          name: room.name,
          holders: entry.holders,
          recordedAt: room.recordedAt,
          ...(room.demo && { demo: true as const }),
        })),
        since,
        ...(held.some(({ room }) => room.demo) && { demo: true as const }),
      }
    })
    return c.json(body)
  })

  return app
}
