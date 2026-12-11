import type { Aggregates } from '@tailseek/sdk'

/**
 * Room PnL needs three members with PnL; the pulse needs a shared token and its first price.
 */
export function roomNumbersNote(number: 'pnl' | 'pulse', { sharedBag }: Pick<Aggregates, 'sharedBag'>): string {
  if (number === 'pnl') return 'Shows once 3 members have a PnL.'
  return sharedBag.length > 0 ? 'Waiting for the first price.' : 'Starts when 3 holders share a token.'
}
