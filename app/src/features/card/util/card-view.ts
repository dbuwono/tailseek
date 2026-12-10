import type { BadgeId, Card } from '@tailseek/sdk'

import type { TsIconName } from '@/features/ui/ui/ts-icon'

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

const BADGE_ICONS: Record<BadgeId, TsIconName> = {
  'different-dna': 'star',
  'diamond-hands': 'diamond',
  'dip-buyer': 'dip',
  'first-handshake': 'handshake',
  'five-hands': 'handshake',
  'met-diamond-hand': 'diamond',
  'shake-25': 'handshake',
  'top-token-trio': 'star',
}

/** The line icon of a badge. */
export function badgeIcon(id: BadgeId): TsIconName {
  return BADGE_ICONS[id]
}

/** The readable name of a badge. */
export function badgeLabel(id: BadgeId): string {
  return BADGE_LABELS[id]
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
