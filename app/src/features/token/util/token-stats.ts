import type { Tier, TierCounts, TokenEventRoom, TokenEventStats } from '@tailseek/sdk'

const UNITS = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
] as const

/** Three significant digits: "1.23M", "45.6K", "812". */
export function compactNumber(value: number): string {
  for (const [size, unit] of UNITS) {
    if (value < size) continue
    const scaled = value / size
    return `${scaled.toFixed(scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2)}${unit}`
  }
  return String(Math.round(value))
}

export const compactUsd = (usd: number) => `$${compactNumber(usd)}`

export const shortMint = (mint: string) => (mint.length > 12 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint)

/** The pool's exchange comes as an id: "raydium-clmm". */
export const dexName = (id: string) =>
  id
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ')

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Capped at "365+ d", as the wallet scan is. */
export function holdLabel(days: number): string {
  if (days >= 365) return '365+ d'
  return days >= 60 ? `${Math.round(days / 30)} mo` : `${days} d`
}

/** Null without a live event: the headline never states a zero. */
export function liveHeadline(stats: Pick<TokenEventStats, 'liveEvents' | 'liveHolders'> | undefined): string | null {
  if (!stats || stats.liveEvents < 1 || stats.liveHolders < 1) return null
  return `${count(stats.liveHolders, 'holder', 'holders')} at ${count(stats.liveEvents, 'live event', 'live events')}`
}

/** Null when the room size is unknown or older than the holder count. */
export function roomSharePct({ holders, memberCount }: Pick<TokenEventRoom, 'holders' | 'memberCount'>): number | null {
  return memberCount && memberCount >= holders ? Math.round((holders / memberCount) * 100) : null
}

/** Under 1.2× reads as "same hold": a smaller gap is noise. */
export function holdVsOverall(roomDays: number | null | undefined, overallDays: number | null | undefined) {
  if (!roomDays || !overallDays) return null
  const ratio = roomDays >= overallDays ? roomDays / overallDays : overallDays / roomDays
  const times = Math.round(ratio * 10) / 10
  if (times < 1.2) return 'same hold'
  return `${times}× ${roomDays >= overallDays ? 'longer' : 'shorter'}`
}

export const TIER_ORDER: readonly Tier[] = ['diamond', 'rock', 'paper', 'tourist']
const TIER_NAMES: Record<Tier, string> = { diamond: 'Diamond', paper: 'Paper', rock: 'Rock', tourist: 'Tourist' }

/** Strongest first; a tier with no holders is left out. */
export function tierMix(tiers: TierCounts | undefined): { count: number; name: string; pct: number; tier: Tier }[] {
  const total = TIER_ORDER.reduce((sum, tier) => sum + (tiers?.[tier] ?? 0), 0)
  if (total === 0) return []
  return TIER_ORDER.flatMap((tier) => {
    const n = tiers?.[tier] ?? 0
    return n > 0 ? [{ count: n, name: TIER_NAMES[tier], pct: Math.round((n / total) * 100), tier }] : []
  })
}

/** The two largest only, so the row stays one line. */
export function tierMixLine(tiers: TierCounts | undefined): string | null {
  const mix = tierMix(tiers)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
  return mix.length > 0 ? mix.map((row) => `${row.pct}% ${row.name}`).join(' · ') : null
}

/** A part with no number is left out, never shown as 0. */
export function liveRoomLines(room: TokenEventRoom, overallDays: number | null | undefined): string {
  const share = roomSharePct(room)
  const versus = holdVsOverall(room.avgHoldDays, overallDays)
  const first = [`${count(room.holders, 'holder', 'holders')} here`, share !== null ? `${share}% of the room` : null]
  const second = [
    room.avgHoldDays ? `Avg hold ${holdLabel(room.avgHoldDays)}${versus ? ` (${versus})` : ''}` : null,
    tierMixLine(room.tiers),
    room.roomPnlPct != null ? `Room PnL ${room.roomPnlPct > 0 ? '+' : ''}${room.roomPnlPct.toFixed(1)}%` : null,
  ]
  const line = (parts: (string | null)[]) => parts.filter((part) => part !== null).join(' · ')
  return [line(first), line(second)].filter(Boolean).join('\n')
}
