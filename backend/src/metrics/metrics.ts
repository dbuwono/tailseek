import type { NarrativeSlice, Tier } from '@tailseek/sdk'

import type { Candle } from './coingecko'

const DAY_MS = 86_400_000
const LOOKBACK_DAYS = 30
const DIP_DROP = 0.3
const PANIC_DROP = 0.2
const PANIC_DAYS = 7
const DNA_SIZE = 3
const COVERAGE_SLACK_DAYS = 2

/** The cap of `hold_days`: the trade scan reads 360 days, so a buy with evidence of an older one shows as "365+". */
export const MAX_HOLD_DAYS = 365

const OTHER = 'Other'

/** CoinGecko category patterns to the short list the card shows, first match wins. A name no pattern knows is Other. */
const NARRATIVES: [RegExp, string][] = [
  [/meme|trump|political|character|dog|cat |flipper|pump\.fun|celebrity/i, 'Meme'],
  [/\bai\b|artificial|agent/i, 'AI'],
  [/depin|infrastructure|oracle|storage/i, 'DePIN'],
  [/stable/i, 'Stablecoin'],
  [/gaming|metaverse|play|game/i, 'Gaming'],
  [/nft/i, 'NFT'],
  [/staking|defi|dex|lending|yield|amm|perp|decentralized exchange|derivatives/i, 'DeFi'],
  // ponytail: chain ecosystems ("Solana Ecosystem") tag almost every token, so they stay Other, never Layer 1
  [/layer 1|\bl1\b|smart contract/i, 'Layer 1'],
]
const curated = (category: string) => NARRATIVES.find(([re]) => re.test(category))?.[1] ?? OTHER

/** `weight` is the token's `portfolioPct`: the stored metrics keep no USD value per token. */
export type DnaInput = { token: string; categories: string[]; weight: number }
export type TierInput = {
  holdDays: number | null
  drawdown: number | null
  neverSold: boolean
  paper: boolean
  buyCount: number
}

const dayOf = (at: number) => Math.floor(at / DAY_MS)
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

/** The smallest value, or Infinity for none. A loop, not a spread: a scan can hold more rows than a call takes. */
const earliest = (values: number[]) => values.reduce((min, value) => (value < min ? value : min), Infinity)

/** Whole days since the earliest acquisition, capped at 365, or null without one. */
export function holdDays(acquiredAt: number[], now: number): number | null {
  if (acquiredAt.length === 0) return null
  return Math.min(MAX_HOLD_DAYS, Math.floor((now - earliest(acquiredAt)) / DAY_MS))
}

/**
 * Days held, from the scan of 12 windows of 30 days. Evidence of a buy before the scan gives "365+": PnL counts more
 * buys than the scan has, or the token left the wallet before it first came in. With no evidence at all the value is
 * unknown (null): some very active wallets show no trades.
 *
 * Native SOL comes in by transfers that the endpoints do not list, so an outflow first is no evidence for it: its
 * days start at the earliest row of any kind. A truncated scan misses its oldest rows, so it gives null.
 */
export function heldDays(
  {
    inflows,
    outflows,
    pnlBuys,
    scanBuys,
    native = false,
    truncated = false,
  }: {
    inflows: number[]
    outflows: number[]
    pnlBuys: number
    scanBuys: number
    native?: boolean
    truncated?: boolean
  },
  now: number,
): number | null {
  if (truncated) return null
  if (pnlBuys > scanBuys) return MAX_HOLD_DAYS
  if (native) return holdDays([...inflows, ...outflows], now)
  if (earliest(outflows) < earliest(inflows)) return MAX_HOLD_DAYS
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

/** A price more than this factor above or under the market close is not the market price. */
const PRICE_SANITY = 2

/** True when `priceUsd` is more than 2x above or under `closeUsd`; both in USD per whole token. */
const offMarket = (priceUsd: number, closeUsd: number) =>
  priceUsd > closeUsd * PRICE_SANITY || priceUsd * PRICE_SANITY < closeUsd

/** The daily close of the UTC day of `at`, in USD per whole token, or null without a candle that day. */
const closeOn = (candles: Candle[], at: number) =>
  candles.find((candle) => dayOf(candle.at) === dayOf(at) && candle.close > 0)?.close ?? null

/**
 * The average buy price in USD per whole token. When the scan holds every buy (none older, none cut), it comes from
 * the trade rows: the sum of USD paid (amount × price of each row) over the sum of tokens received. Else it is the
 * PnL `average_buy_price_usd`, the only source for buys older than the scan. A buy that PnL has not indexed yet still
 * counts, so a fresh buy is never an airdrop. Null without buys.
 *
 * CoinGecko can value a swap through a thin pool: a BONK buy for SAROS came out 10x the market, in the trade row and
 * in PnL alike. So a trade price more than 2x from the token's daily close of that day becomes that close; the PnL
 * average, when it is more than 2x from every close since the first inflow (a buy or a transfer in), becomes the close
 * of the first buy's day. Without a candle the CoinGecko price stays.
 */
export function entryUsd({
  buys,
  pnl,
  complete,
  candles,
  inflows,
}: {
  buys: { at: number; toAmount: number; toPriceUsd: number }[]
  pnl: { buyCount: number; avgBuyUsd: number | null } | undefined
  complete: boolean
  candles: Candle[]
  inflows: number[]
}): number | null {
  const priced = buys.length > 0 && buys.every((buy) => buy.toAmount > 0 && buy.toPriceUsd > 0)
  if (complete && priced && buys.length >= (pnl?.buyCount ?? 0)) {
    const paidUsd = buys.reduce((sum, buy) => {
      const close = closeOn(candles, buy.at)
      const priceUsd = close !== null && offMarket(buy.toPriceUsd, close) ? close : buy.toPriceUsd
      return sum + buy.toAmount * priceUsd
    }, 0)
    const tokens = buys.reduce((sum, buy) => sum + buy.toAmount, 0)
    return paidUsd / tokens
  }
  const avgUsd = pnl && pnl.buyCount > 0 ? pnl.avgBuyUsd : null
  if (avgUsd === null || inflows.length === 0) return avgUsd
  const since = earliest(inflows)
  const closes = candles.filter((candle) => dayOf(candle.at) >= dayOf(since) && candle.close > 0)
  if (closes.length === 0 || !closes.every((candle) => offMarket(avgUsd, candle.close))) return avgUsd
  const firstBuy = buys.length > 0 ? earliest(buys.map((buy) => buy.at)) : since
  return closeOn(candles, firstBuy) ?? avgUsd
}

/**
 * The unrealized PnL of a holding in USD, from the entry price of `entryUsd`, never the PnL row's own value: that one
 * carries the same off-market price. Held tokens = valueUsd / priceUsd; their cost = tokens × entryUsd (USD per whole
 * token); the PnL is the value minus that cost, valueUsd × (1 − 1/vs_entry) unrounded. Null without an entry.
 */
export const unrealizedUsd = (valueUsd: number, priceUsd: number, entryUsd: number | null) =>
  entryUsd !== null && entryUsd > 0 && priceUsd > 0 ? valueUsd - (valueUsd / priceUsd) * entryUsd : null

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

/**
 * A buy on a day that closed at least 30% under the high of the 30 days before. Today has no close yet (its candle is
 * the live price), so a buy made today never counts.
 */
export function dipBuyer(buys: number[], candles: Candle[], now: number): boolean {
  const dips = new Set(dropDays(candles, DIP_DROP))
  return buys.some((at) => dayOf(at) < dayOf(now) && dips.has(dayOf(at)))
}

/** A sell on the day of a 20% drop under the 30-day high, or in the 7 days after it. */
export function panicSold(sells: number[], candles: Candle[]): boolean {
  const drops = dropDays(candles, PANIC_DROP)
  return sells.some((at) => drops.some((day) => dayOf(at) >= day && dayOf(at) <= day + PANIC_DAYS))
}

/**
 * Categories weighted by the token's share of the wallet: a token splits its weight evenly over its categories, so a
 * token with three categories counts once. `pct` is the share of the weight of the tokens that have a category; the
 * top 3 show.
 */
export function narrativeDna(items: DnaInput[]): NarrativeSlice[] {
  const weights = new Map<string, number>()
  for (const { categories, weight } of items) {
    const names = [...new Set(categories.map(curated))]
    // a token whose categories are all unmapped counts as Other, never under its raw CoinGecko names
    const own = names.filter((name) => name !== OTHER)
    for (const name of own.length > 0 ? own : names)
      weights.set(name, (weights.get(name) ?? 0) + weight / (own.length || 1))
  }
  const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0)
  if (total <= 0) return []
  const ranked = [...weights]
    .filter(([name]) => name !== OTHER)
    .sort(([nameA, a], [nameB, b]) => b - a || nameA.localeCompare(nameB))
  const top = ranked.slice(0, DNA_SIZE)
  const shown = top.reduce((sum, [, weight]) => sum + weight, 0)
  const slices = top.map(([category, weight]) => ({ category, pct: Math.round((weight / total) * 100) }))
  // everything not in the top 3 (and every unmapped category) is Other, so the shares always add to 100
  if (total - shown > 1e-9) slices.push({ category: OTHER, pct: Math.round(((total - shown) / total) * 100) })
  const kept = slices.filter((slice) => slice.pct > 0)
  const sum = kept.reduce((acc, slice) => acc + slice.pct, 0)
  kept[0]!.pct += 100 - sum
  return kept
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
