import type { TokenMetrics } from '@tailseek/sdk'

import { formatDrawdown } from '../../rooms/util/format-stat.ts'
import { formatChange } from './quote.ts'

export function pnlPct(vsEntry: number | null | undefined): number | null {
  return vsEntry == null ? null : (vsEntry - 1) * 100
}

export function pnlLabel(pct: number): string {
  return `PnL ${formatChange(pct)}`
}

export function holdingFacts(h: Partial<TokenMetrics>): string[] {
  const days = h.holdDays == null ? null : Math.round(h.holdDays)
  return [
    days !== null ? `Held ${days} ${days === 1 ? 'day' : 'days'}` : null,
    h.portfolioPct != null ? `${Math.round(h.portfolioPct)}% of bag` : null,
    h.drawdown != null ? `${formatDrawdown(h.drawdown)} drawdown` : null,
    h.vsEntry === null ? 'Airdrop' : null,
    h.dipBuyer ? 'Dip buyer' : null,
    h.neverSold ? 'Never sold' : null,
  ].filter((f) => f !== null)
}
