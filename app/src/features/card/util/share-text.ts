import type { Card, LeaderboardEntry, RecapResponse, Tier } from '@tailseek/sdk'

const TIERS: Tier[] = ['diamond', 'rock', 'paper', 'tourist']
const HEADLINES: Record<Tier, string> = {
  diamond: 'Diamond hands confirmed.',
  paper: 'Paper hands detected.',
  rock: 'Solid as a rock.',
  tourist: 'Just visiting.',
}
const FOOTER = 'Tailseek: spot your people at any event'

/** The share text of My card: the strongest tier as a headline, up to 3 tokens, no address and no amounts. */
export function cardShareText(card: Card): string {
  const ranked = [...card.holdings].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier))
  const lines = ranked
    .slice(0, 3)
    .map((h) => `${h.symbol} ${h.tier.toUpperCase()}${h.holdDays === null ? '' : ` · ${Math.round(h.holdDays)}d held`}`)
  return [HEADLINES[ranked[0]?.tier ?? 'tourist'], ...lines, FOOTER].join('\n')
}

/** The share text of the room leaderboard: only the caller's own rank and count. */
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

/**
 * The share text of a room recap: "Solana Jakarta on Tailseek: 24 people, 9 handshakes. Top token: JUP. Data by
 * CoinGecko." Only the room's name and counts: no person, no address, no amount, no location and no room URL. The
 * people count is left out when the room never recorded one, and the token part when there is no top token.
 */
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
