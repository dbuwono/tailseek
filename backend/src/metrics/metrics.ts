import type { NarrativeSlice, Tier } from '@tailseek/sdk'

import type { Candle } from './coingecko'

const DAY_MS = 86_400_000
const LOOKBACK_DAYS = 30
const DIP_DROP = 0.3
const PANIC_DROP = 0.2
const PANIC_DAYS = 7
const DNA_SIZE = 3
const COVERAGE_SLACK_DAYS = 2

/** Cap reported hold days at the horizon supported by trade history. */
export const MAX_HOLD_DAYS = 365

const OTHER = 'Other'

const NARRATIVES: [RegExp, string][] = [
  [/meme|trump|political|character|dog|cat |flipper|pump\.fun|celebrity/i, 'Meme'],
  [/\bai\b|artificial|agent/i, 'AI'],
  [/depin|infrastructure|oracle|storage/i, 'DePIN'],
  [/stable/i, 'Stablecoin'],
  [/gaming|metaverse|play|game/i, 'Gaming'],
  [/nft/i, 'NFT'],
  [/staking|defi|dex|lending|yield|amm|perp|decentralized exchange|derivatives/i, 'DeFi'],
  // Ecosystem tags are too broad to mark a token as Layer 1.
  [/layer 1|\bl1\b|smart contract/i, 'Layer 1'],
]
const curated = (category: string) => NARRATIVES.find(([re]) => re.test(category))?.[1] ?? OTHER

/** Weight categories by portfolio share so stored metrics need no exact USD balance per token. */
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

/** Iterate because a long scan can exceed the argument limit of a spread call. */
const earliest = (values: number[]) => values.reduce((min, value) => (value < min ? value : min), Infinity)

export function holdDays(acquiredAt: number[], now: number): number | null {
  if (acquiredAt.length === 0) return null
  return Math.min(MAX_HOLD_DAYS, Math.floor((now - earliest(acquiredAt)) / DAY_MS))
}

/** Ignore initial SOL outflows as evidence of earlier buys because the scan omits native transfers. */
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

/** Reject incomplete candle history because it can understate drawdown. */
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

const PRICE_SANITY = 2

const offMarket = (priceUsd: number, closeUsd: number) =>
  priceUsd > closeUsd * PRICE_SANITY || priceUsd * PRICE_SANITY < closeUsd

const closeOn = (candles: Candle[], at: number) =>
  candles.find((candle) => dayOf(candle.at) === dayOf(at) && candle.close > 0)?.close ?? null

/** Use daily closes when thin pools distort reported entry prices and use upstream averages for unscanned buys. */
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

/** Recompute unrealized PnL because upstream PnL may use the same off-market swap price. */
export const unrealizedUsd = (valueUsd: number, priceUsd: number, entryUsd: number | null) =>
  entryUsd !== null && entryUsd > 0 && priceUsd > 0 ? valueUsd - (valueUsd / priceUsd) * entryUsd : null

export const vsEntry = (priceUsd: number, avgBuyUsd: number | null) =>
  avgBuyUsd !== null && avgBuyUsd > 0 ? round(priceUsd / avgBuyUsd, 3) : null

export const neverSold = (pnl: { buyCount: number; sellCount: number } | undefined) =>
  !!pnl && pnl.sellCount === 0 && pnl.buyCount >= 1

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

export function dipBuyer(buys: number[], candles: Candle[], now: number): boolean {
  const dips = new Set(dropDays(candles, DIP_DROP))
  return buys.some((at) => dayOf(at) < dayOf(now) && dips.has(dayOf(at)))
}

export function panicSold(sells: number[], candles: Candle[]): boolean {
  const drops = dropDays(candles, PANIC_DROP)
  return sells.some((at) => drops.some((day) => dayOf(at) >= day && dayOf(at) <= day + PANIC_DAYS))
}

/** Split each token's weight across its categories so multi-category tokens count once. */
export function narrativeDna(items: DnaInput[]): NarrativeSlice[] {
  const weights = new Map<string, number>()
  for (const { categories, weight } of items) {
    const names = [...new Set(categories.map(curated))]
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
  // The remainder is Other so the displayed shares total 100.
  if (total - shown > 1e-9) slices.push({ category: OTHER, pct: Math.round(((total - shown) / total) * 100) })
  const kept = slices.filter((slice) => slice.pct > 0)
  const sum = kept.reduce((acc, slice) => acc + slice.pct, 0)
  kept[0]!.pct += 100 - sum
  return kept
}

/** Use reduced tiers when missing scan data cannot support the full criteria. */
export function tier({ holdDays, drawdown, neverSold, paper, buyCount }: TierInput): Tier {
  if (holdDays === null) return neverSold && buyCount >= 3 ? 'diamond' : paper ? 'paper' : 'rock'
  if (holdDays >= 180 && (drawdown ?? 0) >= 0.5 && neverSold) return 'diamond'
  if (paper) return 'paper'
  return holdDays >= 30 ? 'rock' : 'tourist'
}
