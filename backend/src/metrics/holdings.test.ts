import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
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

/** An app whose Coingecko client answers with `reply` and records every request. */
function setup(reply: () => Response) {
  const requests: Request[] = []
  const coingecko = createCoinGecko({
    apiKey: 'test-key',
    fetch: async (input, init) => {
      requests.push(new Request(input, init))
      return reply()
    },
  })
  const deps = makeDeps({ now: () => 0, coingecko })
  deps.db.run("insert into profiles (id, address, created_at) values ('p1', ?, 'now')", [OWNER])
  const token = createSession(deps.db, 'p1', 0)
  const get = (auth = true) =>
    createApp(deps).request('/me/holdings', { headers: auth ? { authorization: `Bearer ${token}` } : {} })
  return { requests, get }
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
  const { requests, get } = setup(balancesReply)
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
  const { requests, get } = setup(balancesReply)
  expect((await get(false)).status).toBe(401)
  expect(requests).toHaveLength(0)
})

test('a Coingecko error or an unknown body shape gives 502 upstream_error', async () => {
  for (const reply of [
    () => new Response('busy', { status: 429 }),
    () => Response.json({ data: { attributes: {} } }),
    () => new Response('not json'),
  ]) {
    const response = await setup(reply).get()
    expect(response.status).toBe(502)
    expect((await response.json()).error).toBe('upstream_error')
  }
})
