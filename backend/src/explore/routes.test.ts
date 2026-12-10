import type { TokenDetailResponse, TopTokensResponse, TrendingResponse } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { loadEnv } from '../env'
import { createCoinGecko } from '../metrics/coingecko'
import { makeDeps } from '../test-deps'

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

function setup(coingecko?: ReturnType<typeof pricing>['coingecko'], demoCrew = false) {
  let clock = START
  const env = loadEnv({
    COINGECKO_API_KEY: 'k',
    PUBLIC_BASE_URL: 'https://api.tailseek.test',
    DEMO_CREW: demoCrew ? '1' : '0',
  })
  const deps = makeDeps({ now: () => clock, coingecko, env })
  const app = createApp(deps)
  const snap = (
    sharedBag: object[],
    patch: { isPublic?: boolean; ageMs?: number; demo?: boolean; name?: string } = {},
  ) => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, radius_m, is_public, demo, created_at, closes_at) values (?, 'h', ?, 50, ?, ?, 'n', 'l')`,
      [id, patch.name ?? 'r', patch.isPublic === false ? 0 : 1, patch.demo ? 1 : 0],
    )
    deps.db.run('insert into room_snapshots (room_id, recorded_at, data) values (?, ?, ?)', [
      id,
      new Date(clock - (patch.ageMs ?? 0)).toISOString(),
      JSON.stringify({ memberCount: 3, ghostCount: 0, sharedBag, roomPnlPct: null, fearGreed: null, pulsePct: null }),
    ])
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
  return { snap, get, trending, detail, db: deps.db, advance: (ms: number) => (clock += ms) }
}

test('counts the rooms and holders of the last 7 days of public rooms, with quotes', async () => {
  const t = setup(pricing().coingecko)
  t.snap(bag(['a', 5], ['b', 2]))
  t.snap(bag(['a', 3]), { ageMs: 6 * DAY })
  t.snap(bag(['a', 9], ['z', 9]), { ageMs: 8 * DAY })
  t.snap(bag(['a', 9], ['z', 9]), { isPublic: false })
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
  const t = setup()
  t.snap(bag(['c', 4], ['b', 4], ['a', 9]))
  t.snap(bag(['c', 4], ['b', 4], ['a', 1]))
  t.snap(bag(['c', 1]))
  expect((await t.get()).tokens.map((x) => x.token)).toEqual(['c', 'a', 'b'])
  // equal events: holders decide; equal events and holders: symbol decides
  const ties = setup()
  ties.snap(bag(['m', 2], ['n', 5], ['z', 3], ['y', 3]))
  expect((await ties.get()).tokens.map((x) => x.token)).toEqual(['n', 'y', 'z', 'm'])
  const many = setup()
  many.snap(bag(...Array.from({ length: 12 }, (_, i): [string, number] => [`t${String(i).padStart(2, '0')}`, 1])))
  expect((await many.get()).tokens).toHaveLength(10)
})

test('no snapshot gives an empty list; a CoinGecko failure gives null quotes', async () => {
  const t = setup()
  expect((await t.get()).tokens).toEqual([])
  t.advance(6 * 60_000)
  t.snap(bag(['a', 1]))
  expect((await t.get()).tokens[0]).toEqual({
    token: 'a',
    symbol: 'A',
    events: 1,
    holders: 1,
    quote: { token: 'a', symbol: 'A', imageUrl: null, priceUsd: null, change24hPct: null },
  })
})

test('ties and the symbol of a token follow the snapshot order, not recordedAt', async () => {
  const t = setup()
  const row = (token: string, symbol: string) => ({ token, symbol, holders: 1, avgHoldDays: null })
  // the first snapshot is the older one: it names `q` first and gives `a` its first symbol
  t.snap([row('q', 'S'), row('a', 'OLD')], { ageMs: DAY })
  t.snap([row('p', 'S'), row('a', 'NEW')])
  const res = await t.get()
  expect(res.tokens.map((x) => [x.token, x.symbol])).toEqual([
    ['a', 'OLD'],
    ['q', 'S'],
    ['p', 'S'],
  ])
})

test('the answer is cached for 5 minutes', async () => {
  const t = setup()
  t.snap(bag(['a', 1]))
  expect((await t.get()).tokens).toHaveLength(1)
  t.snap(bag(['b', 1]))
  t.advance(4 * 60_000)
  expect((await t.get()).tokens).toHaveLength(1)
  t.advance(61_000)
  expect((await t.get()).tokens).toHaveLength(2)
})

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('trending: dedupes pools, drops stables, keeps the top 5 in order, counts the events', async () => {
  const fake = pricing(['a', 'b', 'a', USDC, 'c', 'd', 'e', 'f'])
  const t = setup(fake.coingecko)
  t.snap(bag(['a', 1], ['c', 1]))
  t.snap(bag(['a', 2]), { ageMs: 6 * DAY })
  t.snap(bag(['a', 2], ['b', 1]), { ageMs: 8 * DAY })
  t.snap(bag(['a', 2]), { isPublic: false })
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
  const t = setup(pricing(['a', 'b']).coingecko)
  t.snap(bag(['a', 3]))
  t.snap(bag(['a', 3], ['b', 3]), { demo: true })
  expect((await t.get()).tokens.map((x) => [x.token, x.events])).toEqual([['a', 1]])
  expect((await t.trending()).tokens.map((x) => [x.token, x.heldAtEvents])).toEqual([
    ['a', 1],
    ['b', 0],
  ])
})

test('trending: cached for 5 minutes', async () => {
  const fake = pricing(['a'])
  const t = setup(fake.coingecko)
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
  const t = setup(fake.coingecko)
  expect(await t.trending()).toEqual({ tokens: [] })
  expect(await t.trending()).toEqual({ tokens: [] })
  expect(fake.state.trendingCalls).toBe(2)
})

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xaB7763kUWoKqUX'
const held = (token: string, holders: number, symbol = 'JUP') => [{ token, symbol, holders, avgHoldDays: null }]

test('token detail: the public rooms of the last 7 days that held the token, newest first, with a quote', async () => {
  const t = setup(pricing().coingecko)
  // the symbol is the one top tokens picks: the first snapshot scanned, not the newest
  t.snap(held(JUP, 3), { ageMs: 6 * DAY, name: 'old' })
  t.snap([...held(BONK, 9, 'BONK'), ...held(JUP, 4, 'JUP2')], { ageMs: DAY, name: 'new' })
  t.snap(held(JUP, 9), { ageMs: 8 * DAY, name: 'too old' })
  t.snap(held(JUP, 9), { isPublic: false, name: 'private' })
  t.snap(held(BONK, 9, 'BONK'), { name: 'other token' })
  const { status, body } = await t.detail(JUP)
  expect(status).toBe(200)
  expect(body).toEqual({
    token: JUP,
    symbol: 'JUP',
    quote: { token: JUP, symbol: JUP.toUpperCase(), imageUrl: `https://i/${JUP}`, priceUsd: 2, change24hPct: 3 },
    events: 2,
    holders: 7,
    rooms: [
      { id: expect.any(String), name: 'new', holders: 4, recordedAt: new Date(START - DAY).toISOString() },
      { id: expect.any(String), name: 'old', holders: 3, recordedAt: new Date(START - 6 * DAY).toISOString() },
    ],
    since: new Date(START - 7 * DAY).toISOString(),
  })
})

test('token detail: keeps the 20 newest rooms but counts them all', async () => {
  const t = setup()
  for (let i = 0; i < 25; i++) t.snap(held(JUP, 3), { ageMs: i * 60_000, name: `r${i}` })
  const { body } = await t.detail(JUP)
  expect(body.events).toBe(25)
  expect(body.holders).toBe(75)
  expect(body.rooms.map((room) => room.name)).toEqual(Array.from({ length: 20 }, (_, i) => `r${i}`))
})

test('token detail: a demo room counts only with the demo crew on, and then flags itself and the answer', async () => {
  const off = setup()
  off.snap(held(JUP, 3), { name: 'real' })
  off.snap(held(JUP, 4), { demo: true, ageMs: 60_000, name: 'demo' })
  const plain = (await off.detail(JUP)).body
  expect([plain.events, plain.demo, plain.rooms.map((room) => [room.name, room.demo])]).toEqual([
    1,
    undefined,
    [['real', undefined]],
  ])
  const on = setup(undefined, true)
  on.snap(held(JUP, 3), { name: 'real' })
  on.snap(held(JUP, 4), { demo: true, ageMs: 60_000, name: 'demo' })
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
  const t = setup(pricing([BONK]).coingecko)
  t.snap(held(USDC, 5, 'USDC'))
  expect((await t.detail(BONK)).body).toEqual({
    token: BONK,
    symbol: BONK.toUpperCase(),
    quote: { token: BONK, symbol: BONK.toUpperCase(), imageUrl: `https://i/${BONK}`, priceUsd: 2, change24hPct: 3 },
    events: 0,
    holders: 0,
    rooms: [],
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
  const t = setup(unknown)
  t.snap(held(JUP, 3))
  expect((await t.detail(BONK)).body).toMatchObject({ symbol: null, quote: null, events: 0 })
  expect((await t.detail(JUP)).body).toMatchObject({ symbol: 'JUP', quote: null, events: 1 })
  const failing = setup()
  failing.snap(held(JUP, 3))
  expect((await failing.detail(JUP)).body).toMatchObject({ symbol: 'JUP', quote: null, events: 1 })
})

test('token detail: a mint with no events that is not trending gets no quote call and no cache row', async () => {
  const fake = pricing([BONK])
  const t = setup(fake.coingecko)
  const random = '11111111111111111111111111111112'
  expect((await t.detail(random)).body).toEqual({
    token: random,
    symbol: null,
    quote: null,
    events: 0,
    holders: 0,
    rooms: [],
    since: new Date(START - 7 * DAY).toISOString(),
  })
  await t.detail(JUP)
  // the only calls are one trending list and the quote of the trending BONK (price and logo), cached for later
  expect(fake.state).toEqual({ calls: 3, trendingCalls: 1 })
  const keys = t.db.query('select key from token_cache').all() as { key: string }[]
  expect(keys.map((row) => row.key)).toEqual([`quote:${BONK}`])
})

test('token detail: a mint that is not a Solana address gives 400 bad_request', async () => {
  const t = setup()
  for (const mint of ['not-a-mint', '0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl', 'abc']) {
    const res = await t.detail(mint)
    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ error: 'bad_request' })
  }
})

test('token detail: cached 5 minutes per mint', async () => {
  const fake = pricing()
  const t = setup(fake.coingecko)
  t.snap(held(JUP, 3))
  expect((await t.detail(JUP)).body.events).toBe(1)
  t.snap(held(JUP, 4))
  t.advance(4 * 60_000)
  expect((await t.detail(JUP)).body.events).toBe(1)
  expect((await t.detail(BONK)).body.events).toBe(0)
  t.advance(61_000)
  expect((await t.detail(JUP)).body.events).toBe(2)
})
