import type { IndexResponse, IndexToken } from '@tailseek/sdk'

import { eventsLabel } from './top-token-label.ts'

type Moved = Pick<IndexToken, 'delta' | 'movement'>

export function movementLabel({ delta, movement }: Moved): string {
  if (movement === 'new') return 'NEW'
  return movement === 'same' ? '–' : `${Math.abs(delta)}`
}

export function movementSpoken({ delta, movement }: Moved): string {
  if (movement === 'new') return 'new this week'
  return movement === 'same' ? 'no change' : `${movement} ${Math.abs(delta)}`
}

export function weekChip(week: number): string {
  return `Week ${week}`
}

/** Suppress small attendance totals to protect participant privacy. */
export function totalsLine({ events, people }: IndexResponse['totals']): string {
  return [people == null ? null : `${people} ${people === 1 ? 'person' : 'people'}`, eventsLabel(events)]
    .filter((p) => p !== null)
    .join(' · ')
}

export function indexPill(symbol: string): string {
  return `IRL Index · ${symbol} #1`
}
