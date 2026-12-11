import type {
  IndexResponse,
  TokenChartResponse,
  TokenDetailResponse,
  TokenMarketResponse,
  TokenRoomsResponse,
  TopTokensResponse,
  TrendingResponse,
} from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import type { Sql } from '../db'
import { loadEnv } from '../env'
import { createCoinGecko } from '../metrics/coingecko'
import { makeDeps } from '../test-deps'
import { indexWeek } from './routes'

const START = Date.parse('2026-12-09T10:00:00Z')
const at = (minutes: number) => new Date(START + minutes * 60_000).toISOString()

/** A CoinGecko, with the given trending pools, that prices every token at 2 USD, +3 %, with a logo, and counts its calls. */
function pricing(trending: string[] | 'fail' = []) {
  const state = { calls: 0, trendingCalls: 0 }
  const coingecko = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) => {
      state.calls++
      const url = new URL(String(input))
      if (url.pathname.endsWith('/trending_pools')) {
        state.trendingCalls++
        if (trending === 'fail') return new Response('{}', { status: 500 })
        return Response.json({
          data: trending.map((id) => ({ relationships: { base_token: { data: { id: `solana_${id}` } } } })),
        })
      }
      const asked = url.pathname.split('/').at(-1)!.split(',')
      return Response.json(
        url.pathname.includes('/token_price/')
          ? {
              data: {
                attributes: {
                  token_prices: Object.fromEntries(asked.map((token) => [token, '2'])),
                  h24_price_change_percentage: Object.fromEntries(asked.map((token) => [token, '3'])),
                },
              },
            }
          : {
              data: asked.map((a) => ({
                attributes: { address: a, symbol: a.toUpperCase(), image_url: `https://i/${a}` },
              })),
            },
      )
    },
  })
  return { coingecko, state }
}

const DAY = 86_400_000
const bag = (...rows: [string, number][]) =>
  rows.map(([token, holders]) => ({ token, symbol: token.toUpperCase(), holders, avgHoldDays: null }))

let made = 0

/** A fresh app on the test database. Without `db` it starts from empty room tables; with it, it keeps them. */
async function setup(coingecko?: ReturnType<typeof pricing>['coingecko'], demoCrew = false, db?: Sql) {
  let clock = START
  const env = loadEnv({
    COINGECKO_API_KEY: 'k',
    DATABASE_URL: 'postgres://unused/tailseek_test',
    PUBLIC_BASE_URL: 'https://api.tailseek.test',
    DEMO_CREW: demoCrew ? '1' : '0',
  })
  const deps = makeDeps({ now: () => clock, coingecko, env })
  if (!db)
    for (const table of ['room_visits', 'room_snapshots', 'rooms', 'index_weeks', 'token_cache', 'profiles'])
      await deps.db.unsafe(`delete from ${table}`)
  const app = createApp(deps)
  const snap = async (
    sharedBag: object[],
    patch: {
      isPublic?: boolean
      ageMs?: number
      demo?: boolean
      name?: string
      closed?: boolean
      at?: [number, number]
      numbers?: object
    } = {},
  ) => {
    const id = crypto.randomUUID()
    await deps.db`
      insert into rooms (id, host_profile_id, name, radius_m, is_public, demo, created_at, closes_at, closed_at, lat, lng)
      values (${id}, 'h', ${patch.name ?? 'r'}, 50, ${patch.isPublic !== false}, ${patch.demo === true},
              ${new Date(START + made++).toISOString()}, '9999-01-01T00:00:00.000Z',
              ${patch.closed ? new Date(clock).toISOString() : null}, ${patch.at?.[0] ?? null}, ${patch.at?.[1] ?? null})`
    await deps.db`
      insert into room_snapshots (room_id, recorded_at, data)
      values (${id}, ${new Date(clock - (patch.ageMs ?? 0)).toISOString()},
              ${{ memberCount: 3, ghostCount: 0, sharedBag, roomPnlPct: null, fearGreed: null, pulsePct: null, ...patch.numbers }})`
    return id
  }
  /** Records that the given profiles joined the room with the preset. */
  const joined =
    (preset: 'ghost' | 'open') =>
    async (roomId: string, ...profiles: string[]) => {
      for (const id of profiles) {
        await deps.db`
          insert into profiles (id, address, created_at) values (${id}, ${`addr-${id}`}, 'now') on conflict do nothing`
        await deps.db`
          insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
          values (${id}, ${roomId}, 'now', ${preset})`
      }
    }
  const visit = joined('open')
  const ghostVisit = joined('ghost')
  const index = async () =>
    (
      await app.request('/explore/index', { headers: { 'x-forwarded-for': '3.3.3.3' } })
    ).json() as Promise<IndexResponse>
  const page = async (mint: string, cursor?: string) => {
    const query = cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`
    const res = await app.request(`/explore/tokens/${mint}/rooms${query}`, {
      headers: { 'x-forwarded-for': '3.3.3.3' },
    })
    return { status: res.status, body: (await res.json()) as TokenRoomsResponse }
  }
  const trending = async () =>
    (
      await app.request('/explore/trending', { headers: { 'x-forwarded-for': '3.3.3.3' } })
    ).json() as Promise<TrendingResponse>
  const get = async () =>
    (
      await app.request('/explore/top-tokens', { headers: { 'x-forwarded-for': '3.3.3.3' } })
    ).json() as Promise<TopTokensResponse>
  const detail = async (mint: string) => {
    const res = await app.request(`/explore/tokens/${mint}`, { headers: { 'x-forwarded-for': '3.3.3.3' } })
    return { status: res.status, body: (await res.json()) as TokenDetailResponse }
  }
  const json = async <T>(path: string) => {
    const res = await app.request(path, { headers: { 'x-forwarded-for': '3.3.3.3' } })
    return { status: res.status, body: (await res.json()) as T }
  }
  return {
    snap,
    json,
    visit,
    ghostVisit,
    get,
    trending,
    detail,
    index,
    page,
    db: deps.db,
    advance: (ms: number) => (clock += ms),
  }
}

test('counts the rooms and holders of the last 7 days of public rooms, with quotes', async () => {
  const t = await setup(pricing().coingecko)
  await t.snap(bag(['a', 5], ['b', 2]))
  await t.snap(bag(['a', 3]), { ageMs: 6 * DAY })
  await t.snap(bag(['a', 9], ['z', 9]), { ageMs: 8 * DAY })
  await t.snap(bag(['a', 9], ['z', 9]), { isPublic: false })
  const res = await t.get()
  expect(res.since).toBe(new Date(START - 7 * DAY).toISOString())
  expect(res.tokens).toEqual([
    {
      token: 'a',
      symbol: 'A',
      events: 2,
      holders: 8,
      quote: { token: 'a', symbol: 'A', imageUrl: 'https://i/a', priceUsd: 2, change24hPct: 3 },
    },
    {
      token: 'b',
      symbol: 'B',
      events: 1,
      holders: 2,
      quote: { token: 'b', symbol: 'B', imageUrl: 'https://i/b', priceUsd: 2, change24hPct: 3 },
    },
  ])
})

test('sorts by events, holders, then symbol, and keeps 10', async () => {
  const t = await setup()
  await t.snap(bag(['c', 4], ['b', 4], ['a', 9]))
  await t.snap(bag(['c', 4], ['b', 4], ['a', 1]))
  await t.snap(bag(['c', 1]))
  expect((await t.get()).tokens.map((x) => x.token)).toEqual(['c', 'a', 'b'])
  // equal events: holders decide; equal events and holders: symbol decides
  const ties = await setup()
  await ties.snap(bag(['m', 2], ['n', 5], ['z', 3], ['y', 3]))
  expect((await ties.get()).tokens.map((x) => x.token)).toEqual(['n', 'y', 'z', 'm'])
  const many = await setup()
  await many.snap(bag(...Array.from({ length: 12 }, (_, i): [string, number] => [`t${String(i).padStart(2, '0')}`, 1])))
  expect((await many.get()).tokens).toHaveLength(10)
})

test('no snapshot gives an empty list; a CoinGecko failure gives null quotes', async () => {
  const t = await setup()
  expect((await t.get()).tokens).toEqual([])
  t.advance(6 * 60_000)
  await t.snap(bag(['a', 1]))
  expect((await t.get()).tokens[0]).toEqual({
    token: 'a',
    symbol: 'A',
    events: 1,
    holders: 1,
    quote: { token: 'a', symbol: 'A', imageUrl: null, priceUsd: null, change24hPct: null },
  })
})

test('ties end on the mint, not the scan; the symbol of a token follows the snapshot order', async () => {
  const t = await setup()
  const row = (token: string, symbol: string) => ({ token, symbol, holders: 1, avgHoldDays: null })
  // the first snapshot is the older one: it names `q` first and gives `a` its first symbol
  await t.snap([row('q', 'S'), row('a', 'OLD')], { ageMs: DAY })
  await t.snap([row('p', 'S'), row('a', 'NEW')])
  const res = await t.get()
  expect(res.tokens.map((x) => [x.token, x.symbol])).toEqual([
    ['a', 'OLD'],
    ['p', 'S'],
    ['q', 'S'],
  ])
  // the same symbol and counts, scanned in either order: the mint decides
  for (const order of [
    ['zz', 'aa'],
    ['aa', 'zz'],
  ]) {
    const ties = await setup()
    await ties.snap(order.map((token) => row(token, 'SAME')))
    expect((await ties.get()).tokens.map((x) => x.token)).toEqual(['aa', 'zz'])
  }
})

test('the answer is cached for 5 minutes', async () => {
  const t = await setup()
  await t.snap(bag(['a', 1]))
  expect((await t.get()).tokens).toHaveLength(1)
  await t.snap(bag(['b', 1]))
  t.advance(4 * 60_000)
  expect((await t.get()).tokens).toHaveLength(1)
  t.advance(61_000)
  expect((await t.get()).tokens).toHaveLength(2)
})

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('trending: dedupes pools, drops stables, keeps the top 5 in order, counts the events', async () => {
  const fake = pricing(['a', 'b', 'a', USDC, 'c', 'd', 'e', 'f'])
  const t = await setup(fake.coingecko)
  await t.snap(bag(['a', 1], ['c', 1]))
  await t.snap(bag(['a', 2]), { ageMs: 6 * DAY })
  await t.snap(bag(['a', 2], ['b', 1]), { ageMs: 8 * DAY })
  await t.snap(bag(['a', 2]), { isPublic: false })
  const res = await t.trending()
  expect(res.tokens.map((x) => [x.token, x.heldAtEvents])).toEqual([
    ['a', 2],
    ['b', 0],
    ['c', 1],
    ['d', 0],
    ['e', 0],
  ])
  expect(res.tokens[0]).toEqual({
    token: 'a',
    symbol: 'A',
    imageUrl: 'https://i/a',
    priceUsd: 2,
    change24hPct: 3,
    heldAtEvents: 2,
  })
})

test('with the demo crew off, a demo room counts neither in top tokens nor in the heldAtEvents of trending', async () => {
  const t = await setup(pricing(['a', 'b']).coingecko)
  await t.snap(bag(['a', 3]))
  await t.snap(bag(['a', 3], ['b', 3]), { demo: true })
  expect((await t.get()).tokens.map((x) => [x.token, x.events])).toEqual([['a', 1]])
  expect((await t.trending()).tokens.map((x) => [x.token, x.heldAtEvents])).toEqual([
    ['a', 1],
    ['b', 0],
  ])
})

test('trending: cached for 5 minutes', async () => {
  const fake = pricing(['a'])
  const t = await setup(fake.coingecko)
  await t.trending()
  t.advance(4 * 60_000)
  await t.trending()
  expect(fake.state.trendingCalls).toBe(1)
  t.advance(61_000)
  await t.trending()
  expect(fake.state.trendingCalls).toBe(2)
})

test('trending: a CoinGecko failure gives an empty list, not a 5xx, and is not cached', async () => {
  const fake = pricing('fail')
  const t = await setup(fake.coingecko)
  expect(await t.trending()).toEqual({ tokens: [] })
  expect(await t.trending()).toEqual({ tokens: [] })
  expect(fake.state.trendingCalls).toBe(2)
})

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xaB7763kUWoKqUX'
const held = (token: string, holders: number, symbol = 'JUP') => [{ token, symbol, holders, avgHoldDays: null }]
/** What `snap` records by default. */
const OPEN = { memberCount: 3, avgHoldDays: null, roomPnlPct: null, live: true } as const
const NO_STATS = { avgHoldDays: null, tiers: {}, dipBuyers: 0, liveEvents: 0, liveHolders: 0 }

test('token detail: the public rooms of the last 7 days that held the token, newest first, with a quote', async () => {
  const t = await setup(pricing().coingecko)
  // the symbol is the one top tokens picks: the first snapshot scanned, not the newest
  await t.snap(held(JUP, 3), { ageMs: 6 * DAY, name: 'old' })
  await t.snap([...held(BONK, 9, 'BONK'), ...held(JUP, 4, 'JUP2')], { ageMs: DAY, name: 'new' })
  await t.snap(held(JUP, 9), { ageMs: 8 * DAY, name: 'too old' })
  await t.snap(held(JUP, 9), { isPublic: false, name: 'private' })
  await t.snap(held(BONK, 9, 'BONK'), { name: 'other token' })
  const { status, body } = await t.detail(JUP)
  expect(status).toBe(200)
  expect(body).toEqual({
    token: JUP,
    symbol: 'JUP',
    quote: { token: JUP, symbol: JUP.toUpperCase(), imageUrl: `https://i/${JUP}`, priceUsd: 2, change24hPct: 3 },
    events: 2,
    holders: 7,
    rooms: [
      { id: expect.any(String), name: 'new', holders: 4, recordedAt: new Date(START - DAY).toISOString(), ...OPEN },
      { id: expect.any(String), name: 'old', holders: 3, recordedAt: new Date(START - 6 * DAY).toISOString(), ...OPEN },
    ],
    nextCursor: null,
    liveRooms: [expect.objectContaining({ name: 'new' }), expect.objectContaining({ name: 'old' })],
    stats: { avgHoldDays: null, tiers: {}, dipBuyers: 0, liveEvents: 2, liveHolders: 7 },
    since: new Date(START - 7 * DAY).toISOString(),
  })
})

test('token detail: keeps the 20 newest rooms but counts them all', async () => {
  const t = await setup()
  for (let i = 0; i < 25; i++) await t.snap(held(JUP, 3), { ageMs: i * 60_000, name: `r${i}` })
  const { body } = await t.detail(JUP)
  expect(body.events).toBe(25)
  expect(body.holders).toBe(75)
  expect(body.rooms.map((room) => room.name)).toEqual(Array.from({ length: 20 }, (_, i) => `r${i}`))
  expect(body.nextCursor).toEqual(expect.any(String))
})

test('token detail: a demo room counts only with the demo crew on, and then flags itself and the answer', async () => {
  const off = await setup()
  await off.snap(held(JUP, 3), { name: 'real' })
  await off.snap(held(JUP, 4), { demo: true, ageMs: 60_000, name: 'demo' })
  const plain = (await off.detail(JUP)).body
  expect([plain.events, plain.demo, plain.rooms.map((room) => [room.name, room.demo])]).toEqual([
    1,
    undefined,
    [['real', undefined]],
  ])
  const on = await setup(undefined, true)
  await on.snap(held(JUP, 3), { name: 'real' })
  await on.snap(held(JUP, 4), { demo: true, ageMs: 60_000, name: 'demo' })
  const demo = (await on.detail(JUP)).body
  expect([demo.events, demo.demo, demo.rooms.map((room) => [room.name, room.demo])]).toEqual([
    2,
    true,
    [
      ['real', undefined],
      ['demo', true],
    ],
  ])
})

test('token detail: a trending mint with no events answers 200 with its quote; a stablecoin is answered too', async () => {
  const t = await setup(pricing([BONK]).coingecko)
  await t.snap(held(USDC, 5, 'USDC'))
  expect((await t.detail(BONK)).body).toEqual({
    token: BONK,
    symbol: BONK.toUpperCase(),
    quote: { token: BONK, symbol: BONK.toUpperCase(), imageUrl: `https://i/${BONK}`, priceUsd: 2, change24hPct: 3 },
    events: 0,
    holders: 0,
    rooms: [],
    nextCursor: null,
    liveRooms: [],
    stats: NO_STATS,
    since: new Date(START - 7 * DAY).toISOString(),
  })
  expect((await t.detail(USDC)).body).toMatchObject({ symbol: 'USDC', events: 1, holders: 5 })
})

test('token detail: a mint CoinGecko does not know, or a CoinGecko failure, gives a null quote', async () => {
  const unknown = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) =>
      Response.json(
        String(input).includes('/token_price/')
          ? { data: { attributes: { token_prices: {}, h24_price_change_percentage: {} } } }
          : { data: [] },
      ),
  })
  const t = await setup(unknown)
  await t.snap(held(JUP, 3))
  expect((await t.detail(BONK)).body).toMatchObject({ symbol: null, quote: null, events: 0 })
  expect((await t.detail(JUP)).body).toMatchObject({ symbol: 'JUP', quote: null, events: 1 })
  const failing = await setup()
  await failing.snap(held(JUP, 3))
  expect((await failing.detail(JUP)).body).toMatchObject({ symbol: 'JUP', quote: null, events: 1 })
})

test('token detail: a mint with no events that is not trending gets no quote call and no cache row', async () => {
  const fake = pricing([BONK])
  const t = await setup(fake.coingecko)
  const random = '11111111111111111111111111111112'
  expect((await t.detail(random)).body).toEqual({
    token: random,
    symbol: null,
    quote: null,
    events: 0,
    holders: 0,
    rooms: [],
    nextCursor: null,
    liveRooms: [],
    stats: NO_STATS,
    since: new Date(START - 7 * DAY).toISOString(),
  })
  await t.detail(JUP)
  // the only calls are one trending list and the quote of the trending BONK (price and logo), cached for later
  expect(fake.state).toEqual({ calls: 3, trendingCalls: 1 })
  const keys = [...(await t.db<{ key: string }[]>`select key from token_cache`)]
  expect(keys.map((row) => row.key)).toEqual([`quote:${BONK}`])
})

test('token detail: live rooms lead by holders with what each room recorded; the stats sum every event', async () => {
  const t = await setup()
  const row = (holders: number, avgHoldDays: number | null, extra = {}) => [
    { token: JUP, symbol: 'JUP', holders, avgHoldDays, ...extra },
  ]
  await t.snap(row(4, 30, { tiers: { diamond: 1, rock: 3 }, dipBuyers: 1 }), {
    name: 'small',
    at: [-6.2, 106.8],
    numbers: { memberCount: 10, ghostCount: 2, roomPnlPct: 4.5 },
  })
  await t.snap(row(6, 90, { tiers: { diamond: 4 }, dipBuyers: 2 }), { name: 'big', ageMs: DAY })
  await t.snap(row(5, null), { name: 'ended', closed: true })
  const { body } = await t.detail(JUP)
  expect(body.liveRooms).toEqual([
    {
      id: expect.any(String),
      name: 'big',
      holders: 6,
      recordedAt: new Date(START - DAY).toISOString(),
      memberCount: 3,
      avgHoldDays: 90,
      roomPnlPct: null,
      tiers: { diamond: 4 },
      dipBuyers: 2,
      live: true,
    },
    {
      id: expect.any(String),
      name: 'small',
      holders: 4,
      recordedAt: new Date(START).toISOString(),
      memberCount: 10,
      avgHoldDays: 30,
      roomPnlPct: 4.5,
      tiers: { diamond: 1, rock: 3 },
      dipBuyers: 1,
      live: true,
      lat: -6.2,
      lng: 106.8,
    },
  ])
  // (30 × 4 + 90 × 6) / 10 holders with an average; the ended room has none and is not live
  expect(body.stats).toEqual({
    avgHoldDays: 66,
    tiers: { diamond: 5, rock: 3 },
    dipBuyers: 3,
    liveEvents: 2,
    liveHolders: 10,
  })
  expect(body.rooms.find((room) => room.name === 'ended')).toEqual({
    id: expect.any(String),
    name: 'ended',
    holders: 5,
    recordedAt: new Date(START).toISOString(),
    memberCount: 3,
    avgHoldDays: null,
    roomPnlPct: null,
  })
  // a room row is numbers only: nothing in it names a member
  expect(JSON.stringify(body)).not.toMatch(/address|skrName|profile/)
})

/** One coin, known by its pools, info page and coin page. */
function market(listed = true) {
  const state = { calls: 0 }
  const now = Date.now()
  const coingecko = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) => {
      state.calls++
      const { pathname } = new URL(String(input))
      if (pathname.endsWith('/trending_pools')) return Response.json({ data: [] })
      if (pathname.endsWith('/info'))
        return Response.json({
          data: {
            attributes: {
              categories: ['Meme'],
              websites: ['http://plain.example', 'https://jup.example'],
              twitter_handle: 'jup',
              holders: { count: 1200 },
            },
          },
        })
      if (pathname.endsWith('/market_chart'))
        return Response.json({ prices: Array.from({ length: 500 }, (_, i) => [now - (499 - i) * 60_000, i + 1]) })
      if (pathname.includes('/ohlcv/'))
        return Response.json({
          data: { attributes: { ohlcv_list: [0, 1, 2].map((i) => [(now - i * 3_600_000) / 1000, 0, 0, 0, 5 - i, 0]) } },
        })
      if (pathname.includes('/coins/'))
        return Response.json({
          market_data: {
            current_price: { usd: 2 },
            market_cap: { usd: 0 },
            price_change_percentage_7d_in_currency: { usd: -4 },
            circulating_supply: 900,
            ath: { usd: 8 },
            ath_change_percentage: { usd: -75 },
            ath_date: { usd: '2026-01-02T00:00:00.000Z' },
          },
          links: { homepage: [''], twitter_screen_name: '' },
          categories: [],
        })
      return Response.json({
        data: {
          attributes: {
            coingecko_coin_id: listed ? 'jupiter' : null,
            price_usd: '1.9',
            fdv_usd: '5000',
            market_cap_usd: null,
            total_reserve_in_usd: '700',
            volume_usd: { h24: '300' },
            normalized_total_supply: '1000',
          },
        },
        included: [
          {
            type: 'pool',
            attributes: { name: 'JUP / SOL', price_change_percentage: { h1: '0.5', h24: '-2' } },
            relationships: { dex: { data: { id: 'raydium' } } },
          },
        ],
      })
    },
  })
  return { coingecko, state }
}

test('token market: pool figures, then the coin page for a listed coin; an unknown value is null, never 0', async () => {
  const fake = market()
  const t = await setup(fake.coingecko)
  await t.snap(held(JUP, 3))
  const { status, body } = await t.json<TokenMarketResponse>(`/explore/tokens/${JUP}/market`)
  expect(status).toBe(200)
  expect(body).toEqual({
    token: JUP,
    market: {
      listed: true,
      priceUsd: 2,
      change1hPct: 0.5,
      change24hPct: -2,
      change7dPct: -4,
      change30dPct: null,
      marketCapUsd: null,
      fdvUsd: 5000,
      volume24hUsd: 300,
      liquidityUsd: 700,
      circulatingSupply: 900,
      totalSupply: 1000,
      athUsd: 8,
      athChangePct: -75,
      athAt: '2026-01-02T00:00:00.000Z',
      holders: 1200,
      topPool: { name: 'JUP / SOL', dex: 'raydium' },
      categories: ['Meme'],
      website: 'https://jup.example',
      twitter: 'jup',
    },
  })
  // cached per token: the pools, the info page and the coin page were read once
  await t.json(`/explore/tokens/${JUP}/market`)
  expect(fake.state.calls).toBe(3)
  expect(JSON.stringify(body)).not.toContain('"k"')
})

test('token market and chart: a mint with no events that is not trending costs no CoinGecko data call', async () => {
  const fake = market()
  const t = await setup(fake.coingecko)
  const random = '11111111111111111111111111111112'
  expect((await t.json(`/explore/tokens/${random}/market`)).body).toEqual({ token: random, market: null })
  expect((await t.json(`/explore/tokens/${random}/chart?range=7d`)).body).toEqual({
    token: random,
    range: '7d',
    source: null,
    points: [],
  })
  // only the trending list was read
  expect(fake.state.calls).toBe(1)
  expect((await t.json('/explore/tokens/nope/market')).status).toBe(400)
  expect((await t.json(`/explore/tokens/${JUP}/chart?range=5y`)).status).toBe(400)
  expect((await t.json(`/explore/tokens/${JUP}/chart`)).status).toBe(400)
})

test('token chart: a listed coin draws CoinGecko, at most 200 points ending on the last; a pool draws GeckoTerminal', async () => {
  const t = await setup(market().coingecko)
  await t.snap(held(JUP, 3))
  const { body } = await t.json<TokenChartResponse>(`/explore/tokens/${JUP}/chart?range=24h`)
  expect(body).toMatchObject({ token: JUP, range: '24h', source: 'coingecko' })
  expect(body.points.length).toBeLessThanOrEqual(200)
  expect(body.points.at(-1)![1]).toBe(500)
  expect(body.points.every(([at], i) => i === 0 || at > body.points[i - 1]![0])).toBe(true)

  const pool = await setup(market(false).coingecko)
  await pool.snap(held(JUP, 3))
  const onchain = (await pool.json<TokenChartResponse>(`/explore/tokens/${JUP}/chart?range=7d`)).body
  expect(onchain.source).toBe('geckoterminal')
  expect(onchain.points.map(([, usd]) => usd)).toEqual([3, 4, 5])
})

test('token chart: a token with no history gives no points and no source; a CoinGecko failure is 502', async () => {
  const empty = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) =>
      String(input).includes('/ohlcv/')
        ? Response.json({ data: { attributes: { ohlcv_list: [[Date.now() / 1000, 0, 0, 0, 1, 0]] } } })
        : new Response('{}', { status: 404 }),
  })
  const t = await setup(empty)
  await t.snap(held(JUP, 3))
  expect((await t.json(`/explore/tokens/${JUP}/chart?range=30d`)).body).toEqual({
    token: JUP,
    range: '30d',
    source: null,
    points: [],
  })
  expect((await t.json(`/explore/tokens/${JUP}/market`)).body).toEqual({ token: JUP, market: null })
  const failing = await setup()
  await failing.snap(held(JUP, 3))
  expect((await failing.json(`/explore/tokens/${JUP}/chart?range=30d`)).status).toBe(502)
  expect((await failing.json(`/explore/tokens/${JUP}/market`)).status).toBe(502)
})

test('token detail: a mint that is not a Solana address gives 400 bad_request', async () => {
  const t = await setup()
  for (const mint of ['not-a-mint', '0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl', 'abc']) {
    const res = await t.detail(mint)
    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ error: 'bad_request' })
  }
})

test('token detail: cached 5 minutes per mint', async () => {
  const fake = pricing()
  const t = await setup(fake.coingecko)
  await t.snap(held(JUP, 3))
  expect((await t.detail(JUP)).body.events).toBe(1)
  await t.snap(held(JUP, 4))
  t.advance(4 * 60_000)
  expect((await t.detail(JUP)).body.events).toBe(1)
  expect((await t.detail(BONK)).body.events).toBe(0)
  t.advance(61_000)
  expect((await t.detail(JUP)).body.events).toBe(2)
})

test('token rooms: a full walk from the detail gives every room once, newest (recordedAt, id) first', async () => {
  const t = await setup()
  // 45 rooms, in groups of 3 with the same recordedAt, so the id breaks the ties
  for (let i = 0; i < 45; i++) await t.snap(held(JUP, 3), { ageMs: Math.floor(i / 3) * 60_000, name: `r${i}` })
  await t.snap(held(BONK, 3, 'BONK'), { name: 'other' })
  const first = (await t.detail(JUP)).body
  expect([first.events, first.rooms.length]).toEqual([45, 20])
  const seen = [...first.rooms]
  let cursor = first.nextCursor
  const sizes: number[] = []
  while (cursor) {
    const { status, body } = await t.page(JUP, cursor)
    expect(status).toBe(200)
    sizes.push(body.rooms.length)
    seen.push(...body.rooms)
    cursor = body.nextCursor
  }
  expect(sizes).toEqual([20, 5])
  const expected = (
    await t.db<{ id: string }[]>`
      select r.id from rooms r join room_snapshots s on s.room_id = r.id where r.name like 'r%'
      order by s.recorded_at desc, r.id desc`
  ).map((row) => row.id)
  expect(seen.map((room) => room.id)).toEqual(expected)
  expect(new Set(seen.map((room) => room.id)).size).toBe(45)
  // no cursor is the first page, the same as the detail
  expect((await t.page(JUP)).body).toEqual({ rooms: first.rooms, nextCursor: first.nextCursor! })
  // a mint with no rooms gives an empty last page
  expect((await t.page('11111111111111111111111111111112')).body).toEqual({ rooms: [], nextCursor: null })
})

test('token rooms: a bad cursor or mint gives 400 bad_request', async () => {
  const t = await setup()
  await t.snap(held(JUP, 3))
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  for (const cursor of [
    'garbage',
    b64(['not a date', 'abc']),
    b64(['2026-12-09T10:00:00Z', 'abc']), // not the canonical ISO form
    b64([new Date(START).toISOString(), 'bad id!']),
    b64([new Date(START).toISOString()]),
    b64({ at: new Date(START).toISOString(), id: 'abc' }),
    'x'.repeat(300),
  ]) {
    const res = await t.page(JUP, cursor)
    expect([cursor, res.status, res.body]).toMatchObject([cursor, 400, { error: 'bad_request' }])
  }
  expect((await t.page('not-a-mint')).status).toBe(400)
})

test('token rooms: demo rooms follow the demo crew switch; paging adds no quote call and no cache row', async () => {
  const fake = pricing()
  const off = await setup(fake.coingecko)
  await off.snap(held(JUP, 3), { demo: true })
  expect((await off.page(JUP)).body).toEqual({ rooms: [], nextCursor: null })
  const on = await setup(fake.coingecko, true)
  await on.snap(held(JUP, 3), { demo: true, name: 'demo' })
  expect((await on.page(JUP)).body).toMatchObject({
    rooms: [{ name: 'demo', demo: true }],
    nextCursor: null,
    demo: true,
  })
  expect(fake.state.calls).toBe(0)
  expect((await on.db`select count(*)::int as n from token_cache`)[0]).toEqual({ n: 0 })
})

// the IRL Index week: Monday 00:00 to Monday 00:00 in UTC+7
const MON_LOCAL = Date.parse('2026-12-13T17:00:00Z') // Monday 14 Dec 2026, 00:00 in Jakarta: week 51
const MINUTE = 60_000

test('index week: Sunday 23:59 and Monday 00:00 in UTC+7 fall in different ISO weeks', () => {
  expect(indexWeek(MON_LOCAL - MINUTE)).toEqual({
    number: 50,
    year: 2026,
    start: Date.parse('2026-12-06T17:00:00Z'),
    end: MON_LOCAL,
  })
  expect(indexWeek(MON_LOCAL)).toEqual({ number: 51, year: 2026, start: MON_LOCAL, end: MON_LOCAL + 7 * DAY })
  // around a new year: 2026 has 53 ISO weeks, and 1 Jan 2027 is in week 53 of 2026
  expect(indexWeek(Date.parse('2027-01-01T12:00:00Z'))).toMatchObject({ number: 53, year: 2026 })
  expect(indexWeek(Date.parse('2027-01-03T17:00:00Z'))).toMatchObject({ number: 1, year: 2027 })
  expect(indexWeek(Date.parse('2026-01-01T00:00:00Z'))).toMatchObject({ number: 1, year: 2026 })
})

/** A setup whose clock is `ms` after Monday 00:00 (UTC+7) of week 51. */
async function weekSetup(ms: number, demoCrew = false, db?: Sql) {
  const t = await setup(pricing().coingecko, demoCrew, db)
  t.advance(MON_LOCAL + ms - START)
  return t
}

test('index: a room recorded at Sunday 23:59 local is last week; one at Monday 00:00 is this week', async () => {
  const t = await weekSetup(2 * DAY)
  await t.snap(bag(['a', 3]), { ageMs: 2 * DAY + MINUTE, name: 'sunday' })
  await t.snap(bag(['b', 3]), { ageMs: 2 * DAY, name: 'monday' })
  const res = await t.index()
  expect(res.week).toEqual({
    number: 51,
    year: 2026,
    startsAt: '2026-12-13T17:00:00.000Z',
    endsAt: '2026-12-20T17:00:00.000Z',
  })
  expect(res.totals.events).toBe(1)
  expect(res.tokens.map((x) => [x.token, x.prevRank, x.movement])).toEqual([['b', null, 'new']])
})

test('index: ranks like top tokens, with movement up, down, same and new, people from visits, most held at', async () => {
  const t = await weekSetup(DAY)
  // last week: a #1, b #2, c #3, and 25 more so that `late` is #29, out of the top 25
  await t.snap(bag(['a', 9], ['b', 5], ['c', 4]), { ageMs: 2 * DAY })
  await t.snap(
    bag(...Array.from({ length: 25 }, (_, i): [string, number] => [`f${String(i).padStart(2, '0')}`, 3]), ['late', 3]),
    { ageMs: 3 * DAY },
  )
  // this week: b #1 (up), a #2 (down), c #3 (same), n and late are new
  const one = await t.snap(bag(['b', 9], ['a', 5], ['c', 4], ['n', 3], ['late', 3]), { name: 'one' })
  const two = await t.snap(bag(['b', 3]), { ageMs: 60_000, name: 'two' })
  const three = await t.snap([], { name: 'no bag' })
  await t.visit(one, ...Array.from({ length: 20 }, (_, i) => `p${i}`))
  await t.visit(two, 'p0', 'p1', 'p2', 'q')
  await t.visit(three, 'z')
  await t.ghostVisit(three, 'ghost')
  const res = await t.index()
  expect(res.totals).toEqual({ people: 22, events: 3 })
  expect(res.tokens.map((x) => [x.rank, x.token, x.events, x.holders, x.prevRank, x.movement, x.delta])).toEqual([
    [1, 'b', 2, 12, 2, 'up', 1],
    [2, 'a', 1, 5, 1, 'down', -1],
    [3, 'c', 1, 4, 3, 'same', 0],
    [4, 'late', 1, 3, null, 'new', 0],
    [5, 'n', 1, 3, null, 'new', 0],
  ])
  expect(res.tokens[0]).toMatchObject({
    symbol: 'B',
    sharePct: 54.5,
    quote: { token: 'b', priceUsd: 2 },
  })
  expect(res.newThisWeek).toEqual(['late', 'n'])
  expect(res.mostHeldAt).toEqual({
    token: 'b',
    rooms: [
      { id: one, name: 'one', holders: 9 },
      { id: two, name: 'two', holders: 3 },
    ],
  })
  expect(res.demo).toBeUndefined()
  // nobody's holdings, no place: only the documented keys
  expect(Object.keys(res).sort()).toEqual(['mostHeldAt', 'newThisWeek', 'tokens', 'totals', 'week'])
})

test('index: keeps 25 tokens, caps the share at 100 %, and an empty week has no most held at', async () => {
  const t = await weekSetup(DAY)
  const room = await t.snap(
    bag(...Array.from({ length: 30 }, (_, i): [string, number] => [`t${String(i).padStart(2, '0')}`, 3])),
  )
  await t.snap(bag(['t00', 9]))
  await t.visit(room, ...Array.from({ length: 10 }, (_, i) => `p${i}`))
  const res = await t.index()
  expect(res.tokens).toHaveLength(25)
  expect(res.tokens.map((x) => x.sharePct).slice(0, 2)).toEqual([100, 30])
  const empty = await (await weekSetup(DAY)).index()
  expect([empty.totals, empty.tokens, empty.newThisWeek, empty.mostHeldAt]).toEqual([
    { people: null, events: 0 },
    [],
    [],
    null,
  ])
})

test('index: a demo room counts only with the demo crew on, and then flags the answer', async () => {
  const off = await weekSetup(DAY)
  const ten = Array.from({ length: 10 }, (_, i) => `p${i}`)
  await off.visit(await off.snap(bag(['a', 3])), ...ten)
  await off.visit(await off.snap(bag(['a', 3], ['b', 3]), { demo: true }), 'p0', 'd1', 'd2')
  const plain = await off.index()
  expect([plain.totals, plain.tokens.map((x) => x.token), plain.mostHeldAt?.rooms.length, plain.demo]).toEqual([
    { people: 10, events: 1 },
    ['a'],
    1,
    undefined,
  ])
  const on = await weekSetup(DAY, true)
  await on.visit(await on.snap(bag(['a', 3]), { name: 'real' }), ...ten)
  await on.visit(await on.snap(bag(['a', 4], ['b', 3]), { demo: true, name: 'demo' }), 'p0', 'd1', 'd2')
  const demo = await on.index()
  expect([demo.totals, demo.tokens.map((x) => x.token), demo.demo]).toEqual([
    { people: 12, events: 2 },
    ['a', 'b'],
    true,
  ])
  expect(demo.mostHeldAt?.rooms.map((room) => [room.name, room.demo])).toEqual([
    ['demo', true],
    ['real', undefined],
  ])
  // a demo room of last week alone flags the answer too
  const last = await weekSetup(DAY, true)
  await last.snap(bag(['a', 3]), { demo: true, ageMs: 2 * DAY })
  await last.snap(bag(['a', 3]))
  expect((await last.index()).demo).toBe(true)
})

test('index: cached 5 minutes and never past the week; last week is kept until the week ends', async () => {
  const t = await weekSetup(7 * DAY - 10 * MINUTE) // Sunday 23:50 local
  await t.snap(bag(['a', 3]), { ageMs: 7 * DAY }) // last week
  await t.snap(bag(['b', 3])) // this week
  const first = await t.index()
  expect(first.tokens.map((x) => [x.token, x.movement])).toEqual([['b', 'new']])
  // a late snapshot dated last week does not move the kept ranks; a new one this week shows after 5 minutes
  await t.snap(bag(['c', 3]), { ageMs: 7 * DAY })
  await t.snap(bag(['a', 3]))
  t.advance(4 * MINUTE)
  expect(await t.index()).toEqual(first)
  t.advance(MINUTE + 1)
  expect((await t.index()).tokens.map((x) => [x.token, x.movement])).toEqual([
    ['a', 'same'],
    ['b', 'new'],
  ])
  // 23:56 local, cached until 00:01 but the week ends at 00:00: a new week answers at once, with fresh last-week ranks
  t.advance(4 * MINUTE)
  expect((await t.index()).week.number).toBe(51)
  t.advance(MINUTE)
  const next = await t.index()
  expect(next.week.number).toBe(52)
  expect(next.tokens).toEqual([])
  expect(next.totals.events).toBe(0)
})

test('index: below 10 non-Ghost people, people and every share are null', async () => {
  const t = await weekSetup(DAY)
  const room = await t.snap(bag(['a', 3], ['b', 3]))
  const other = await t.snap(bag(['a', 3]))
  // 9 people, one of them a Ghost in one room only, and 5 Ghosts who never count
  await t.visit(room, ...Array.from({ length: 8 }, (_, i) => `p${i}`))
  await t.ghostVisit(room, 'p8', 'g0', 'g1', 'g2', 'g3', 'g4')
  await t.visit(other, 'p8', 'p0')
  const small = await t.index()
  expect(small.totals).toEqual({ people: null, events: 2 })
  expect(small.tokens.map((x) => [x.token, x.holders, x.sharePct])).toEqual([
    ['a', 6, null],
    ['b', 3, null],
  ])
  // the 10th person shows both, after the cache
  await t.visit(other, 'p9')
  t.advance(5 * MINUTE + 1)
  const ten = await t.index()
  expect(ten.totals.people).toBe(10)
  expect(ten.tokens.map((x) => x.sharePct)).toEqual([60, 30])
})

test('index: last week is stored once and survives a fresh app on the same database', async () => {
  const t = await weekSetup(DAY)
  await t.snap(bag(['a', 9]), { ageMs: 2 * DAY }) // last week: a #1
  await t.snap(bag(['b', 5]), { ageMs: 3 * DAY }) // last week: b #2
  await t.snap(bag(['b', 3], ['a', 3]))
  const before = await t.index()
  expect(before.tokens.map((x) => [x.token, x.prevRank])).toEqual([
    ['a', 1],
    ['b', 2],
  ])
  // a room that now lands in last week would make b #1 on a recompute
  await t.snap(bag(['b', 3]), { ageMs: 4 * DAY })
  const restarted = await weekSetup(DAY, false, t.db)
  const after = await restarted.index()
  expect(after.tokens.map((x) => [x.token, x.prevRank])).toEqual([
    ['a', 1],
    ['b', 2],
  ])
  expect([...(await t.db`select week, tokens from index_weeks`)]).toEqual([{ week: '2026-W50', tokens: '["a","b"]' }])
  // the demo switch keeps its own row
  await (await weekSetup(DAY, true, t.db)).index()
  expect([...(await t.db`select week, tokens from index_weeks order by week`)]).toEqual([
    { week: '2026-W50', tokens: '["a","b"]' },
    { week: '2026-W50:demo', tokens: '["b","a"]' },
  ])
})
