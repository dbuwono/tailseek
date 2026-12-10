import { expect, test } from 'bun:test'

import { createCoinGecko, UpstreamError, WSOL } from './coingecko'
import { rejection } from '../test-db'

const OWNER = 'BPFLoaderUpgradeab1e11111111111111111111111'

/**
 * A client whose fetch answers with `reply(url)` and records every URL and sleep. The clock moves only when a sleep
 * ends, as a timer does: sleeps that start together all start at the same time.
 */
function client(reply: (url: URL) => unknown) {
  const urls: URL[] = []
  const sleeps: number[] = []
  const state = { clock: 0 }
  const coingecko = createCoinGecko({
    apiKey: 'test-key',
    now: () => state.clock,
    sleep: (ms) => {
      sleeps.push(ms)
      const wake = state.clock + ms
      return Promise.resolve().then(() => void (state.clock = Math.max(state.clock, wake)))
    },
    fetch: async (input, init) => {
      const url = new URL(String(input))
      urls.push(url)
      expect(new Headers(init?.headers).get('x-cg-pro-api-key')).toBe('test-key')
      const body = reply(url)
      return body instanceof Response ? body : Response.json(body)
    },
  })
  return { coingecko, urls, sleeps, state }
}

const GLOBAL = { data: { fear_and_greed_index: { value: 12 } } }
const NO_BALANCES = { data: { attributes: { total_value_usd: '0', balances: [] } } }

test('the client sends x-cg-pro-api-key and a background call waits after 350 calls in one minute', async () => {
  const { coingecko, urls, sleeps } = client(() => GLOBAL)
  const calls = Array.from({ length: 351 }, () => coingecko.global())
  expect(await Promise.all(calls)).toEqual(Array(351).fill({ fearGreed: 12 }))
  expect(urls).toHaveLength(351)
  expect(sleeps).toEqual([60_000])
})

test('background calls wait in one queue: 1,050 calls sleep only twice', async () => {
  const { coingecko, urls, sleeps } = client(() => GLOBAL)
  await Promise.all(Array.from({ length: 1_050 }, () => coingecko.global()))
  expect(urls).toHaveLength(1_050)
  expect(sleeps).toEqual([60_000, 60_000])
})

test('serverNow follows the Date header of the last answer, and an answer without one keeps it', async () => {
  const date = 'Tue, 08 Dec 2026 13:59:15 GMT'
  const { coingecko, state } = client((url) =>
    url.pathname.endsWith('/global') ? new Response(JSON.stringify(GLOBAL), { headers: { date } }) : NO_BALANCES,
  )
  state.clock = Date.parse(date) + 1_051
  expect(coingecko.serverNow()).toBe(state.clock)
  await coingecko.global()
  expect(coingecko.serverNow()).toBe(Date.parse(date))
  await coingecko.walletBalances(OWNER)
  state.clock += 5_000
  expect(coingecko.serverNow()).toBe(Date.parse(date) + 5_000)
})

test('an interactive call uses the last 50 calls of the minute, and fails when the wait is over 1 second', async () => {
  const { coingecko, sleeps, state } = client((url) => (url.pathname.endsWith('/balances') ? NO_BALANCES : GLOBAL))
  await Promise.all(Array.from({ length: 350 }, () => coingecko.global()))
  await Promise.all(Array.from({ length: 50 }, () => coingecko.walletBalances(OWNER, true)))
  expect(sleeps).toEqual([])
  const error = await coingecko.walletBalances(OWNER, true).catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(UpstreamError)
  expect(String(error)).toContain('wallet balances: rate limit')
  expect(sleeps).toEqual([])
  state.clock = 59_500
  expect(await coingecko.walletBalances(OWNER, true)).toEqual({ totalValueUsd: 0, balances: [] })
  expect(sleeps).toEqual([500])
})

test('balances: a symbol is upper case, whatever CoinGecko sends', async () => {
  const row = { address: 'bonkmint', value_usd: '100', price_usd: '1', balance: '1', coingecko_coin_id: null }
  const { coingecko } = client(() => ({
    data: { attributes: { total_value_usd: '100', balances: [{ ...row, symbol: 'Bonk' }] } },
  }))
  expect((await coingecko.walletBalances(OWNER)).balances[0]?.symbol).toBe('BONK')
})

test('balances: native and wrapped SOL become one SOL row on the solana coin, wrapped first or not', async () => {
  const { coingecko } = client(() => ({
    data: {
      attributes: {
        total_value_usd: '300.5',
        balances: [
          {
            address: WSOL,
            token_type: 'spl',
            symbol: 'WSOL',
            value_usd: '15',
            price_usd: '150',
            balance: '0.1',
            coingecko_coin_id: 'wrapped-solana',
          },
          {
            address: '11111111111111111111111111111111',
            token_type: 'native',
            symbol: 'SOL',
            value_usd: '200.5',
            price_usd: '150',
            balance: '1.33',
            coingecko_coin_id: 'solana',
          },
          {
            address: 'bonkmint',
            token_type: 'spl',
            symbol: 'BONK',
            value_usd: '100',
            price_usd: '0.00002',
            balance: '5000000',
            coingecko_coin_id: null,
          },
        ],
      },
    },
  }))
  expect(await coingecko.walletBalances(OWNER)).toEqual({
    totalValueUsd: 300.5,
    balances: [
      { address: WSOL, symbol: 'SOL', valueUsd: 215.5, priceUsd: 150, coinId: 'solana' },
      { address: 'bonkmint', symbol: 'BONK', valueUsd: 100, priceUsd: 0.00002, coinId: null },
    ],
  })
})

test('PnL rows: counts, amounts and a missing average buy price', async () => {
  const { coingecko } = client(() => ({
    data: {
      attributes: {
        token_stats: [
          {
            address: 'bonkmint',
            total_buy_count: 3,
            total_sell_count: 1,
            average_buy_price_usd: '0.00001',
            total_buy_token_amount: '900',
            total_sell_token_amount: '450',
            unrealized_pnl_usd: '12.5',
          },
          {
            address: 'airdrop',
            total_buy_count: 0,
            total_sell_count: 0,
            average_buy_price_usd: null,
            unrealized_pnl_usd: null,
          },
        ],
      },
    },
  }))
  expect(await coingecko.walletPnl(OWNER)).toEqual([
    {
      address: 'bonkmint',
      buyCount: 3,
      sellCount: 1,
      avgBuyUsd: 0.00001,
      boughtAmount: 900,
      soldAmount: 450,
      unrealizedPnlUsd: 12.5,
    },
    {
      address: 'airdrop',
      buyCount: 0,
      sellCount: 0,
      avgBuyUsd: null,
      boughtAmount: 0,
      soldAmount: 0,
      unrealizedPnlUsd: null,
    },
  ])
})

test('trades follow the cursor and stop after 10 pages as truncated; an undated row is dropped as missing', async () => {
  const dated = {
    block_timestamp: '2026-11-01T10:00:00Z',
    from_token_address: WSOL,
    to_token_address: 'bonkmint',
    to_token_amount: '1280000.5',
    price_to_in_usd: '0.0000018668',
  }
  const parsed = {
    at: Date.parse('2026-11-01T10:00:00Z'),
    from: WSOL,
    to: 'bonkmint',
    toAmount: 1_280_000.5,
    toPriceUsd: 0.0000018668,
  }
  const undated = client(() => ({
    data: [{ attributes: dated }, { attributes: { ...dated, block_timestamp: 'soon' } }],
    meta: {},
  })).coingecko
  expect(await undated.walletTrades(OWNER, 100, 200)).toEqual({ rows: [parsed], truncated: true })
  const { coingecko, urls } = client(() => ({ data: [{ attributes: dated }], meta: { next_cursor: 'more' } }))
  const { rows: trades, truncated } = await coingecko.walletTrades(OWNER, 100, 200)
  expect(truncated).toBe(true)
  expect(trades).toEqual(Array(10).fill(parsed))
  expect(urls[0]!.searchParams.get('from')).toBe('100')
  expect(urls[0]!.searchParams.get('to')).toBe('200')
  expect(urls[0]!.searchParams.has('cursor')).toBe(false)
  expect(urls[1]!.searchParams.get('cursor')).toBe('more')
})

test('transfers, daily candles oldest first, token categories', async () => {
  const { coingecko } = client((url) => {
    if (url.pathname.endsWith('/transfers'))
      return {
        data: [{ attributes: { block_timestamp: '2026-11-02T00:00:00Z', token_address: 'bonkmint', direction: 'in' } }],
        meta: {},
      }
    if (url.pathname.includes('/ohlcv/'))
      return {
        data: {
          attributes: {
            ohlcv_list: [
              [172_800, 1, 1, 1, 2, 9],
              [86_400, 1, 1, 1, 3, 9],
            ],
          },
        },
      }
    return { data: { attributes: { categories: ['Meme', 'Dog'] } } }
  })
  expect(await coingecko.walletTransfers(OWNER, 1, 2)).toEqual({
    rows: [{ at: Date.parse('2026-11-02T00:00:00Z'), token: 'bonkmint', inbound: true }],
    truncated: false,
  })
  const undated = client(() => ({
    data: [{ attributes: { block_timestamp: null, token_address: 'bonkmint', direction: 'in' } }],
    meta: {},
  })).coingecko
  expect(await undated.walletTransfers(OWNER, 1, 2)).toEqual({ rows: [], truncated: true })
  expect(await coingecko.tokenOhlcvDay('bonkmint')).toEqual([
    { at: 86_400_000, close: 3 },
    { at: 172_800_000, close: 2 },
  ])
  expect(await coingecko.tokenInfo('bonkmint')).toEqual({ categories: ['Meme', 'Dog'] })
})

test('wrapped SOL takes its categories from the solana coin', async () => {
  const { coingecko, urls } = client(() => ({ categories: ['Layer 1 (L1)', 'Smart Contract Platform', 3] }))
  expect(await coingecko.tokenInfo(WSOL)).toEqual({ categories: ['Layer 1 (L1)', 'Smart Contract Platform'] })
  expect(urls[0]!.pathname).toBe('/api/v3/coins/solana')
})

test('a 429 or a body of another shape is an UpstreamError that names neither key nor wallet', async () => {
  const limited = client(() => new Response('slow down', { status: 429 })).coingecko
  const error = await limited.walletPnl(OWNER).catch((caught: unknown) => caught)
  expect(error).toBeInstanceOf(UpstreamError)
  expect(String(error)).not.toContain(OWNER)
  expect(String(error)).not.toContain('test-key')
  const odd = client(() => ({ data: { attributes: {} } })).coingecko
  expect(await rejection(odd.walletPnl(OWNER))).toBeInstanceOf(UpstreamError)
  const noAttributes = client(() => ({ data: {} })).coingecko
  expect(await rejection(noAttributes.tokenInfo('bonkmint'))).toBeInstanceOf(UpstreamError)
})

test('a token with no pool or no page gives no candles and no categories; a 500 is still an error', async () => {
  const missing = client(() => new Response('{}', { status: 404 })).coingecko
  expect(await missing.tokenOhlcvDay('newmint')).toEqual([])
  expect(await missing.tokenInfo('newmint')).toEqual({ categories: [] })
  expect(await missing.coinDailyCloses('gone')).toEqual([])
  const broken = client(() => new Response('{}', { status: 500 })).coingecko
  expect(await rejection(broken.tokenOhlcvDay('newmint'))).toBeInstanceOf(UpstreamError)
})

test('a listed coin gives daily prices from all markets, oldest first', async () => {
  const { coingecko, urls } = client(() => ({
    prices: [
      [2_000, 5],
      [1_000, 4],
    ],
    market_caps: [],
    total_volumes: [],
  }))
  expect(await coingecko.coinDailyCloses('solana')).toEqual([
    { at: 1_000, close: 4 },
    { at: 2_000, close: 5 },
  ])
  expect(urls[0]!.pathname).toBe('/api/v3/coins/solana/market_chart')
  expect(urls[0]!.searchParams.get('days')).toBe('365')
  expect(urls[0]!.searchParams.get('interval')).toBe('daily')
})

test('token prices come from the onchain price endpoint, 100 tokens a call, and skip a token without a price', async () => {
  const tokens = Array.from({ length: 101 }, (_, i) => `t${i}`)
  const asked = (url: URL) => url.pathname.split('/').at(-1)!.split(',')
  const { coingecko, urls } = client((url) => ({
    data: {
      attributes: {
        token_prices: Object.fromEntries(asked(url).map((token) => [token, token === 't0' ? null : '0.5'])),
      },
    },
  }))
  const prices = await coingecko.tokenPrices(tokens)
  expect(urls.map((url) => asked(url).length)).toEqual([100, 1])
  expect(urls[0]!.pathname).toStartWith('/api/v3/onchain/simple/networks/solana/token_price/')
  expect(prices.get('t1')).toBe(0.5)
  expect(prices.has('t0')).toBe(false)
  expect(prices.size).toBe(100)
})

test('token prices of an unknown body shape are an UpstreamError', async () => {
  const { coingecko } = client(() => ({ data: { attributes: { token_prices: 'none' } } }))
  expect(await rejection(coingecko.tokenPrices(['a']))).toBeInstanceOf(UpstreamError)
})

test('token prices use the interactive lane, so a full background minute does not hold the pulse', async () => {
  const { coingecko, sleeps } = client((url) =>
    url.pathname.includes('/token_price/') ? { data: { attributes: { token_prices: { a: '2' } } } } : GLOBAL,
  )
  await Promise.all(Array.from({ length: 350 }, () => coingecko.global()))
  expect(await coingecko.tokenPrices(['a'])).toEqual(new Map([['a', 2]]))
  expect(sleeps).toEqual([])
})

test('quotes ask the price call with the 24 h change (100 tokens) and the multi call for the logo (50 tokens)', async () => {
  const tokens = Array.from({ length: 101 }, (_, i) => `t${i}`)
  const asked = (url: URL) => url.pathname.split('/').at(-1)!.split(',')
  const { coingecko, urls } = client((url) =>
    url.pathname.includes('/token_price/')
      ? {
          data: {
            attributes: {
              token_prices: Object.fromEntries(asked(url).map((token) => [token, token === 't0' ? null : '0.5'])),
              h24_price_change_percentage: Object.fromEntries(asked(url).map((token) => [token, '-1.25'])),
            },
          },
        }
      : {
          data: asked(url).map((token) => ({
            attributes: { address: token, symbol: token.toUpperCase(), image_url: `https://img/${token}.png` },
          })),
        },
  )
  const quotes = await coingecko.quotes(tokens)
  const prices = urls.filter((url) => url.pathname.includes('/token_price/'))
  const multi = urls.filter((url) => url.pathname.includes('/tokens/multi/'))
  expect(prices.map((url) => asked(url).length)).toEqual([100, 1])
  expect(prices[0]!.searchParams.get('include_24hr_price_change')).toBe('true')
  expect(multi.map((url) => asked(url).length)).toEqual([50, 50, 1])
  expect(multi[0]!.pathname).toStartWith('/api/v3/onchain/networks/solana/tokens/multi/')
  expect(quotes.get('t1')).toEqual({ symbol: 'T1', imageUrl: 'https://img/t1.png', priceUsd: 0.5, change24hPct: -1.25 })
  expect(quotes.get('t0')).toEqual({
    symbol: 'T0',
    imageUrl: 'https://img/t0.png',
    priceUsd: null,
    change24hPct: -1.25,
  })
})

test('a token that CoinGecko does not know gets null fields, and a failed call is an UpstreamError', async () => {
  const known = client((url) =>
    url.pathname.includes('/token_price/') ? { data: { attributes: { token_prices: {} } } } : { data: [] },
  )
  expect((await known.coingecko.quotes(['a'])).get('a')).toEqual({
    symbol: '',
    imageUrl: null,
    priceUsd: null,
    change24hPct: null,
  })
  const failing = client(() => new Response('{}', { status: 500 }))
  expect(await rejection(failing.coingecko.quotes(['a']))).toBeInstanceOf(UpstreamError)
})
