import { isAddress } from '@solana/kit'
import {
  CHART_RANGES,
  type Aggregates,
  type ChartRange,
  type IndexResponse,
  type IndexToken,
  type SharedToken,
  type TierCounts,
  type TokenChartResponse,
  type TokenDetailResponse,
  type TokenEventRoom,
  type TokenEventStats,
  type TokenMarketResponse,
  type TokenRoomsResponse,
  type TopToken,
  type TopTokensResponse,
  type TrendingResponse,
} from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { fail, iso } from '../http'
import { STABLE_MINTS } from '../metrics/holdings'

const DAY_MS = 86_400_000
const WINDOW_MS = 7 * DAY_MS
const CACHE_MS = 5 * 60_000
const MAX_TOKENS = 10
const MAX_TRENDING = 5
const MAX_ROOMS = 20
const INDEX_TOKENS = 25
const MOST_HELD_ROOMS = 4
const MAX_LIVE_ROOMS = 10
/** Below this many non-Ghost people in a week, the Index hides `people` and every `sharePct`. */
const MIN_PEOPLE = 10
/** The IRL Index week runs in Asia/Jakarta (UTC+7, no daylight saving), because the events are in Indonesia. */
export const INDEX_UTC_OFFSET_MS = 7 * 3_600_000

/** The ISO week that holds `ms` in the Index time zone: Monday 00:00 local to the next Monday 00:00, as UTC ms. */
export function indexWeek(ms: number) {
  const day = Math.floor((ms + INDEX_UTC_OFFSET_MS) / DAY_MS)
  const monday = day - ((day + 3) % 7) // day 0, 1970-01-01, was a Thursday
  const start = monday * DAY_MS - INDEX_UTC_OFFSET_MS
  // the ISO year and week are those of the week's Thursday
  const thursday = (monday + 3) * DAY_MS
  const year = new Date(thursday).getUTCFullYear()
  return { number: Math.floor((thursday - Date.UTC(year, 0, 1)) / WINDOW_MS) + 1, year, start, end: start + WINDOW_MS }
}

type Total = { token: string; symbol: string; events: number; holders: number }
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/** Events, holders, symbol, then the mint: the scan has no order, so the mint keeps equal tokens in one order. */
const byRank = (a: Total, b: Total) =>
  b.events - a.events || b.holders - a.holders || compare(a.symbol, b.symbol) || compare(a.token, b.token)

type Held = Omit<SharedToken, 'token' | 'symbol'> & {
  id: string
  name: string
  demo: boolean
  recordedAt: string
  live: boolean
  lat: number | null
  lng: number | null
  memberCount: number
  roomPnlPct: number | null
}
const newestFirst = (a: Held, b: Held) => compare(b.recordedAt, a.recordedAt) || compare(b.id, a.id)
const eventRoom = (room: Held): TokenEventRoom => ({
  id: room.id,
  name: room.name,
  holders: room.holders,
  recordedAt: room.recordedAt,
  memberCount: room.memberCount,
  avgHoldDays: room.avgHoldDays,
  roomPnlPct: room.roomPnlPct,
  ...(room.tiers && { tiers: room.tiers }),
  ...(room.dipBuyers !== undefined && { dipBuyers: room.dipBuyers }),
  ...(room.live && { live: true as const }),
  ...(room.live && room.lat !== null && room.lng !== null && { lat: room.lat, lng: room.lng }),
  ...(room.demo && { demo: true as const }),
})

/** Holder-weighted, so a big room moves the average more than a small one. */
function eventStats(rooms: Held[]): TokenEventStats {
  const tiers: TierCounts = {}
  let days = 0
  let weight = 0
  for (const room of rooms) {
    for (const [tier, count] of Object.entries(room.tiers ?? {}) as [keyof TierCounts, number][])
      tiers[tier] = (tiers[tier] ?? 0) + count
    if (room.avgHoldDays === null) continue
    days += room.avgHoldDays * room.holders
    weight += room.holders
  }
  const live = rooms.filter((room) => room.live)
  return {
    avgHoldDays: weight > 0 ? Math.round(days / weight) : null,
    tiers,
    dipBuyers: rooms.reduce((sum, room) => sum + (room.dipBuyers ?? 0), 0),
    liveEvents: live.length,
    liveHolders: live.reduce((sum, room) => sum + room.holders, 0),
  }
}
const encodeCursor = (room: Held) => Buffer.from(JSON.stringify([room.recordedAt, room.id])).toString('base64url')

/** The `(recordedAt, id)` of a cursor, or null when it is not one this server gave. */
function decodeCursor(raw: string): [string, string] | null {
  if (raw.length > 200) return null
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString())
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      typeof value[0] === 'string' &&
      typeof value[1] === 'string' &&
      /^[\w-]{1,64}$/.test(value[1]) &&
      new Date(value[0]).toISOString() === value[0]
    )
      return [value[0], value[1]]
  } catch {}
  return null
}

/** Up to 20 rooms, newest first, after the `(recordedAt, id)` key when one is given, and the cursor of the next page. */
function roomsPage(rooms: Held[], after?: [string, string]) {
  // ponytail: a linear seek in memory; a binary search if a token ever has thousands of rooms in a week
  const from = after
    ? rooms.findIndex(({ recordedAt, id }) => (compare(after[0], recordedAt) || compare(after[1], id)) > 0)
    : 0
  const page = from === -1 ? [] : rooms.slice(from, from + MAX_ROOMS)
  const more = from !== -1 && from + MAX_ROOMS < rooms.length
  return { page, nextCursor: more ? encodeCursor(page.at(-1)!) : null }
}

/**
 * `GET /explore/top-tokens` (spec 4.3, no session): the Shared Bag tokens of public rooms recorded in the last 7 days.
 * A demo room counts only with `DEMO_CREW=1`, and then `demo` says one did. One cached answer for everyone.
 */
export function exploreRoutes({ db, write, env, now, metrics }: Deps) {
  const app = new Hono()
  let cached: { until: number; body: TopTokensResponse } | undefined

  /**
   * The snapshots of the public rooms recorded from `since` to before `until`, in the order the rooms were made, with
   * the Shared Bag of each. A room has one snapshot, so each room is in once. A demo room is in only with
   * `DEMO_CREW=1`. Ceiling: it reads every snapshot of the window, one row per room, through the index on
   * `recorded_at`.
   */
  async function bagRooms(since: string, until = 'infinity') {
    type Row = {
      id: string
      name: string
      demo: boolean
      live: boolean
      lat: number | null
      lng: number | null
      recorded_at: Date
      data: Aggregates
    }
    const rows = await db<Row[]>`
      select r.id, r.name, r.demo, r.closed_at is null as live, r.lat, r.lng, s.recorded_at, s.data
      from room_snapshots s join rooms r on r.id = s.room_id
      where r.is_public and (not r.demo or ${env.demoCrew}::boolean)
        and s.recorded_at >= ${since}::timestamptz and s.recorded_at < ${until}::timestamptz
      order by r.created_at, r.id`
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      demo: row.demo,
      live: row.live,
      lat: row.lat,
      lng: row.lng,
      recordedAt: iso(row.recorded_at),
      memberCount: row.data.memberCount,
      roomPnlPct: row.data.roomPnlPct,
      sharedBag: row.data.sharedBag,
    }))
  }

  /** The Shared Bag tokens of `rooms`, with the rooms and holders of each, and whether a demo room counted. */
  function bagTotals(rooms: Awaited<ReturnType<typeof bagRooms>>) {
    const totals = new Map<string, Total>()
    let demo = false
    for (const room of rooms)
      for (const { token, symbol, holders } of room.sharedBag) {
        const total = totals.get(token) ?? { token, symbol, events: 0, holders: 0 }
        total.events++
        total.holders += holders
        totals.set(token, total)
        demo ||= room.demo
      }
    return { totals, demo }
  }

  /** The top `limit` Shared Bag tokens of `rooms` by events, holders, then symbol: top tokens and the IRL Index. */
  function ranked(rooms: Awaited<ReturnType<typeof bagRooms>>, limit: number) {
    const { totals, demo } = bagTotals(rooms)
    return { top: [...totals.values()].sort(byRank).slice(0, limit), demo }
  }

  app.get('/explore/top-tokens', async (c) => {
    if (cached && now() < cached.until) return c.json(cached.body)
    const since = iso(now() - WINDOW_MS)
    const { top, demo } = ranked(await bagRooms(since), MAX_TOKENS)
    const quotes = await metrics.quotes(top)
    const tokens: TopToken[] = top.map((row) => ({ ...row, quote: quotes.find((q) => q.token === row.token) ?? null }))
    const body: TopTokensResponse = { tokens, since, ...(demo && { demo: true as const }) }
    cached = { until: now() + CACHE_MS, body }
    return c.json(body)
  })

  let trending: { until: number; body: TrendingResponse } | undefined

  /** The trending answer, cached 5 minutes. It throws on a CoinGecko failure, which is not cached. */
  async function loadTrending(): Promise<TrendingResponse> {
    if (trending && now() < trending.until) return trending.body
    const mints = [...new Set(await metrics.trendingTokens())]
      .filter((m) => !STABLE_MINTS.has(m))
      .slice(0, MAX_TRENDING)
    const held = bagTotals(await bagRooms(iso(now() - WINDOW_MS))).totals
    const quotes = await metrics.quotes(mints.map((token) => ({ token, symbol: held.get(token)?.symbol ?? '' })))
    const body: TrendingResponse = {
      tokens: quotes.map((q) => ({ ...q, heldAtEvents: held.get(q.token)?.events ?? 0 })),
    }
    trending = { until: now() + CACHE_MS, body }
    return body
  }

  /** `GET /explore/trending` (no session): see `TrendingResponse`. A failure is logged and is not cached. */
  app.get('/explore/trending', async (c) => {
    try {
      return c.json(await loadTrending())
    } catch (error) {
      console.error(`trending failed: ${error instanceof Error ? error.name : 'unknown'}`)
      return c.json<TrendingResponse>({ tokens: [] })
    }
  })

  let scan: { until: number; since: string; byToken: Map<string, { symbol: string; rooms: Held[] }> } | undefined

  /**
   * The rooms of each Shared Bag token of the window, newest `(recordedAt, id)` first, from one scan cached 5 minutes
   * for every mint, so a detail or a page costs a lookup and not a scan. The symbol is the one of the first room in
   * scan order, as in top tokens.
   */
  async function heldByToken() {
    if (scan && now() < scan.until) return scan
    const since = iso(now() - WINDOW_MS)
    const byToken = new Map<string, { symbol: string; rooms: Held[] }>()
    for (const { sharedBag, ...room } of await bagRooms(since))
      for (const { token, symbol, ...row } of sharedBag) {
        const held = byToken.get(token) ?? { symbol, rooms: [] }
        held.rooms.push({ ...room, ...row })
        byToken.set(token, held)
      }
    for (const held of byToken.values()) held.rooms.sort(newestFirst)
    scan = { until: now() + CACHE_MS, since, byToken }
    return scan
  }

  /** A caller with no session must not spend the key or a cache row on made-up addresses. */
  const asksCoinGecko = async (mint: string) =>
    ((await heldByToken()).byToken.get(mint)?.rooms.length ?? 0) > 0 ||
    (await loadTrending().then(
      (body) => body.tokens.some((row) => row.token === mint),
      () => false,
    ))

  /**
   * `GET /explore/tokens/:mint` (no session): see `TokenDetailResponse`. Only a mint with events or in the trending
   * list gets a quote (cached 5 minutes per token by `metrics.quotes`): any other address answers from the scan alone,
   * with no CoinGecko call and no cache row. A stablecoin is answered too: only the ranking leaves them out.
   */
  app.get('/explore/tokens/:mint', async (c) => {
    const mint = c.req.param('mint')
    if (!isAddress(mint)) return fail(c, 400, 'bad_request', 'mint must be a Solana address.')
    const { since, byToken } = await heldByToken()
    const { symbol, rooms: held } = byToken.get(mint) ?? { symbol: '', rooms: [] }
    const known = await asksCoinGecko(mint)
    const [found] = known ? await metrics.quotes([{ token: mint, symbol }]) : []
    // CoinGecko answers every asked token; one it does not know (or a failed call) has neither price nor logo
    const quote = found && (found.priceUsd !== null || found.imageUrl !== null) ? found : null
    const { page, nextCursor } = roomsPage(held)
    return c.json<TokenDetailResponse>({
      token: mint,
      symbol: symbol || quote?.symbol || null,
      quote,
      events: held.length,
      holders: held.reduce((sum, row) => sum + row.holders, 0),
      rooms: page.map(eventRoom),
      nextCursor,
      liveRooms: held
        .filter((room) => room.live)
        .sort((a, b) => b.holders - a.holders || newestFirst(a, b))
        .slice(0, MAX_LIVE_ROOMS)
        .map(eventRoom),
      stats: eventStats(held),
      since,
      ...(held.some((row) => row.demo) && { demo: true as const }),
    })
  })

  app.get('/explore/tokens/:mint/market', async (c) => {
    const mint = c.req.param('mint')
    if (!isAddress(mint)) return fail(c, 400, 'bad_request', 'mint must be a Solana address.')
    const market = (await asksCoinGecko(mint)) ? (await metrics.market(mint)).market : null
    return c.json<TokenMarketResponse>({ token: mint, market })
  })

  app.get('/explore/tokens/:mint/chart', async (c) => {
    const mint = c.req.param('mint')
    if (!isAddress(mint)) return fail(c, 400, 'bad_request', 'mint must be a Solana address.')
    const range = c.req.query('range') as ChartRange
    if (!CHART_RANGES.includes(range)) return fail(c, 400, 'bad_request', 'range must be 24h, 7d, 30d or 1y.')
    const series = (await asksCoinGecko(mint)) ? await metrics.series(mint, range) : { source: null, points: [] }
    return c.json<TokenChartResponse>({ token: mint, range, ...series })
  })

  /**
   * `GET /explore/tokens/:mint/rooms?cursor=` (no session): see `TokenRoomsResponse`. A lookup into the same cached
   * scan as the detail, with no quote and no cache row of its own.
   */
  app.get('/explore/tokens/:mint/rooms', async (c) => {
    const mint = c.req.param('mint')
    if (!isAddress(mint)) return fail(c, 400, 'bad_request', 'mint must be a Solana address.')
    const raw = c.req.query('cursor')
    const after = raw ? decodeCursor(raw) : undefined
    if (after === null) return fail(c, 400, 'bad_request', 'cursor is not valid.')
    const { page, nextCursor } = roomsPage((await heldByToken()).byToken.get(mint)?.rooms ?? [], after)
    return c.json<TokenRoomsResponse>({
      rooms: page.map(eventRoom),
      nextCursor,
      ...(page.some((room) => room.demo) && { demo: true as const }),
    })
  })

  let index: { until: number; body: IndexResponse } | undefined

  /**
   * The top 25 of the week before the one starting at `start`, ranked once at the first request after the rollover and
   * kept in `index_weeks` from then on, so a restart or a room whose snapshot moved since cannot change it. The key
   * carries the demo switch, which changes what counts. A row that exists is never written again.
   */
  async function lastWeekRanks(start: number) {
    const prevWeek = indexWeek(start - 1)
    const key = `${prevWeek.year}-W${prevWeek.number}${env.demoCrew ? ':demo' : ''}`
    const read = async () =>
      (await db<{ tokens: string; demo: boolean }[]>`select tokens, demo from index_weeks where week = ${key}`)[0]
    let row = await read()
    if (!row) {
      const prev = await bagRooms(iso(prevWeek.start), iso(start))
      const tokens = JSON.stringify(ranked(prev, INDEX_TOKENS).top.map((total) => total.token))
      const demo = prev.some((room) => room.demo)
      await write(
        (tx) => tx`
          insert into index_weeks (week, tokens, demo) values (${key}, ${tokens}, ${demo})
          on conflict (week) do nothing`,
      )
      row = (await read())!
    }
    const tokens = JSON.parse(row.tokens) as string[]
    return { ranks: new Map(tokens.map((token, i) => [token, i + 1])), demo: row.demo }
  }

  /**
   * `GET /explore/index` (no session): see `IndexResponse`. The answer is cached 5 minutes (never past the week's end);
   * the previous week's ranks are stored once per week (`lastWeekRanks`).
   */
  app.get('/explore/index', async (c) => {
    if (index && now() < index.until) return c.json(index.body)
    const week = indexWeek(now())
    const lastWeek = await lastWeekRanks(week.start)
    const rooms = await bagRooms(iso(week.start), iso(week.end))
    // ponytail: snapshots keep aggregates only, so `people` counts the profiles that joined the rooms (room_visits)
    // and were not a Ghost at their last join or privacy change
    const [{ joined }] = await db<{ joined: number }[]>`
      select count(distinct profile_id)::int as joined from room_visits
      where last_preset <> 'ghost' and room_id = any(${db.array(
        rooms.map((room) => room.id),
        'text',
      )})`
    const people = joined >= MIN_PEOPLE ? joined : null
    const { top } = ranked(rooms, INDEX_TOKENS)
    const quotes = await metrics.quotes(top)
    const { ranks } = lastWeek
    const tokens = top.map(({ token, symbol, holders, events }, i): IndexToken => {
      const rank = i + 1
      const prevRank = ranks.get(token) ?? null
      const delta = prevRank === null ? 0 : prevRank - rank
      return {
        rank,
        token,
        symbol,
        holders,
        events,
        // a person in two rooms is two holders but one person, so the share is capped at 100
        sharePct: people && Math.min(100, Math.round((holders / people) * 1000) / 10),
        quote: quotes.find((q) => q.token === token) ?? null,
        prevRank,
        movement: prevRank === null ? 'new' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'same',
        delta,
      }
    })
    const first = top[0]
    const mostHeldAt = first && {
      token: first.token,
      rooms: rooms
        .flatMap(({ id, name, demo, sharedBag }) => {
          const row = sharedBag.find((bag) => bag.token === first.token)
          return row ? [{ id, name, holders: row.holders, ...(demo && { demo: true as const }) }] : []
        })
        .sort((a, b) => b.holders - a.holders || compare(a.id, b.id))
        .slice(0, MOST_HELD_ROOMS),
    }
    const body: IndexResponse = {
      week: { number: week.number, year: week.year, startsAt: iso(week.start), endsAt: iso(week.end) },
      totals: { people, events: rooms.length },
      tokens,
      newThisWeek: tokens.filter((row) => row.movement === 'new').map((row) => row.token),
      mostHeldAt: mostHeldAt ?? null,
      ...((rooms.some((room) => room.demo) || lastWeek.demo) && { demo: true as const }),
    }
    index = { until: Math.min(now() + CACHE_MS, week.end), body }
    return c.json(body)
  })

  return app
}
