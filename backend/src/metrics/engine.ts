import type { Database } from 'bun:sqlite'
import type { MetricsStatus, PickerHolding, TokenMetrics } from '@tailseek/sdk'

import { iso } from '../http'
import { createCache } from './cache'
import { UpstreamError, WSOL, type Balance, type Candle, type CoinGecko, type Trade, type Transfer } from './coingecko'
import { createHoldingsReader, STABLE_MINTS, topBalances } from './holdings'
import {
  dipBuyer,
  drawdownSurvived,
  heldDays,
  neverSold,
  panicSold,
  portfolioPct,
  tier,
  vsEntry,
  type DnaInput,
} from './metrics'

const DAY_MS = 86_400_000
const WINDOW_S = 30 * 86_400
const WINDOWS = 12
const READY_TTL_MS = 15 * 60_000
const PARTIAL_TTL_MS = 60_000
const KEEP_MS = 24 * 3_600_000
const OHLCV_TTL_MS = 3_600_000
const INFO_TTL_MS = 24 * 3_600_000
const GLOBAL_TTL_MS = 10 * 60_000
const SOLD_HALF = 0.5

/**
 * The metrics of one wallet: its top 10 tokens without stablecoins, the inputs of Narrative DNA, and the USD value
 * and unrealized PnL of the tokens that have a PnL row. Only room aggregates read the two sums.
 */
export type WalletMetrics = { holdings: TokenMetrics[]; dna: DnaInput[]; valueUsd: number; unrealizedPnlUsd: number }
export type Metrics = ReturnType<typeof createMetrics>
type Scan = { trades: Trade[]; transfers: Transfer[]; truncated: boolean }
type Built = { status: 'ready' | 'partial'; metrics: WalletMetrics }
type Row = { status: 'ready' | 'partial'; data: string; fetched_at: string }

/**
 * The metrics engine (spec section 5.4). A wallet is read once per 15 minutes, with one build in flight per wallet. A
 * Coingecko failure does not stop a build: the build keeps what it has and stores `partial` for 1 minute, so the next
 * read tries again. Without the scan, `holdDays` is null and the tiers use the reduced set. Rows older than a day
 * are deleted.
 */
export function createMetrics({ db, coingecko, now }: { db: Database; coingecko: CoinGecko; now: () => number }) {
  const cache = createCache(db, now)
  const picker = createHoldingsReader({ cache, coingecko })
  const inflight = new Map<string, Promise<WalletMetrics>>()

  function stored(address: string) {
    const row = db
      .query('select status, data, fetched_at from wallet_metrics_cache where address = ?')
      .get(address) as Row | null
    if (!row) return null
    const ttl = row.status === 'ready' ? READY_TTL_MS : PARTIAL_TTL_MS
    return {
      status: row.status,
      metrics: JSON.parse(row.data) as WalletMetrics,
      fresh: Date.parse(row.fetched_at) + ttl > now(),
    }
  }

  /** Daily closes: the coin chart for a listed coin (all markets), else the most liquid pool. Cached 1 hour. */
  const dailyCloses = ({ address, coinId }: Balance) =>
    coinId
      ? cache(`chart:${coinId}`, OHLCV_TTL_MS, () => coingecko.coinDailyCloses(coinId))
      : cache(`ohlcv:${address}`, OHLCV_TTL_MS, () => coingecko.tokenOhlcvDay(address))

  async function scan(address: string): Promise<Scan> {
    const end = Math.floor(now() / 1000)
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
        const info = cache(`info:${balance.address}`, INFO_TTL_MS, () => coingecko.tokenInfo(balance.address))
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
      const buys = found?.trades.filter((trade) => trade.to === token).map((trade) => trade.at) ?? []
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
      if (row?.unrealizedPnlUsd != null) {
        valueUsd += balance.valueUsd
        unrealizedPnlUsd += row.unrealizedPnlUsd
      }
      return {
        token,
        symbol: balance.symbol,
        portfolioPct: portfolioPct(balance.valueUsd, totalValueUsd),
        holdDays: days,
        drawdown,
        vsEntry: vsEntry(balance.priceUsd, row && row.buyCount > 0 ? row.avgBuyUsd : null),
        dipBuyer: dipBuyer(buys, candles),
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

  function store(address: string, { status, metrics }: Built) {
    db.run('delete from wallet_metrics_cache where fetched_at <= ?', [iso(now() - KEEP_MS)])
    db.run(
      'insert into wallet_metrics_cache (address, status, data, fetched_at) values (?, ?, ?, ?) on conflict (address) do update set status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at',
      [address, status, JSON.stringify(metrics), iso(now())],
    )
    return metrics
  }

  /** The stored metrics, or a new build when they are older than their time to live. */
  function load(address: string): Promise<WalletMetrics> {
    const row = stored(address)
    if (row?.fresh) return Promise.resolve(row.metrics)
    const running =
      inflight.get(address) ??
      build(address)
        .then((built) => store(address, built))
        .finally(() => inflight.delete(address))
    inflight.set(address, running)
    return running
  }

  /** The last stored metrics. The status is `pending` when there are none, or when they are too old. */
  function read(address: string): { status: MetricsStatus; metrics: WalletMetrics | null } {
    const row = stored(address)
    return { status: row?.fresh ? row.status : 'pending', metrics: row?.metrics ?? null }
  }

  return {
    load,
    read,
    /** Starts a build in the background, then calls `onReady`. A failure is logged without the wallet address. */
    start(address: string, onReady: (metrics: WalletMetrics) => void = () => {}) {
      load(address)
        .then(onReady)
        .catch((error: unknown) => console.error(`metrics: ${error instanceof Error ? error.message : 'failed'}`))
    },
    /** The picker list, with `holdDays` from the last stored scan. */
    holdings(address: string): Promise<PickerHolding[]> {
      const days = new Map(read(address).metrics?.holdings.map((holding) => [holding.token, holding.holdDays]))
      return picker(address, days)
    },
    fearGreed: () => cache('global', GLOBAL_TTL_MS, () => coingecko.global()).then((global) => global.fearGreed),
  }
}
