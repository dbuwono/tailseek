import type { Aggregates } from '@tailseek/sdk'

export function roomNumbersNote(number: 'pnl' | 'pulse', { sharedBag }: Pick<Aggregates, 'sharedBag'>): string {
  if (number === 'pnl') return 'Shows once 3 members have a PnL.'
  return sharedBag.length > 0 ? 'Waiting for the first price.' : 'Starts when 3 holders share a token.'
}
