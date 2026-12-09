import type { BadgeId, Card, Tier } from '@tailseek/sdk'

const BADGE_LABELS: Record<BadgeId, string> = {
  'different-dna': 'Different DNA',
  'diamond-hands': 'Diamond hands',
  'dip-buyer': 'Dip buyer',
  'first-handshake': 'First handshake',
  'five-hands': 'Five hands',
  'met-diamond-hand': 'Met a diamond hand',
  'shake-25': '25 handshakes',
  'top-token-trio': 'Top token trio',
}

const TIER_LABELS: Record<Tier, string> = { diamond: 'Diamond', paper: 'Paper', rock: 'Rock', tourist: 'Tourist' }

/** The readable name of a badge. */
export function badgeLabel(id: BadgeId): string {
  return BADGE_LABELS[id]
}

/** The readable name of a tier. */
export function tierLabel(tier: Tier): string {
  return TIER_LABELS[tier]
}

/** "Recorded at <room>, <local date and time>"; the raw text if the date does not parse. */
export function recordedLine(roomName: string, recordedAt: string): string {
  const d = new Date(recordedAt)
  const when = Number.isNaN(d.getTime())
    ? recordedAt
    : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return `Recorded at ${roomName}, ${when}`
}

/** True when a settled card has nothing to show. */
export function isEmptyCard(card: Card): boolean {
  return (
    card.metricsStatus !== 'pending' &&
    card.holdings.length === 0 &&
    card.narrativeDna.length === 0 &&
    card.badges.length === 0
  )
}
