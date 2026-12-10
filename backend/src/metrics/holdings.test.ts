import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { testDb } from '../test-db'
import { makeDeps } from '../test-deps'
import { createCoinGecko } from './coingecko'
import { pickerHoldings } from './holdings'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const OWNER = 'BPFLoaderUpgradeab1e11111111111111111111111'

test('picker: top 10 by value, USDC isStable, holdDays null before the trade scan', () => {
  const balances = Array.from({ length: 12 }, (_, i) => ({ address: `mint${i}`, symbol: `T${i}`, valueUsd: i }))
  balances.push({ address: USDC, symbol: 'USDC', valueUsd: 5.5 })
  const picked = pickerHoldings(balances)
  expect(picked.map((holding) => holding.token)).toEqual([
    'mint11',
    'mint10',
    'mint9',
    'mint8',
    'mint7',
    'mint6',
    USDC,
    'mint5',
    'mint4',
    'mint3',
  ])
  expect(picked[6]).toEqual({ token: USDC, symbol: 'USDC', holdDays: null, isStable: true })
  expect(picked[0]).toEqual({ token: 'mint11', symbol: 'T11', holdDays: null, isStable: false })
})

test('picker: a $0 airdrop, dust under $1 and a token without a symbol are left out', () => {
  const picked = pickerHoldings([
    { address: 'bonkmint', symbol: 'BONK', valueUsd: 20 },
    { address: 'airdrop', symbol: 'ROCK', valueUsd: 0 },
    { address: 'dust', symbol: 'DUST', valueUsd: 0.99 },
    { address: 'unnamed', symbol: '', valueUsd: 500 },
  ])
  expect(picked.map((holding) => holding.token)).toEqual(['bonkmint'])
})

/** An app whose CoinGecko client answers with `reply` and records every request. */
async function setup(reply: () => Response) {
  const requests: Request[] = []
  const coingecko = createCoinGecko({
    apiKey: 'test-key',
    fetch: async (input, init) => {
      requests.push(new Request(input, init))
      return reply()
    },
  })
  const state = { clock: 0 }
  const deps = makeDeps({ now: () => state.clock, coingecko })
  await deps.db`insert into profiles (id, address, created_at) values ('p1', ${OWNER}, 'now')`
  const token = await createSession(deps.db, 'p1', 0)
  const app = createApp(deps)
  const get = (auth = true) =>
    app.request('/me/holdings', { headers: auth ? { authorization: `Bearer ${token}` } : {} })
  return { state, requests, get }
}

const balancesReply = () =>
  Response.json({
    data: {
      attributes: {
        balances: [
          { address: USDC, symbol: 'USDC', amount: '1234.5678', value_usd: '1234.57', token_type: 'spl' },
          { address: 'bonkmint', symbol: 'BONK', amount: '987654321', value_usd: 2222.22, token_type: 'spl' },
        ],
      },
    },
  })

test('GET /me/holdings answers from one balances call, with no amount and no USD value', async () => {
  const { requests, get } = await setup(balancesReply)
  const response = await get()
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body).toEqual({
    holdings: [
      { token: 'bonkmint', symbol: 'BONK', holdDays: null, isStable: false },
      { token: USDC, symbol: 'USDC', holdDays: null, isStable: true },
    ],
  })
  expect(requests).toHaveLength(1)
  const url = new URL(requests[0]!.url)
  expect(url.origin + url.pathname).toBe(`https://pro-api.coingecko.com/api/v3/onchain/wallets/${OWNER}/balances`)
  expect(url.searchParams.get('networks')).toBe('solana')
  expect(requests[0]!.headers.get('x-cg-pro-api-key')).toBe('test-key')
})

test('GET /me/holdings needs a session', async () => {
  const { requests, get } = await setup(balancesReply)
  expect((await get(false)).status).toBe(401)
  expect(requests).toHaveLength(0)
})

test('a CoinGecko error or an unknown body shape gives 502 upstream_error', async () => {
  for (const reply of [
    () => new Response('busy', { status: 429 }),
    () => Response.json({ data: { attributes: {} } }),
    () => new Response('not json'),
  ]) {
    await testDb.db.unsafe('delete from sessions; delete from profiles; delete from token_cache')
    const response = await (await setup(reply)).get()
    expect(response.status).toBe(502)
    expect((await response.json()).error).toBe('upstream_error')
  }
})

test('GET /me/holdings answers from the cache for 2 minutes, with one CoinGecko call for requests at once', async () => {
  const { state, requests, get } = await setup(balancesReply)
  const [first, second] = await Promise.all([get(), get()])
  expect([first.status, second.status]).toEqual([200, 200])
  expect(requests).toHaveLength(1)
  state.clock += 2 * 60_000 - 1
  expect((await (await get()).json()).holdings).toHaveLength(2)
  expect(requests).toHaveLength(1)
  state.clock += 1
  await get()
  expect(requests).toHaveLength(2)
})

test('a failed CoinGecko call is not cached', async () => {
  let fail = true
  const { requests, get } = await setup(() => (fail ? new Response('busy', { status: 429 }) : balancesReply()))
  expect((await get()).status).toBe(502)
  fail = false
  expect((await get()).status).toBe(200)
  expect(requests).toHaveLength(2)
})
