import type { VisibleMember } from '@tailseek/sdk'

import type { RadarRing } from './people-radar.ts'

export type RadarToken = { mint: string; symbol: string }
type Holdings = VisibleMember['holdings']

/** Coins drawn on a face of the two inner rings; the rest is the "+n" pill. */
export const RADAR_COINS_MAX = 2

/**
 * The coins on a face, only from what the card shows. The two inner rings: the tokens you both hold, in the card's
 * order, up to 2 and `more`. The outer ring: one coin, a shared token, else the first token the card shows.
 */
export function radarCoins(
  own: ReadonlyMap<string, string>,
  holdings: Holdings,
  ring: RadarRing,
): { coins: RadarToken[]; more: number } {
  const shared = new Map<string, string>()
  for (const { token } of holdings) {
    const symbol = token ? own.get(token) : undefined
    if (token && symbol !== undefined) shared.set(token, symbol)
  }
  const both = [...shared].map(([mint, symbol]) => ({ mint, symbol }))
  if (ring !== 'room')
    return { coins: both.slice(0, RADAR_COINS_MAX), more: Math.max(0, both.length - RADAR_COINS_MAX) }
  const top = holdings.find((h) => h.token)
  const one = both[0] ?? (top?.token ? { mint: top.token, symbol: top.symbol ?? '' } : undefined)
  return { coins: one ? [one] : [], more: 0 }
}

/** The "+n" pill after the coins: wide enough for its digits, so the row's length is known before it draws. */
export const morePillWidth = (more: number) => 12 + 6 * String(more).length

/**
 * The badge row on a face's outer rim: the coins, each overlapping the one before by a third, then the "+n" pill.
 * Centres along the row, with 0 at the row's middle, and the row's length.
 */
export function badgeRow(count: number, coin: number, more: number) {
  const step = (coin * 2) / 3
  const coinsEnd = count > 0 ? (count - 1) * step + coin : 0
  const pill = more > 0 ? morePillWidth(more) : 0
  const span = coinsEnd + (pill > 0 ? 2 + pill : 0)
  return {
    coins: Array.from({ length: count }, (_, i) => i * step + coin / 2 - span / 2),
    pill: pill > 0 ? coinsEnd + 2 + pill / 2 - span / 2 : null,
    span,
  }
}

/** The angle between two neighbours on a ring of radius `r`, each `half` wide either side, with `between` clear. */
export const ringGap = (half: number, between: number, r: number) =>
  2 * Math.asin(Math.min(1, (2 * half + between) / (2 * r)))

/** The filter chips: each token a card shows, with how many people show it, most held first, then by ticker. */
export function tokenFilters(
  members: readonly Pick<VisibleMember, 'holdings'>[],
): (RadarToken & { holders: number })[] {
  const counts = new Map<string, RadarToken & { holders: number }>()
  for (const { holdings } of members)
    for (const mint of new Set(holdings.flatMap((h) => (h.token ? [h.token] : [])))) {
      const entry = counts.get(mint) ?? {
        holders: 0,
        mint,
        symbol: holdings.find((h) => h.token === mint)?.symbol ?? '',
      }
      entry.holders++
      counts.set(mint, entry)
    }
  return [...counts.values()].sort((a, b) => b.holders - a.holders || a.symbol.localeCompare(b.symbol))
}

/** Whether a card shows the token. */
export const holdsToken = (holdings: Holdings, mint: string) => holdings.some((h) => h.token === mint)

/** The caption under a filtered radar: "4 here hold BONK". */
export const holdersLine = (holders: number, symbol: string) =>
  `${holders} here ${holders === 1 ? 'holds' : 'hold'} ${symbol}`
