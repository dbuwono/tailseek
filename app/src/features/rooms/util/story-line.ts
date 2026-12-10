import type { Aggregates } from '@tailseek/sdk'

import { formatSignedPct } from './format-stat.ts'

/** The mean hold of the Shared Bag in days, each token weighted by its holders; null when no token has a hold. */
function avgHoldDays(sharedBag: Aggregates['sharedBag']): number | null {
  let days = 0
  let holders = 0
  for (const t of sharedBag) {
    if (t.avgHoldDays === null) continue
    days += t.avgHoldDays * t.holders
    holders += t.holders
  }
  return holders > 0 ? days / holders : null
}

/** Days below 60 ("23 d"), months from there ("4 mo"). */
function formatHold(value: number): string {
  const days = Math.round(value)
  if (days < 1) return '<1 d'
  return days < 60 ? `${days} d` : `${Math.round(days / 30)} mo`
}

/**
 * The line under the room name ("Avg hold 4 mo · room +12% vs market"), from the room numbers alone. A part without
 * a value is left out. Null below 3 members or when no part has a value.
 */
export function storyLine(aggregates: Pick<Aggregates, 'memberCount' | 'roomPnlPct' | 'sharedBag'>): string | null {
  if (aggregates.memberCount < 3) return null
  const parts: string[] = []
  const hold = avgHoldDays(aggregates.sharedBag)
  if (hold !== null) parts.push(`Avg hold ${formatHold(hold)}`)
  if (aggregates.roomPnlPct !== null) {
    parts.push(`room ${formatSignedPct(aggregates.roomPnlPct, 0).replace('-', '−')} vs market`)
  }
  if (parts.length === 0) return null
  const line = parts.join(' · ')
  return line[0].toUpperCase() + line.slice(1)
}
