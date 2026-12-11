import type { Card, LeaderboardEntry, RecapResponse, Tier } from '@tailseek/sdk'

const TIERS: Tier[] = ['diamond', 'rock', 'paper', 'tourist']
const HEADLINES: Record<Tier, string> = {
  diamond: 'Diamond hands confirmed.',
  paper: 'Paper hands detected.',
  rock: 'Solid as a rock.',
  tourist: 'Just visiting.',
}
const FOOTER = 'Tailseek: spot your people at any event'

/** Keep addresses and amounts out of card shares to protect wallet privacy. */
export function cardShareText(card: Card): string {
  const ranked = [...card.holdings].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier))
  const lines = ranked
    .slice(0, 3)
    .map((h) => `${h.symbol} ${h.tier.toUpperCase()}${h.holdDays === null ? '' : ` · ${Math.round(h.holdDays)}d held`}`)
  return [HEADLINES[ranked[0]?.tier ?? 'tourist'], ...lines, FOOTER].join('\n')
}

/** Share only the caller's rank and count to protect other members' activity. */
export function leaderboardShareText(roomName: string, leaders: LeaderboardEntry[], me: string): string {
  const i = leaders.findIndex((l) => l.address === me)
  const n = leaders[i]?.handshakes ?? 0
  const line =
    n > 0
      ? `${i + 1}. in ${roomName} with ${n} ${n === 1 ? 'handshake' : 'handshakes'}.`
      : `Shaking hands in ${roomName}.`
  return `${line}\n${FOOTER}`
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Leave identities, locations and room links out of public recap shares. */
export function recapShareText(
  recap: Pick<RecapResponse, 'handshakes' | 'peakMembers' | 'room' | 'topTokens'>,
): string {
  const counts = [
    recap.peakMembers > 0 ? count(recap.peakMembers, 'person', 'people') : null,
    count(recap.handshakes, 'handshake', 'handshakes'),
  ].filter(Boolean)
  const top = recap.topTokens[0]?.symbol
  return `${recap.room.name} on Tailseek: ${counts.join(', ')}.${top ? ` Top token: ${top}. Data by CoinGecko.` : ''}`
}
