import type { TopTokensResponse } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createCoinGecko } from '../metrics/coingecko'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const at = (minutes: number) => new Date(START + minutes * 60_000).toISOString()

/** A CoinGecko that prices every token at 2 USD, +3 %, with a logo, and counts its calls. */
function pricing() {
  const state = { calls: 0 }
  const coingecko = createCoinGecko({
    apiKey: 'k',
    fetch: async (input) => {
      state.calls++
      const url = new URL(String(input))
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
  const snap = (sharedBag: object[], patch: { isPublic?: boolean; ageMs?: number } = {}) => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at) values (?, 'h', 'r', 50, ?, 'n', 'l')`,
      [id, patch.isPublic === false ? 0 : 1],
    )
    deps.db.run('insert into room_snapshots (room_id, recorded_at, data) values (?, ?, ?)', [
      id,
      new Date(clock - (patch.ageMs ?? 0)).toISOString(),
      JSON.stringify({ memberCount: 3, ghostCount: 0, sharedBag, roomPnlPct: null, fearGreed: null, pulsePct: null }),
    ])
  }
  const get = async () =>
    (
      await app.request('/explore/top-tokens', { headers: { 'x-forwarded-for': '3.3.3.3' } })
    ).json() as Promise<TopTokensResponse>
  return { snap, get, advance: (ms: number) => (clock += ms) }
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
