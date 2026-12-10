import type { PickerHolding } from '@tailseek/sdk'

import type { Cached } from './cache'
import type { Balance, CoinGecko } from './coingecko'

const PICKER_SIZE = 10
/** A balance worth less is dust, often an airdrop: it never reaches the picker, the card or the room. */
export const DUST_USD = 1
/** The time to live of the token list of a wallet: a token bought shows within 2 minutes, if CoinGecko indexed it. */
export const LIST_TTL_MS = 2 * 60_000

/** USDC, USDT and PYUSD on Solana. The picker shows them off and locked (spec C1); metrics skip them. */
export const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
])

/**
 * The top 10 balances by USD value: the tokens of the picker and of the metrics. Dust (under $1) and tokens without a
 * symbol are left out first, so spam airdrops do not fill the empty slots.
 */
export const topBalances = <T extends Pick<Balance, 'symbol' | 'valueUsd'>>(balances: T[]) =>
  balances
    .filter((balance) => balance.valueUsd >= DUST_USD && balance.symbol.trim() !== '')
    .toSorted((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, PICKER_SIZE)

/** The picker rows, without amounts or values, and with `holdDays` null: the reader adds it from the latest scan. */
export function pickerHoldings(balances: Pick<Balance, 'address' | 'symbol' | 'valueUsd'>[]): PickerHolding[] {
  return topBalances(balances).map((balance) => ({
    token: balance.address,
    symbol: balance.symbol,
    holdDays: null,
    isStable: STABLE_MINTS.has(balance.address),
  }))
}

/** The `token_cache` key of the picker list of a wallet. */
export const holdingsKey = (owner: string) => `holdings:${owner}`

/**
 * The picker balances of a wallet, cached 2 minutes. The cache holds no amount and no value: only the order, the
 * mint and the symbol. The caller adds `holdDays` from the latest scan, so the cache row never goes stale on it.
 */
export function createHoldingsReader({ cache, coingecko }: { cache: Cached; coingecko: CoinGecko }) {
  return (owner: string, holdDays?: ReadonlyMap<string, number | null>): Promise<PickerHolding[]> =>
    cache(holdingsKey(owner), LIST_TTL_MS, async () =>
      pickerHoldings((await coingecko.walletBalances(owner, true)).balances),
    ).then((rows) => rows.map((row) => ({ ...row, holdDays: holdDays?.get(row.token) ?? null })))
}
