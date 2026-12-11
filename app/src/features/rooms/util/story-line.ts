import type { Aggregates } from '@tailseek/sdk'

import { formatRoomPnl } from './format-stat.ts'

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

function formatHold(value: number): string {
  const days = Math.round(value)
  if (days < 1) return '<1 d'
  return days < 60 ? `${days} d` : `${Math.round(days / 30)} mo`
}

/** Suppress aggregates in small rooms so an individual's data is harder to infer. */
export function storyLine(aggregates: Pick<Aggregates, 'memberCount' | 'roomPnlPct' | 'sharedBag'>): string | null {
  if (aggregates.memberCount < 3) return null
  const parts: string[] = []
  const hold = avgHoldDays(aggregates.sharedBag)
  if (hold !== null) parts.push(`Avg hold ${formatHold(hold)}`)
  if (aggregates.roomPnlPct !== null) {
    parts.push(`room PnL ${formatRoomPnl(aggregates.roomPnlPct)}`)
  }
  if (parts.length === 0) return null
  const line = parts.join(' · ')
  return line[0].toUpperCase() + line.slice(1)
}
