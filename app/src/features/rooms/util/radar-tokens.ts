import type { VisibleMember } from '@tailseek/sdk'

import type { RadarRing } from './people-radar.ts'

export type RadarToken = { mint: string; symbol: string }
type Holdings = VisibleMember['holdings']

export const RADAR_COINS_MAX = 2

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

export const holdsToken = (holdings: Holdings, mint: string) => holdings.some((h) => h.token === mint)

export const holdersLine = (holders: number, symbol: string) =>
  `${holders} here ${holders === 1 ? 'holds' : 'hold'} ${symbol}`
