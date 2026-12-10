import type { IndexResponse, IndexToken } from '@tailseek/sdk'

import { eventsLabel } from './top-token-label.ts'

type Moved = Pick<IndexToken, 'delta' | 'movement'>

/** The text of a movement badge next to its arrow: "3" for three places up or down, "NEW", and a dash for no change. */
export function movementLabel({ delta, movement }: Moved): string {
  if (movement === 'new') return 'NEW'
  return movement === 'same' ? '–' : `${Math.abs(delta)}`
}

/** What a screen reader says for a movement badge: "up 3", "down 1", "new this week", "no change". */
export function movementSpoken({ delta, movement }: Moved): string {
  if (movement === 'new') return 'new this week'
  return movement === 'same' ? 'no change' : `${movement} ${Math.abs(delta)}`
}

/** The chip over the title: "Week 50 · resets Monday". */
export function weekChip(week: number): string {
  return `Week ${week} · resets Monday`
}

/** The totals under the title: "214 people · 9 events". The people are left out when the week is too small to show them. */
export function totalsLine({ events, people }: IndexResponse['totals']): string {
  return [people == null ? null : `${people} ${people === 1 ? 'person' : 'people'}`, eventsLabel(events)]
    .filter((p) => p !== null)
    .join(' · ')
}

/** The width of a share bar in % of its track, from 0 to 100; null when the share is hidden, so there is no bar. */
export function shareBarWidth(sharePct: number | null): number | null {
  if (sharePct == null || Number.isNaN(sharePct)) return null
  return Math.min(100, Math.max(0, sharePct))
}

/** The map pill: "IRL Index · BONK #1". */
export function indexPill(symbol: string): string {
  return `IRL Index · ${symbol} #1`
}
