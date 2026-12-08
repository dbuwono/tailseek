import type { NarrativeSlice, Tier } from '@tailseek/sdk'

import type { Candle } from './coingecko'

const DAY_MS = 86_400_000
const LOOKBACK_DAYS = 30
const DIP_DROP = 0.3
const PANIC_DROP = 0.2
const PANIC_DAYS = 7
const DNA_SIZE = 3
const COVERAGE_SLACK_DAYS = 2

/** The cap of `hold_days`: the trade scan reads 12 months, so an older buy shows as "365+". */
export const MAX_HOLD_DAYS = 365

export type DnaInput = { token: string; categories: string[]; valueUsd: number }
export type TierInput = {
  holdDays: number | null
  drawdown: number | null
  neverSold: boolean
  paper: boolean
  buyCount: number
}

const dayOf = (at: number) => Math.floor(at / DAY_MS)
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

/** Whole days since the earliest acquisition, capped at 365, or null without one. */
export function holdDays(acquiredAt: number[], now: number): number | null {
  if (acquiredAt.length === 0) return null
  return Math.min(MAX_HOLD_DAYS, Math.floor((now - Math.min(...acquiredAt)) / DAY_MS))
}

/**
 * Days held, from the 12-month scan. Evidence of a buy before the scan gives "365+": PnL counts more buys than the
 * scan has, or the token left the wallet before it first came in. With no evidence at all the value is unknown (null):
 * the endpoints do not list native SOL transfers, and some very active wallets show no trades.
 */
export function heldDays(
  {
    inflows,
    outflows,
    pnlBuys,
    scanBuys,
  }: {
    inflows: number[]
    outflows: number[]
    pnlBuys: number
    scanBuys: number
  },
  now: number,
): number | null {
  const firstIn = inflows.length ? Math.min(...inflows) : Infinity
  const firstOut = outflows.length ? Math.min(...outflows) : Infinity
  if (pnlBuys > scanBuys || firstOut < firstIn) return MAX_HOLD_DAYS
  return holdDays(inflows, now)
}

/**
 * The largest peak-to-trough drop of the daily close from the day of `since` to now, as a fraction. Null when the
 * candles start more than 2 days after `since`: a short history would show a drop smaller than the real one.
 */
export function drawdownSurvived(candles: Candle[], since: number): number | null {
  const closes = candles.filter((candle) => dayOf(candle.at) >= dayOf(since) && candle.close > 0)
  if (closes.length === 0 || dayOf(closes[0]!.at) > dayOf(since) + COVERAGE_SLACK_DAYS) return null
  let peak = 0
  let worst = 0
  for (const { close } of closes) {
    peak = Math.max(peak, close)
    worst = Math.max(worst, (peak - close) / peak)
  }
  return round(worst, 3)
}

export const portfolioPct = (valueUsd: number, totalValueUsd: number) =>
  totalValueUsd > 0 ? round((valueUsd / totalValueUsd) * 100, 1) : 0

/** Current price over the average buy price. Null without buys, which the app shows as "free (airdrop)". */
export const vsEntry = (priceUsd: number, avgBuyUsd: number | null) =>
  avgBuyUsd !== null && avgBuyUsd > 0 ? round(priceUsd / avgBuyUsd, 3) : null

export const neverSold = (pnl: { buyCount: number; sellCount: number } | undefined) =>
  !!pnl && pnl.sellCount === 0 && pnl.buyCount >= 1

/** The days whose close is at least `drop` under the highest close of the 30 days before. */
function dropDays(candles: Candle[], drop: number): number[] {
  const days: number[] = []
  candles.forEach((candle, i) => {
    const day = dayOf(candle.at)
    const prior = candles.slice(0, i).filter((before) => day - dayOf(before.at) <= LOOKBACK_DAYS)
    const high = Math.max(0, ...prior.map((before) => before.close))
    if (high > 0 && (high - candle.close) / high >= drop) days.push(day)
  })
  return days
}

/** A buy on a day that closed at least 30% under the high of the 30 days before. */
export function dipBuyer(buys: number[], candles: Candle[]): boolean {
  const dips = new Set(dropDays(candles, DIP_DROP))
  return buys.some((at) => dips.has(dayOf(at)))
}

/** A sell on the day of a 20% drop under the 30-day high, or in the 7 days after it. */
export function panicSold(sells: number[], candles: Candle[]): boolean {
  const drops = dropDays(candles, PANIC_DROP)
  return sells.some((at) => drops.some((day) => dayOf(at) >= day && dayOf(at) <= day + PANIC_DAYS))
}

/**
 * Categories weighted by USD value: a token splits its value evenly over its categories, so a token with three
 * categories counts once. `pct` is the share of the value of the tokens that have a category; the top 3 show.
 */
export function narrativeDna(items: DnaInput[]): NarrativeSlice[] {
  const weights = new Map<string, number>()
  for (const { categories, valueUsd } of items)
    for (const category of categories)
      weights.set(category, (weights.get(category) ?? 0) + valueUsd / categories.length)
  const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0)
  if (total <= 0) return []
  return [...weights]
    .sort(([nameA, a], [nameB, b]) => b - a || nameA.localeCompare(nameB))
    .slice(0, DNA_SIZE)
    .map(([category, weight]) => ({ category, pct: Math.round((weight / total) * 100) }))
}

/**
 * First match wins (spec section 5.4). Without the trade scan (`holdDays` null) the reduced set applies: Diamond is
 * never sold with 3 buys or more, Paper as given, else Rock.
 */
export function tier({ holdDays, drawdown, neverSold, paper, buyCount }: TierInput): Tier {
  if (holdDays === null) return neverSold && buyCount >= 3 ? 'diamond' : paper ? 'paper' : 'rock'
  if (holdDays >= 180 && (drawdown ?? 0) >= 0.5 && neverSold) return 'diamond'
  if (paper) return 'paper'
  return holdDays >= 30 ? 'rock' : 'tourist'
}
