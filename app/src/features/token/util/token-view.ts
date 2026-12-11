import { isTradableMint } from '@tailseek/sdk/trade'

export { SOL_MINT } from '@tailseek/sdk/trade'

const STABLE_SYMBOLS = new Set(['USDC', 'USDT', 'PYUSD', 'USDS', 'USDG', 'FDUSD', 'USDE', 'DAI', 'USD1'])

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function canBuy(mint: string, symbol: string | null): boolean {
  return isTradableMint(mint) && !STABLE_SYMBOLS.has((symbol ?? '').trim().toUpperCase())
}

/** The longest symbol that fits a half-width button after "Sell ". */
const LABEL_SYMBOL_MAX = 8

export function tradeLabel(side: 'buy' | 'sell', symbol: string | null): string {
  const verb = side === 'buy' ? 'Buy' : 'Sell'
  const name = symbol?.trim()
  return name && name.length <= LABEL_SYMBOL_MAX ? `${verb} ${name}` : verb
}

export function jupiterSwapUrl(mint: string, side: 'buy' | 'sell' = 'buy'): string | null {
  if (!MINT.test(mint)) return null
  return `https://jup.ag/swap/${side === 'buy' ? `SOL-${mint}` : `${mint}-SOL`}`
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function tokenStatLine({ events, holders }: { events: number; holders: number }): string {
  return `Held at ${count(events, 'event', 'events')} · ${count(holders, 'holder', 'holders')}`
}

export function tokenRoomLine(holders: number, when: string): string {
  return `${count(holders, 'holder', 'holders')} · ${when}`
}

export const EVENTS_SHOWN = 5

export function seeAllEventsLabel(events: number): string {
  return `See all ${count(events, 'event', 'events')}`
}

/** Deduplicate rooms because a page refresh can move rooms between pages. */
export function eventRows<T extends { id: string }>(
  first: readonly T[],
  pages: readonly (readonly T[])[],
  open: boolean,
): T[] {
  if (!open) return first.slice(0, EVENTS_SHOWN)
  const seen = new Set<string>()
  return [first, ...pages].flat().filter((room) => !seen.has(room.id) && seen.add(room.id))
}
