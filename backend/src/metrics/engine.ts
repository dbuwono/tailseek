import type { ChartRange, MetricsStatus, PickerHolding, TokenMetrics, TokenQuote } from '@tailseek/sdk'

import type { Sql, Tx, Write } from '../db'
import { iso } from '../http'
import type { Tasks } from '../tasks'
import { createCache } from './cache'
import { demoMetrics } from './demo'
import {
  UpstreamError,
  WSOL,
  type Balance,
  type Candle,
  type CoinGecko,
  type Quote,
  type Trade,
  type Transfer,
} from './coingecko'
import { createHoldingsReader, holdingsKey, LIST_TTL_MS, STABLE_MINTS, topBalances } from './holdings'
import {
  dipBuyer,
  drawdownSurvived,
  entryUsd,
  heldDays,
  neverSold,
  panicSold,
  portfolioPct,
  tier,
  unrealizedUsd,
  vsEntry,
  type DnaInput,
} from './metrics'

const DAY_MS = 86_400_000
const WINDOW_S = 30 * 86_400
const WINDOWS = 12
const READY_TTL_MS = 15 * 60_000
const PARTIAL_TTL_MS = 60_000
const LIST_REBUILD_MS = 10 * 60_000
const KEEP_MS = 24 * 3_600_000
const OHLCV_TTL_MS = 3_600_000
const INFO_TTL_MS = 24 * 3_600_000
const GLOBAL_TTL_MS = 10 * 60_000
const QUOTE_TTL_MS = 5 * 60_000
const SERIES_TTL_MS: Record<ChartRange, number> = {
  '24h': 5 * 60_000,
  '7d': 15 * 60_000,
  '30d': 3_600_000,
  '1y': 3_600_000,
}
const SOLD_HALF = 0.5

export type WalletMetrics = { holdings: TokenMetrics[]; dna: DnaInput[]; valueUsd: number; unrealizedPnlUsd: number }
export type Metrics = ReturnType<typeof createMetrics>
type Scan = { trades: Trade[]; transfers: Transfer[]; truncated: boolean }
type Built = { status: 'ready' | 'partial'; metrics: WalletMetrics }
type Row = { status: 'ready' | 'partial'; data: WalletMetrics; fetched_at: Date }

const EMPTY: WalletMetrics = { holdings: [], dna: [], valueUsd: 0, unrealizedPnlUsd: 0 }

/** Log only the error type and first frame because upstream messages can contain wallet addresses. */
function logFailure(error: unknown) {
  const frame = error instanceof Error ? error.stack?.split('\n').find((line) => /^\s+at /.test(line)) : undefined
  console.error(`metrics failed: ${error instanceof Error ? error.name : 'unknown'}${frame ? ` ${frame.trim()}` : ''}`)
}

/** Keep recent complete metrics through a failed rebuild so an outage cannot downgrade the user's card. */
export function createMetrics({
  db,
  write,
  coingecko,
  now,
  tasks,
  later = (run, ms) => tasks.later('metrics retry', ms, run),
}: {
  db: Sql
  write: Write
  coingecko: CoinGecko
  now: () => number
  tasks: Tasks
  later?: (run: () => Promise<void>, ms: number) => void
}) {
  const cache = createCache(db, now)
  const picker = createHoldingsReader({ cache, coingecko })
  const inflight = new Map<string, Promise<WalletMetrics>>()
  const retryAt = new Map<string, number>()
  const retrying = new Set<string>()
  const checkedAt = new Map<string, number>()
  /** The number of the newest build per wallet while one runs: an older build that ends later stores nothing. */
  const latest = new Map<string, number>()
  let builds = 0
  const waiting = (address: string) => (retryAt.get(address) ?? 0) > now()

  async function stored(q: Sql, address: string) {
    const [row] = await q<Row[]>`
      select status, data, fetched_at from wallet_metrics_cache where address = ${address}`
    if (!row) return null
    const ttl = row.status === 'ready' ? READY_TTL_MS : PARTIAL_TTL_MS
    const fetched = row.fetched_at.getTime()
    return {
      status: row.status,
      metrics: row.data,
      fresh: fetched + ttl > now(),
      listChecked: Math.max(fetched, checkedAt.get(address) ?? 0),
    }
  }

  const market = (token: string) => cache(`market:${token}`, QUOTE_TTL_MS, () => coingecko.tokenMarket(token))

  const dailyCloses = ({ address, coinId }: Balance) =>
    coinId
      ? cache(`chart:${coinId}`, OHLCV_TTL_MS, () => coingecko.coinDailyCloses(coinId))
      : cache(`ohlcv:${address}`, OHLCV_TTL_MS, () => coingecko.tokenOhlcvDay(address))

  /** End scan windows before CoinGecko's clock because its API rejects future bounds. */
  async function scan(address: string): Promise<Scan> {
    const end = Math.floor(coingecko.serverNow() / 1000) - 1
    const windows = Array.from({ length: WINDOWS }, (_, i) => end - i * WINDOW_S)
    const [trades, transfers] = await Promise.all([
      Promise.all(windows.map((to) => coingecko.walletTrades(address, to - WINDOW_S + 1, to))),
      Promise.all(windows.map((to) => coingecko.walletTransfers(address, to - WINDOW_S + 1, to))),
    ])
    return {
      trades: trades.flatMap((window) => window.rows),
      transfers: transfers.flatMap((window) => window.rows),
      truncated: [...trades, ...transfers].some((window) => window.truncated),
    }
  }

  async function build(address: string): Promise<Built> {
    let partial = false
    const soft = <T>(promise: Promise<T>, fallback: T): Promise<T> =>
      promise.catch((error: unknown) => {
        if (!(error instanceof UpstreamError)) throw error
        console.warn(`metrics partial: ${error.message}`)
        partial = true
        return fallback
      })
    const [{ totalValueUsd, balances }, pnl] = await Promise.all([
      soft(coingecko.walletBalances(address), { totalValueUsd: 0, balances: [] }),
      soft(coingecko.walletPnl(address), []),
    ])
    const held = topBalances(balances).filter((balance) => !STABLE_MINTS.has(balance.address))
    const found = held.length > 0 ? await soft(scan(address), null) : null
    const tokens = await Promise.all(
      held.map(async (balance) => {
        const key = balance.address === WSOL ? `info:coin:${WSOL}` : `info:${balance.address}`
        const info = cache(key, INFO_TTL_MS, () => coingecko.tokenInfo(balance.address))
        const [{ categories }, candles] = await Promise.all([
          soft(info, { categories: [] as string[] }),
          found ? soft(dailyCloses(balance), [] as Candle[]) : [],
        ])
        return { categories, candles }
      }),
    )
    const pnlByToken = new Map(pnl.map((row) => [row.address, row]))
    const at = now()
    let valueUsd = 0
    let unrealizedPnlUsd = 0
    const holdings = held.map((balance, i): TokenMetrics => {
      const token = balance.address
      const row = pnlByToken.get(token)
      const { candles } = tokens[i]!
      const bought = found?.trades.filter((trade) => trade.to === token) ?? []
      const buys = bought.map((trade) => trade.at)
      const sells = found?.trades.filter((trade) => trade.from === token).map((trade) => trade.at) ?? []
      const moves = found?.transfers.filter((move) => move.token === token) ?? []
      const inflows = [...buys, ...moves.filter((move) => move.inbound).map((move) => move.at)]
      const outflows = [...sells, ...moves.filter((move) => !move.inbound).map((move) => move.at)]
      const evidence = {
        inflows,
        outflows,
        pnlBuys: row?.buyCount ?? 0,
        scanBuys: buys.length,
        native: token === WSOL,
        truncated: found?.truncated ?? false,
      }
      const days = found ? heldDays(evidence, at) : null
      const drawdown = days === null ? null : drawdownSurvived(candles, at - days * DAY_MS)
      const kept = neverSold(row)
      const soldHalf = !!row && row.boughtAmount > 0 && row.soldAmount / row.boughtAmount >= SOLD_HALF
      const paper = soldHalf && (!found || panicSold(sells, candles))
      const entry = entryUsd({ buys: bought, pnl: row, complete: !!found && !found.truncated, candles, inflows })
      const unrealized = unrealizedUsd(balance.valueUsd, balance.priceUsd, entry)
      if (unrealized !== null) {
        valueUsd += balance.valueUsd
        unrealizedPnlUsd += unrealized
      }
      return {
        token,
        symbol: balance.symbol,
        portfolioPct: portfolioPct(balance.valueUsd, totalValueUsd),
        holdDays: days,
        drawdown,
        vsEntry: vsEntry(balance.priceUsd, entry),
        dipBuyer: dipBuyer(buys, candles, at),
        neverSold: kept,
        tier: tier({ holdDays: days, drawdown, neverSold: kept, paper, buyCount: row?.buyCount ?? 0 }),
      }
    })
    const dna = holdings.map(({ token, portfolioPct }, i) => ({
      token,
      categories: tokens[i]!.categories,
      weight: portfolioPct,
    }))
    return { status: partial ? 'partial' : 'ready', metrics: { holdings, dna, valueUsd, unrealizedPnlUsd } }
  }

  /** Share the account-deletion lock so an in-flight build cannot recreate erased wallet data. */
  async function store(address: string, { status, metrics }: Built): Promise<WalletMetrics> {
    if (status === 'ready') retryAt.delete(address)
    else retryAt.set(address, now() + PARTIAL_TTL_MS)
    return write(async (tx) => {
      await tx`delete from wallet_metrics_cache where fetched_at <= ${iso(now() - KEEP_MS)}`
      const previous = await stored(tx, address)
      if (status === 'partial' && previous?.status === 'ready') return previous.metrics
      await tx`
        insert into wallet_metrics_cache (address, status, data, fetched_at)
        select ${address}::text, ${status}::text, ${metrics}::json, ${iso(now())}::timestamptz
        where exists (select 1 from profiles where address = ${address})
        on conflict (address) do update
          set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`
      return metrics
    })
  }

  /** Supersede an older build so its stale result cannot overwrite a manual refresh. */
  function load(address: string, restart = false): Promise<WalletMetrics> {
    const joined = restart ? undefined : inflight.get(address)
    if (joined) return joined
    const number = ++builds
    latest.set(address, number)
    const running: Promise<WalletMetrics> = (async () => {
      const demo = await demoMetrics(db, address)
      if (demo) return demo
      if (!restart) {
        const row = await stored(db, address)
        if (row?.fresh) return row.metrics
        if (row && waiting(address)) return row.metrics
      }
      const built = await build(address).catch((error: unknown): Built => {
        logFailure(error)
        return { status: 'partial', metrics: EMPTY }
      })
      if (latest.get(address) === number) return store(address, built)
      return inflight.get(address) ?? (await stored(db, address))?.metrics ?? built.metrics
    })().finally(() => {
      if (inflight.get(address) === running) inflight.delete(address)
      if (latest.get(address) === number) latest.delete(address)
    })
    inflight.set(address, running)
    return running
  }

  /** Keep the current card visible while rebuilding so a transient failure cannot erase it. */
  async function markStale(tx: Tx, address: string) {
    await tx`
      update wallet_metrics_cache set fetched_at = least(fetched_at, ${iso(now() - READY_TTL_MS)}::timestamptz)
      where address = ${address}`
  }

  /** Mark retry waits as partial so card polls do not restart work before the backoff expires. */
  async function read(address: string): Promise<{ status: MetricsStatus; metrics: WalletMetrics | null }> {
    const demo = await demoMetrics(db, address)
    if (demo) return { status: 'ready', metrics: demo }
    const row = await stored(db, address)
    const status = row?.fresh ? row.status : row && waiting(address) ? 'partial' : 'pending'
    return { status, metrics: row?.metrics ?? null }
  }

  /** Rescan newly held tokens only so churn at the edge of the picker does not exhaust upstream credits. */
  async function recheck(address: string) {
    const row = await stored(db, address)
    if (!row?.fresh || row.status !== 'ready' || row.listChecked + LIST_TTL_MS > now() || inflight.has(address)) return
    checkedAt.set(address, now())
    const list = await picker(address).catch(() => null)
    const held = new Set(row.metrics.holdings.map((holding) => holding.token))
    if (!list?.some((item) => !item.isStable && !held.has(item.token))) return
    const at = now()
    await write(async (tx) => {
      const allowed = await tx`
        update profiles set list_rebuilt_at = ${iso(at)}::timestamptz
        where address = ${address}
          and (list_rebuilt_at is null or list_rebuilt_at <= ${iso(at - LIST_REBUILD_MS)}::timestamptz)
        returning id`
      if (allowed.length > 0) await markStale(tx, address)
    })
  }

  return {
    load,
    read,
    recheck,
    /** Clear only wallet-specific data so a wallet refresh does not evict shared token charts and quotes. */
    async expire(address: string) {
      await write(async (tx) => {
        await markStale(tx, address)
        await tx`delete from token_cache where key = ${holdingsKey(address)}`
      })
      retryAt.delete(address)
    },
    /** Start a manual rebuild immediately so a following read joins the same work. */
    start(address: string, onMetrics: (metrics: WalletMetrics) => void = () => {}, restart = false) {
      const run = async (retry: boolean, loading = load(address)) => {
        const result = await loading
        onMetrics(result)
        if (!retry || !retryAt.has(address) || retrying.has(address)) return
        retrying.add(address)
        later(async () => {
          retrying.delete(address)
          const found = await db`select 1 from profiles where address = ${address}`
          if (found.length > 0) await run(false).catch(logFailure)
        }, PARTIAL_TTL_MS)
      }
      const restarted = restart ? load(address, true) : undefined
      restarted?.catch(() => {})
      tasks.run('metrics', async () => {
        const { status, metrics } = await read(address)
        if (metrics && status === 'pending') onMetrics(metrics)
        await run(true, restarted ?? load(address)).catch(logFailure)
      })
    },
    async holdings(address: string): Promise<PickerHolding[]> {
      const days = new Map((await read(address)).metrics?.holdings.map((holding) => [holding.token, holding.holdDays]))
      return picker(address, days)
    },
    /** Leave failed quotes uncached so a short outage cannot hide prices for a full cache window. */
    async quotes(tokens: { token: string; symbol: string }[]): Promise<TokenQuote[]> {
      const rows = [...new Map(tokens.map((row) => [row.token, row])).values()]
      const results = await cache.many<TokenQuote>(
        rows.map(({ token }) => `quote:${token}`),
        QUOTE_TTL_MS,
        async (keys) => {
          const asked = keys.map((key) => key.slice('quote:'.length))
          const found = await coingecko.quotes(asked)
          return new Map(asked.map((token) => [`quote:${token}`, { token, ...found.get(token)! }]))
        },
      )
      const rejected = results.find((result) => result.status === 'rejected')
      if (rejected) logFailure(rejected.reason)
      return rows.map(({ token, symbol }, i): TokenQuote => {
        const result = results[i]!
        if (result.status === 'rejected') return { token, symbol, imageUrl: null, priceUsd: null, change24hPct: null }
        const { token: _, symbol: named, ...rest } = result.value
        return { token, symbol: named || symbol, ...rest }
      })
    },
    market,
    series: (token: string, range: ChartRange) =>
      cache(`series:${token}:${range}`, SERIES_TTL_MS[range], async () =>
        coingecko.priceSeries(token, (await market(token)).coinId, range),
      ),
    trendingTokens: () => coingecko.trendingPools(),
    fearGreed: () => cache('global', GLOBAL_TTL_MS, () => coingecko.global()).then((global) => global.fearGreed),
  }
}
