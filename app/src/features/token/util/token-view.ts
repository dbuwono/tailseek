/** Wrapped SOL: the mint Jupiter swaps from, so there is nothing to buy it with here. */
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

// ponytail: a fixed list of the big Solana stablecoins. Take `isStable` from the endpoint if it ever sends one.
const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', // USDG
  '9zNQRsGLjNKwCUU5Gq5LR8beUCPzQMVMqKAi3SSZh54u', // FDUSD
])
const STABLE_SYMBOLS = new Set(['USDC', 'USDT', 'PYUSD', 'USDS', 'USDG', 'FDUSD', 'USDE', 'DAI', 'USD1'])

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** A token the Buy button makes sense for: a real mint, not SOL itself, and not a stablecoin (by mint, or by symbol for one the list misses). */
export function canBuy(mint: string, symbol: string | null): boolean {
  return (
    MINT.test(mint) &&
    mint !== SOL_MINT &&
    !STABLE_MINTS.has(mint) &&
    !STABLE_SYMBOLS.has((symbol ?? '').trim().toUpperCase())
  )
}

/** The Seeker Wallet, which Buy opens to swap in. */
export const SEEKER_WALLET = 'com.solanamobile.wallet'

/** The fallback for a phone without the Seeker Wallet; null for anything that is not a base58 mint. */
export function jupiterSwapUrl(mint: string, side: 'buy' | 'sell' = 'buy'): string | null {
  if (!MINT.test(mint)) return null
  return `https://jup.ag/swap/${side === 'buy' ? `SOL-${mint}` : `${mint}-SOL`}`
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The line under the price: "Held at 4 events · 16 holders". */
export function tokenStatLine({ events, holders }: { events: number; holders: number }): string {
  return `Held at ${count(events, 'event', 'events')} · ${count(holders, 'holder', 'holders')}`
}

/** The grey line of one event: "6 holders · 12 Nov". */
export function tokenRoomLine(holders: number, when: string): string {
  return `${count(holders, 'holder', 'holders')} · ${when}`
}

/** How many events the list shows before "See all". */
export const EVENTS_SHOWN = 5

/** The row that opens the whole list: "See all 12 events". */
export function seeAllEventsLabel(events: number): string {
  return `See all ${count(events, 'event', 'events')}`
}

/**
 * The events to show: the first 5 while the list is closed; open, the detail's own and then every loaded page. A room
 * that two pages both bring shows once.
 */
export function eventRows<T extends { id: string }>(
  first: readonly T[],
  pages: readonly (readonly T[])[],
  open: boolean,
): T[] {
  if (!open) return first.slice(0, EVENTS_SHOWN)
  const seen = new Set<string>()
  return [first, ...pages].flat().filter((room) => !seen.has(room.id) && seen.add(room.id))
}
