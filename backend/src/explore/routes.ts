import type { Aggregates, TopToken, TopTokensResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { iso } from '../http'

const WINDOW_MS = 7 * 86_400_000
const CACHE_MS = 5 * 60_000
const MAX_TOKENS = 10

/**
 * `GET /explore/top-tokens` (spec 4.3, no session): the Shared Bag tokens of public rooms recorded in the last 7 days.
 * One cached answer for everyone. Ceiling: it reads every snapshot of the window; add an index on `recorded_at` if the
 * table grows large.
 */
export function exploreRoutes({ db, now, metrics }: Deps) {
  const app = new Hono()
  let cached: { until: number; body: TopTokensResponse } | undefined

  app.get('/explore/top-tokens', async (c) => {
    if (cached && now() < cached.until) return c.json(cached.body)
    const since = iso(now() - WINDOW_MS)
    const rows = db
      .query(
        `select s.data from room_snapshots s join rooms r on r.id = s.room_id
         where r.is_public = 1 and s.recorded_at >= ?`,
      )
      .all(since) as { data: string }[]
    const totals = new Map<string, { token: string; symbol: string; events: number; holders: number }>()
    for (const { data } of rows)
      for (const { token, symbol, holders } of (JSON.parse(data) as Aggregates).sharedBag) {
        const total = totals.get(token) ?? { token, symbol, events: 0, holders: 0 }
        total.events++
        total.holders += holders
        totals.set(token, total)
      }
    const top = [...totals.values()]
      .sort(
        (a, b) =>
          b.events - a.events || b.holders - a.holders || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0),
      )
      .slice(0, MAX_TOKENS)
    const quotes = await metrics.quotes(top)
    const tokens: TopToken[] = top.map((row) => ({ ...row, quote: quotes.find((q) => q.token === row.token) ?? null }))
    const body: TopTokensResponse = { tokens, since }
    cached = { until: now() + CACHE_MS, body }
    return c.json(body)
  })

  return app
}
