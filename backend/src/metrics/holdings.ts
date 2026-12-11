import type { PickerHolding } from '@tailseek/sdk'

import type { Cached } from './cache'
import type { Balance, CoinGecko } from './coingecko'

const PICKER_SIZE = 10
/** A balance worth less is dust, often an airdrop: it never reaches the picker, the card or the room. */
export const DUST_USD = 1
export const LIST_TTL_MS = 2 * 60_000

/** Exclude stablecoins from room holdings and matching so common cash positions do not dominate. */
export const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
])

/** Filter dust and unnamed tokens first so spam airdrops cannot crowd the picker. */
export const topBalances = <T extends Pick<Balance, 'symbol' | 'valueUsd'>>(balances: T[]) =>
  balances
    .filter((balance) => balance.valueUsd >= DUST_USD && balance.symbol.trim() !== '')
    .toSorted((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, PICKER_SIZE)

/** Keep amounts and values out of picker rows because they are unnecessary to choose visibility. */
export function pickerHoldings(balances: Pick<Balance, 'address' | 'symbol' | 'valueUsd'>[]): PickerHolding[] {
  return topBalances(balances).map((balance) => ({
    token: balance.address,
    symbol: balance.symbol,
    holdDays: null,
    isStable: STABLE_MINTS.has(balance.address),
  }))
}

export const holdingsKey = (owner: string) => `holdings:${owner}`

/** Cache the token list without balances or values so the cache does not retain private position sizes. */
export function createHoldingsReader({ cache, coingecko }: { cache: Cached; coingecko: CoinGecko }) {
  return (owner: string, holdDays?: ReadonlyMap<string, number | null>): Promise<PickerHolding[]> =>
    cache(holdingsKey(owner), LIST_TTL_MS, async () =>
      pickerHoldings((await coingecko.walletBalances(owner, true)).balances),
    ).then((rows) => rows.map((row) => ({ ...row, holdDays: holdDays?.get(row.token) ?? null })))
}
