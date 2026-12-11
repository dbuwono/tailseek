import { expect, spyOn, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { createTasks } from '../tasks'
import { makeDeps } from '../test-deps'
import { testDb } from '../test-db'
import { createCoinGecko, WSOL, type CoinGecko } from './coingecko'
import { createMetrics, type WalletMetrics } from './engine'

const DAY = 86_400_000
const START = Date.UTC(2026, 11, 8, 12)
const OWNER = 'BPFLoaderUpgradeab1e11111111111111111111111'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const ago = (days: number) => new Date(START - days * DAY).toISOString()

type Wallet = {
  balances: { address: string; symbol: string; value_usd: string; price_usd: string; coingecko_coin_id?: string }[]
  pnl: Record<string, unknown>[]
  trades: {
    block_timestamp: string
    from_token_address: string
    to_token_address: string
    to_token_amount?: string
    price_to_in_usd?: string
  }[]
}

/** 365 daily closes ending today: `close(daysAgo)` gives each one. */
const ohlcv = (close: (daysAgo: number) => number) =>
  Array.from({ length: 365 }, (_, daysAgo) => [
    Math.floor((START - daysAgo * DAY) / DAY) * 86_400,
    0,
    0,
    0,
    close(daysAgo),
    0,
  ])

const CANDLES: Record<string, ReturnType<typeof ohlcv>> = {
  [BONK]: ohlcv((daysAgo) => (daysAgo > 150 ? 2 : daysAgo > 90 ? 0.8 : 1.5)),
  [JUP]: ohlcv((daysAgo) => (daysAgo > 50 ? 1 : 0.7)),
}
const NEW = 'NewTokenWithNoPoo1111111111111111111111111'
const SOL_CHART = Array.from({ length: 366 }, (_, i) => [START - (365 - i) * DAY, 365 - i > 100 ? 200 : 80])
// CoinGecko lists no narrative on the onchain page of wrapped SOL; it sits on the `solana` coin.
const CATEGORIES: Record<string, string[]> = { [BONK]: ['Meme'], [JUP]: ['DeFi'] }
const SOL_COIN_CATEGORIES = ['Layer 1 (L1)', 'Smart Contract Platform']

/**
 * BONK: held 200 days through -60%, never sold, one dip buy. SOL: its earliest row is a swap out 300 days ago, so held
 * 300 days, through -60% on the chart of all markets. JUP: 60% sold a few days after a 30% drop. NEW: no pool and no
 * evidence.
 */
const FULL: Wallet = {
  balances: [
    {
      address: '11111111111111111111111111111111',
      symbol: 'SOL',
      value_usd: '300',
      price_usd: '150',
      coingecko_coin_id: 'solana',
    },
    { address: BONK, symbol: 'BONK', value_usd: '500', price_usd: '1.5' },
    { address: JUP, symbol: 'JUP', value_usd: '100', price_usd: '0.7' },
    { address: USDC, symbol: 'USDC', value_usd: '50', price_usd: '1' },
    { address: NEW, symbol: 'NEW', value_usd: '50', price_usd: '2' },
  ],
  pnl: [
    {
      address: BONK,
      total_buy_count: 2,
      total_sell_count: 0,
      average_buy_price_usd: '1',
      total_buy_token_amount: '500',
      total_sell_token_amount: '0',
      unrealized_pnl_usd: '200',
    },
    {
      address: JUP,
      total_buy_count: 1,
      total_sell_count: 1,
      average_buy_price_usd: '1',
      total_buy_token_amount: '100',
      total_sell_token_amount: '60',
      unrealized_pnl_usd: '-30',
    },
  ],
  trades: [
    { block_timestamp: ago(200), from_token_address: WSOL, to_token_address: BONK },
    { block_timestamp: ago(140), from_token_address: WSOL, to_token_address: BONK },
    { block_timestamp: ago(300), from_token_address: WSOL, to_token_address: JUP },
    { block_timestamp: ago(47), from_token_address: JUP, to_token_address: WSOL },
  ],
}

/**
 * An app whose CoinGecko answers from `wallet`, by path, and records each path. A trade window waits for `hold` when
 * the test passes one. `state.fail` gives the paths that answer 429; `endless` gives every trade page a next cursor;
 * `patch` replaces client methods. `timers` keeps each retry that the engine asks for, to run by hand. The fake clock of
 * CoinGecko runs `behind` seconds (default 30) behind the host and comes in the `Date` header, as the real one does: a
 * scan window that ends after it gets 400, as measured.
 */
async function setup(
  wallet: Wallet,
  options: { hold?: Promise<void>; fail?: RegExp; endless?: boolean; patch?: Partial<CoinGecko>; behind?: number } = {},
) {
  const paths: string[] = []
  const timers: (() => Promise<void>)[] = []
  const state: { clock: number; fail?: RegExp } = { clock: START, fail: options.fail }
  const server = () => state.clock - (options.behind ?? 30) * 1000
  async function answer(input: string | URL | Request): Promise<Response> {
    const url = new URL(String(input))
    const path = url.pathname.replace('/api/v3', '')
    paths.push(path)
    if (state.fail?.test(path)) return new Response('slow down', { status: 429 })
    if (path.endsWith('/balances')) {
      const total = wallet.balances.reduce((sum, row) => sum + Number(row.value_usd), 0)
      return Response.json({ data: { attributes: { total_value_usd: String(total), balances: wallet.balances } } })
    }
    if (path.endsWith('/pnl')) return Response.json({ data: { attributes: { token_stats: wallet.pnl } } })
    const [from, to] = [Number(url.searchParams.get('from')), Number(url.searchParams.get('to'))]
    if (to > server() / 1000) return Response.json({ status: { error_code: 400 } }, { status: 400 })
    if (path.endsWith('/trades')) {
      await options.hold
      const rows = wallet.trades.filter((row) => {
        const at = Date.parse(row.block_timestamp) / 1000
        return at >= from && at <= to
      })
      const meta = options.endless ? { next_cursor: 'more' } : {}
      return Response.json({ data: rows.map((attributes) => ({ attributes })), meta })
    }
    if (path.endsWith('/transfers')) return Response.json({ data: [], meta: {} })
    if (path === '/coins/solana/market_chart') return Response.json({ prices: SOL_CHART })
    if (path === '/coins/solana') return Response.json({ categories: SOL_COIN_CATEGORIES })
    const token = path.split('/')[5]!
    if (path.includes('/ohlcv/'))
      return CANDLES[token]
        ? Response.json({ data: { attributes: { ohlcv_list: CANDLES[token] } } })
        : Response.json({ status: { error_code: 404 } }, { status: 404 })
    return Response.json({ data: { attributes: { categories: CATEGORIES[token] ?? [] } } })
  }
  const client = createCoinGecko({
    apiKey: 'test-key',
    now: () => state.clock,
    fetch: async (input) => {
      const response = await answer(input)
      response.headers.set('date', new Date(server()).toUTCString())
      return response
    },
  })
  const coingecko = { ...client, ...options.patch }
  const later = (run: () => Promise<void>) => void timers.push(run)
  const tasks = createTasks()
  const { db, write } = testDb
  const metrics = createMetrics({ db, write, coingecko, now: () => state.clock, tasks, later })
  const deps = makeDeps({ now: () => state.clock, metrics, tasks })
  await deps.db`insert into profiles (id, address, created_at) values ('p1', ${OWNER}, 'now')`
  const token = await createSession(deps.db, 'p1', START)
  const app = createApp(deps)
  const get = async (path: string) =>
    (await app.request(path, { headers: { authorization: `Bearer ${token}` } })).json()
  const count = (pattern: RegExp) => paths.filter((path) => pattern.test(path)).length
  const post = (path: string, on = app) =>
    on.request(path, { method: 'POST', headers: { authorization: `Bearer ${token}` } })
  return { state, deps, paths, get, post, count, timers, coingecko }
}

/** Waits up to 200 ms for `done`, because a background build ends on its own. */
async function until(done: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 100 && !(await done()); i++) await Bun.sleep(2)
}

test('My card: every metric and tier from one scan; no stablecoin; a second read costs no call', async () => {
  const t = await setup(FULL)
  expect(await t.get('/me/card')).toEqual({
    holdings: [],
    narrativeDna: [],
    badges: [],
    metricsStatus: 'pending',
    quotes: [],
  })
  await t.deps.metrics.load(OWNER)
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('ready')
  expect(card.holdings).toEqual([
    {
      token: BONK,
      symbol: 'BONK',
      portfolioPct: 50,
      holdDays: 200,
      drawdown: 0.6,
      vsEntry: 1.5,
      dipBuyer: true,
      neverSold: true,
      tier: 'diamond',
    },
    {
      token: WSOL,
      symbol: 'SOL',
      portfolioPct: 30,
      holdDays: 300,
      drawdown: 0.6,
      vsEntry: null,
      dipBuyer: false,
      neverSold: false,
      tier: 'rock',
    },
    {
      token: JUP,
      symbol: 'JUP',
      portfolioPct: 10,
      holdDays: 300,
      drawdown: 0.3,
      vsEntry: 0.7,
      dipBuyer: false,
      neverSold: false,
      tier: 'paper',
    },
    {
      token: NEW,
      symbol: 'NEW',
      portfolioPct: 5,
      holdDays: null,
      drawdown: null,
      vsEntry: null,
      dipBuyer: false,
      neverSold: false,
      tier: 'rock',
    },
  ])
  expect(card.narrativeDna).toEqual([
    { category: 'Meme', pct: 56 },
    { category: 'Layer 1', pct: 33 },
    { category: 'DeFi', pct: 11 },
  ])
  expect(t.count(/\/trades$/)).toBe(12)
  expect(t.count(/\/transfers$/)).toBe(12)
  expect(t.count(new RegExp(USDC))).toBe(0)
  const calls = t.paths.length
  expect((await t.get('/me')).metricsStatus).toBe('ready')
  await t.get('/me/card')
  // a read with holdings asks for their quotes (the test server has none, so nothing is cached); the scan is not run again
  expect(t.paths.slice(calls).every((path) => /token_price|tokens\/multi/.test(path))).toBe(true)
  t.state.clock += 15 * 60_000
  expect((await t.get('/me/card')).metricsStatus).toBe('pending')
  await t.deps.metrics.load(OWNER)
  expect(t.count(/\/balances$/)).toBe(2)
})

test('SOL categories are read even when a day-old info row with none is cached', async () => {
  const t = await setup(FULL)
  await t.deps.db`insert into token_cache (key, data, expires_at)
    values (${`info:${WSOL}`}, ${{ categories: [] }}, ${new Date(START + DAY).toISOString()})`
  await t.deps.metrics.load(OWNER)
  const dna = (await t.get('/me/card')).narrativeDna as { category: string }[]
  expect(dna.map((slice) => slice.category)).toContain('Layer 1')
})

test('GET /me/holdings answers from one balances call while the trade scan still runs', async () => {
  let release = () => {}
  const t = await setup(FULL, { hold: new Promise<void>((resolve) => (release = resolve)) })
  const scan = t.deps.metrics.load(OWNER)
  while (t.count(/\/trades$/) === 0) await Bun.sleep(1)
  const before = t.count(/\/balances$/)
  const { holdings } = await t.get('/me/holdings')
  expect(t.count(/\/balances$/)).toBe(before + 1)
  expect(holdings.find((row: { token: string }) => row.token === BONK)).toEqual({
    token: BONK,
    symbol: 'BONK',
    holdDays: null,
    isStable: false,
  })
  expect((await t.get('/me')).metricsStatus).toBe('pending')
  release()
  await scan
  const after = await t.get('/me/holdings')
  expect(after.holdings.find((row: { token: string }) => row.token === BONK).holdDays).toBe(200)
  expect(t.count(/\/balances$/)).toBe(before + 1)
})

test('a 429 on the scan gives metricsStatus partial with the reduced tiers, and a retry after 1 minute', async () => {
  const t = await setup(FULL, { fail: /\/trades$/ })
  await t.deps.metrics.load(OWNER)
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('partial')
  expect(card.holdings.map((row: { holdDays: number | null; tier: string }) => [row.holdDays, row.tier])).toEqual([
    [null, 'rock'],
    [null, 'rock'],
    [null, 'paper'],
    [null, 'rock'],
  ])
  t.state.clock += 60_000
  expect((await t.get('/me')).metricsStatus).toBe('pending')
})

test('a wallet with no holdings gives an empty card with metricsStatus ready and no scan', async () => {
  const t = await setup({ balances: [], pnl: [], trades: [] })
  expect((await t.get('/me/card')).metricsStatus).toBe('pending')
  await until(async () => (await t.deps.metrics.read(OWNER)).status !== 'pending')
  expect(await t.get('/me/card')).toEqual({
    holdings: [],
    narrativeDna: [],
    badges: [],
    metricsStatus: 'ready',
    quotes: [],
  })
  expect(t.paths.toSorted()).toEqual([`/onchain/wallets/${OWNER}/balances`, `/onchain/wallets/${OWNER}/pnl`])
})

test('one build per wallet when many reads come at once', async () => {
  const t = await setup(FULL)
  await Promise.all([t.deps.metrics.load(OWNER), t.deps.metrics.load(OWNER), t.get('/me/card')])
  expect(t.count(/\/balances$/)).toBe(1)
  expect(t.count(/\/info$/)).toBe(3)
  expect(t.count(/^\/coins\/solana$/)).toBe(1)
})

test('a partial build after ready metrics keeps them, and the next build waits 1 minute', async () => {
  const t = await setup(FULL)
  await t.deps.metrics.load(OWNER)
  t.state.clock += 15 * 60_000
  t.state.fail = /\/trades$/
  const kept = await t.deps.metrics.load(OWNER)
  expect(kept.holdings[0]).toMatchObject({ token: BONK, holdDays: 200, tier: 'diamond' })
  const builds = t.count(/\/balances$/)
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('partial')
  expect(card.holdings[0].holdDays).toBe(200)
  await t.deps.metrics.load(OWNER)
  expect(t.count(/\/balances$/)).toBe(builds)
  t.state.fail = undefined
  t.state.clock += 60_000
  await t.deps.metrics.load(OWNER)
  expect((await t.get('/me')).metricsStatus).toBe('ready')
  expect(t.count(/\/balances$/)).toBe(builds + 1)
})

test('an error that is not from CoinGecko stores an empty partial build, logs no address, and waits 1 minute', async () => {
  const t = await setup(FULL, {
    patch: {
      walletPnl: async () => {
        throw new TypeError(`no PnL\nfor ${OWNER}`)
      },
    },
  })
  const errors = spyOn(console, 'error').mockImplementation(() => {})
  expect(await t.deps.metrics.load(OWNER)).toEqual({ holdings: [], dna: [], valueUsd: 0, unrealizedPnlUsd: 0 })
  expect((await t.get('/me')).metricsStatus).toBe('partial')
  expect(errors).toHaveBeenCalledTimes(1)
  expect(String(errors.mock.calls[0])).toContain('TypeError')
  expect(String(errors.mock.calls[0])).not.toContain(OWNER)
  errors.mockRestore()
  const calls = t.paths.length
  await t.get('/me/card')
  await t.deps.metrics.load(OWNER)
  expect(t.paths).toHaveLength(calls)
})

test('start tries a partial build once more after 1 minute, once per wallet however often it starts', async () => {
  const t = await setup(FULL, { fail: /\/trades$/ })
  const seen: (number | null)[] = []
  const onMetrics = (metrics: WalletMetrics) => void seen.push(metrics.holdings[0]?.holdDays ?? null)
  t.deps.metrics.start(OWNER, onMetrics)
  await until(() => t.timers.length > 0)
  t.deps.metrics.start(OWNER, onMetrics)
  await until(() => seen.length > 1)
  expect(seen).toEqual([null, null])
  expect(t.timers).toHaveLength(1)
  t.state.clock += 60_000
  await t.timers[0]!()
  await until(() => seen.length > 2)
  expect(seen).toEqual([null, null, null])
  expect(t.timers).toHaveLength(1)
  expect(t.count(/\/balances$/)).toBe(2)
  t.state.clock += 60_000
  t.deps.metrics.start(OWNER, onMetrics)
  await until(() => t.timers.length > 1)
  expect(t.timers).toHaveLength(2)
  expect(t.count(/\/balances$/)).toBe(3)
})

test('the retry after a partial build calls nothing when no profile has the wallet any more', async () => {
  const t = await setup(FULL, { fail: /\/trades$/ })
  t.deps.metrics.start(OWNER)
  await until(() => t.timers.length > 0)
  const calls = t.paths.length
  await t.deps.write((tx) => tx`delete from profiles`)
  t.state.clock += 60_000
  await t.timers[0]!()
  await Bun.sleep(20)
  expect(t.paths).toHaveLength(calls)
})

test('the scan ends by the CoinGecko clock: a host 90 seconds ahead gets every window and a buy of 10 seconds ago', async () => {
  const bought = new Date(START - 100_000).toISOString()
  const t = await setup(
    {
      balances: [{ address: BONK, symbol: 'BONK', value_usd: '100', price_usd: '1.5' }],
      pnl: [{ address: BONK, total_buy_count: 1, total_sell_count: 0, average_buy_price_usd: '1' }],
      trades: [{ block_timestamp: bought, from_token_address: WSOL, to_token_address: BONK }],
    },
    { behind: 90 },
  )
  await t.deps.metrics.load(OWNER)
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('ready')
  expect(card.holdings[0]).toMatchObject({ token: BONK, holdDays: 0 })
})

test('a BONK buy valued 10x through a thin SAROS pool shows about 0%, not -90%, and no airdrop before PnL', async () => {
  const buy = {
    block_timestamp: new Date(START - 40 * 60_000).toISOString(),
    from_token_address: 'SarosY6Vscao718M4A778z4CGtvcwcGef5M9MEH1LGL',
    to_token_address: BONK,
    to_token_amount: '427238.07141',
    price_to_in_usd: '0.0000189247',
  }
  const wallet: Wallet = {
    balances: [{ address: BONK, symbol: 'BONK', value_usd: '1.20', price_usd: '0.00000187' }],
    pnl: [
      {
        address: BONK,
        total_buy_count: 1,
        total_sell_count: 0,
        average_buy_price_usd: '0.0000189247',
        unrealized_pnl_usd: '-10.944',
      },
    ],
    trades: [buy],
  }
  const closes = [Date.UTC(2026, 11, 7), Date.UTC(2026, 11, 8)].map((at) => ({ at, close: 0.00000187 }))
  const t = await setup(wallet, { patch: { tokenOhlcvDay: async () => closes } })
  const built = await t.deps.metrics.load(OWNER)
  expect(built.valueUsd).toBe(1.2)
  expect(built.unrealizedPnlUsd).toBeCloseTo(0, 12)
  expect((await t.get('/me/card')).holdings[0]).toMatchObject({ token: BONK, holdDays: 0, vsEntry: 1 })
  wallet.pnl = []
  await t.deps.metrics.load(OWNER, true)
  expect((await t.get('/me/card')).holdings[0]).toMatchObject({ token: BONK, vsEntry: 1 })
})

test('start gives old metrics first, then the new build, and asks no retry after a ready build', async () => {
  const t = await setup(FULL)
  const seen: (number | null)[] = []
  const onMetrics = (metrics: WalletMetrics) => void seen.push(metrics.holdings[0]?.holdDays ?? null)
  t.state.fail = /\/trades$/
  await t.deps.metrics.load(OWNER)
  t.state.fail = undefined
  t.state.clock += 60_000
  t.deps.metrics.start(OWNER, onMetrics)
  await until(() => seen.length > 1)
  expect(seen).toEqual([null, 200])
  t.state.clock += 15 * 60_000
  t.deps.metrics.start(OWNER, onMetrics)
  await until(() => seen.length > 3)
  expect(seen).toEqual([null, 200, 200, 200])
  expect(t.timers).toHaveLength(0)
})

test('a scan window of more than 10 pages leaves hold days unknown, with the reduced tiers', async () => {
  const t = await setup(FULL, { endless: true })
  await t.deps.metrics.load(OWNER)
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('ready')
  expect(
    card.holdings.map((row: { symbol: string; holdDays: number | null; tier: string }) => [
      row.symbol,
      row.holdDays,
      row.tier,
    ]),
  ).toEqual([
    ['BONK', null, 'rock'],
    ['SOL', null, 'rock'],
    ['JUP', null, 'paper'],
    ['NEW', null, 'rock'],
  ])
})

const TRUMP = '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN'
const tokens = (card: { holdings: { token: string }[] }) => card.holdings.map((holding) => holding.token)

test('a token bought shows on My card within 2 minutes; an unchanged list costs one list read and no scan', async () => {
  const wallet = structuredClone(FULL)
  const t = await setup(wallet)
  await t.deps.metrics.load(OWNER)
  const scans = t.count(/\/trades$/)
  t.state.clock += 2 * 60_000
  expect((await t.get('/me/card')).metricsStatus).toBe('ready')
  expect(t.count(/\/balances$/)).toBe(2)
  expect(t.count(/\/trades$/)).toBe(scans)
  wallet.balances.push({ address: TRUMP, symbol: 'TRUMP', value_usd: '80', price_usd: '10' })
  t.state.clock += 60_000
  expect(tokens(await t.get('/me/card'))).not.toContain(TRUMP)
  expect(t.count(/\/balances$/)).toBe(2)
  t.state.clock += 60_000
  const stale = await t.get('/me/card')
  expect(stale.metricsStatus).toBe('pending')
  expect(tokens(stale)).toEqual([BONK, WSOL, JUP, NEW])
  await until(async () => (await t.deps.metrics.read(OWNER)).status === 'ready')
  expect(tokens(await t.get('/me/card'))).toEqual([BONK, WSOL, JUP, TRUMP, NEW])
  expect(t.count(/\/trades$/)).toBe(scans * 2)
})

test('a token that leaves the list rebuilds nothing; a new one rebuilds at most once per 10 minutes, also after a restart', async () => {
  const wallet = structuredClone(FULL)
  const t = await setup(wallet)
  await t.deps.metrics.load(OWNER)
  const scans = t.count(/\/trades$/)
  wallet.balances = wallet.balances.filter((row) => row.address !== JUP)
  t.state.clock += 2 * 60_000
  expect((await t.get('/me/card')).metricsStatus).toBe('ready')
  expect(t.count(/\/trades$/)).toBe(scans)
  wallet.balances.push({ address: TRUMP, symbol: 'TRUMP', value_usd: '80', price_usd: '10' })
  t.state.clock += 2 * 60_000
  expect((await t.get('/me/card')).metricsStatus).toBe('pending')
  await until(async () => (await t.deps.metrics.read(OWNER)).status === 'ready')
  expect(t.count(/\/trades$/)).toBe(scans * 2)
  wallet.balances.push({
    address: 'WifMint111111111111111111111111111111111111',
    symbol: 'WIF',
    value_usd: '70',
    price_usd: '2',
  })
  const restarted = createMetrics({
    db: t.deps.db,
    write: t.deps.write,
    coingecko: t.coingecko,
    now: () => t.state.clock,
    tasks: createTasks(),
  })
  t.state.clock += 2 * 60_000
  await restarted.recheck(OWNER)
  expect((await restarted.read(OWNER)).status).toBe('ready')
  t.state.clock += 8 * 60_000
  await restarted.recheck(OWNER)
  expect((await restarted.read(OWNER)).status).toBe('pending')
})

/** A setup whose trade windows wait between `close()` and `open()`. */
async function gated(wallet: Wallet) {
  const options: { hold?: Promise<void> } = {}
  let release = () => {}
  const close = () => void (options.hold = new Promise<void>((resolve) => (release = resolve)))
  return { t: await setup(wallet, options), close, open: () => release() }
}

test('POST /me/holdings/refresh answers 202 at once, keeps the card shown, and does not join a running build', async () => {
  const wallet = structuredClone(FULL)
  const { t, close, open } = await gated(wallet)
  await t.deps.metrics.load(OWNER)
  close()
  t.state.clock += 15 * 60_000
  t.deps.metrics.start(OWNER)
  const scans = t.count(/\/trades$/)
  while (t.count(/\/trades$/) === scans) await Bun.sleep(1)
  wallet.balances.push({ address: TRUMP, symbol: 'TRUMP', value_usd: '80', price_usd: '10' })
  expect((await t.post('/me/holdings/refresh')).status).toBe(202)
  const waiting = await t.get('/me/card')
  expect(waiting.metricsStatus).toBe('pending')
  expect(tokens(waiting)).toEqual([BONK, WSOL, JUP, NEW])
  open()
  await until(async () => (await t.deps.metrics.read(OWNER)).status === 'ready')
  expect(tokens(await t.get('/me/card'))).toEqual([BONK, WSOL, JUP, TRUMP, NEW])
})

test('a refresh that fails at CoinGecko keeps the ready card', async () => {
  const t = await setup(FULL)
  await t.deps.metrics.load(OWNER)
  t.state.fail = /balances|pnl|trades/
  expect((await t.post('/me/holdings/refresh')).status).toBe(202)
  await until(async () => (await t.deps.metrics.read(OWNER)).status !== 'pending')
  const card = await t.get('/me/card')
  expect(card.metricsStatus).toBe('partial')
  expect(tokens(card)).toEqual([BONK, WSOL, JUP, NEW])
})

test("POST /me/holdings/refresh rebuilds the caller's card and touches only the caller's rows", async () => {
  const t = await setup(FULL)
  const other = 'Stake11111111111111111111111111111111111111'
  await t.deps.db`insert into profiles (id, address, created_at) values ('p2', ${other}, 'now')`
  await t.deps.db`insert into wallet_metrics_cache (address, status, data, fetched_at)
    values (${other}, 'ready', '{}', ${new Date(START).toISOString()})`
  await t.deps.db`insert into token_cache (key, data, expires_at)
    values (${`holdings:${other}`}, '[]', '2999-01-01T00:00:00.000Z')`
  await t.deps.metrics.load(OWNER)
  await t.get('/me/holdings')
  const keys = async () =>
    (await t.deps.db<{ key: string }[]>`select key from token_cache order by key`).map((row) => row.key)
  const before = await keys()
  expect(before).toContain(`holdings:${OWNER}`)
  const scans = t.count(/\/trades$/)
  t.state.clock += 1000
  expect((await t.post('/me/holdings/refresh')).status).toBe(202)
  expect(await keys()).toEqual(before.filter((key) => key !== `holdings:${OWNER}`))
  await until(async () => (await t.deps.metrics.read(OWNER)).status === 'ready')
  expect(t.count(/\/trades$/)).toBe(scans * 2)
  const rows = await t.deps.db`select address, data, fetched_at from wallet_metrics_cache order by address`
  expect([...rows]).toEqual([
    { address: OWNER, data: expect.any(Object), fetched_at: new Date(START + 1000) },
    { address: other, data: {}, fetched_at: new Date(START) },
  ])
})

test('POST /me/holdings/refresh: once per minute per profile, still after a restart, with the seconds left', async () => {
  const t = await setup(FULL)
  expect((await t.post('/me/holdings/refresh')).status).toBe(202)
  t.state.clock += 18_000
  const limited = await t.post('/me/holdings/refresh')
  expect(limited.status).toBe(429)
  expect(limited.headers.get('retry-after')).toBe('42')
  expect(await limited.json()).toEqual({ error: 'rate_limited', message: 'Try again in 42 s.', retryAfter: 42 })
  const restarted = createApp(makeDeps({ db: t.deps.db, now: () => t.state.clock }))
  expect((await t.post('/me/holdings/refresh', restarted)).status).toBe(429)
  t.state.clock += 42_000
  expect((await t.post('/me/holdings/refresh')).status).toBe(202)
  expect((await t.post('/me/holdings/refresh')).status).toBe(429)
})
