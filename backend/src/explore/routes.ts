import type { Aggregates, TopToken, TopTokensResponse, TrendingResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { iso } from '../http'
import { STABLE_MINTS } from '../metrics/holdings'

const WINDOW_MS = 7 * 86_400_000
const CACHE_MS = 5 * 60_000
const MAX_TOKENS = 10
const MAX_TRENDING = 5

/**
 * `GET /explore/top-tokens` (spec 4.3, no session): the Shared Bag tokens of public rooms recorded in the last 7 days.
 * A demo room counts only with `DEMO_CREW=1`, and then `demo` says one did. One cached answer for everyone. Ceiling: it reads every snapshot of the window; add an index on `recorded_at` if the
 * table grows large.
 */
export function exploreRoutes({ db, env, now, metrics }: Deps) {
  const app = new Hono()
  let cached: { until: number; body: TopTokensResponse } | undefined

  /**
   * The Shared Bag tokens of public rooms recorded since `since`, with the rooms and holders of each, and whether a
   * demo room counted.
   */
  function bagTotals(since: string) {
    const rows = db
      .query(
        `select s.data, r.demo from room_snapshots s join rooms r on r.id = s.room_id
         where r.is_public = 1 and r.demo <= ? and s.recorded_at >= ?`,
      )
      .all(env.demoCrew ? 1 : 0, since) as { data: string; demo: number }[]
    const totals = new Map<string, { token: string; symbol: string; events: number; holders: number }>()
    let demo = false
    for (const row of rows)
      for (const { token, symbol, holders } of (JSON.parse(row.data) as Aggregates).sharedBag) {
        const total = totals.get(token) ?? { token, symbol, events: 0, holders: 0 }
        total.events++
        total.holders += holders
        totals.set(token, total)
        demo ||= row.demo === 1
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

  return app
}
