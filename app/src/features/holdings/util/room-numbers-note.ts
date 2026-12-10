import type { Aggregates } from '@tailseek/sdk'

/**
 * Why a room number is missing, told by what the room has. The room PnL needs 3 members with a PnL. The pulse needs a
 * Shared Bag (3 holders of one token), then its first price: a room that has a Shared Bag is only waiting for it.
 */
export function roomNumbersNote(number: 'pnl' | 'pulse', { sharedBag }: Pick<Aggregates, 'sharedBag'>): string {
  if (number === 'pnl') return 'Shows once 3 members have a PnL.'
  return sharedBag.length > 0 ? 'Waiting for the first price.' : 'Starts when 3 holders share a token.'
}
