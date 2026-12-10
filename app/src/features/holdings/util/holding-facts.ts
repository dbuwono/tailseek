import type { TokenMetrics } from '@tailseek/sdk'

import { formatDrawdown } from '../../rooms/util/format-stat.ts'
import { formatChange } from './quote.ts'

/**
 * The gain since entry in percent, from `vsEntry` (price over average buy price): 1.5 gives 50, 0.7 gives -30. Null
 * for an airdrop (`null`, no entry price) and for a field the person hides (`undefined`).
 */
export function pnlPct(vsEntry: number | null | undefined): number | null {
  return vsEntry == null ? null : (vsEntry - 1) * 100
}

/** What a screen reader says for the PnL, rounded as the visible number is and with its sign: "PnL +50.0%". */
export function pnlLabel(pct: number): string {
  return `PnL ${formatChange(pct)}`
}

/**
 * The grey facts of a holding, in order: days held, share of the bag, drawdown, airdrop, dip buyer, never sold. A
 * field the card hides (`undefined`) says nothing; "Airdrop" shows only for a `vsEntry` that is `null`.
 */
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
