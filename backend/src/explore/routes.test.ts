import type { TopTokensResponse, TrendingResponse } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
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

function setup(coingecko?: ReturnType<typeof pricing>['coingecko']) {
  let clock = START
  const deps = makeDeps({ now: () => clock, coingecko })
  const app = createApp(deps)
  const snap = (sharedBag: object[], patch: { isPublic?: boolean; ageMs?: number; demo?: boolean } = {}) => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, radius_m, is_public, demo, created_at, closes_at) values (?, 'h', 'r', 50, ?, ?, 'n', 'l')`,
      [id, patch.isPublic === false ? 0 : 1, patch.demo ? 1 : 0],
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
  return { snap, get, trending, advance: (ms: number) => (clock += ms) }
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
