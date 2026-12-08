import type { Database } from 'bun:sqlite'
import type { PickerHolding } from '@tailseek/sdk'

import { iso } from '../http'
import type { Balance, CoinGecko } from './coingecko'

const PICKER_SIZE = 10
const CACHE_TTL_MS = 15 * 60_000

/** USDC, USDT and PYUSD on Solana. The picker shows them off and locked (spec C1). */
export const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
])

/** The top 10 holdings by USD value, without amounts or values. `holdDays` stays null until the trade scan (B4). */
export function pickerHoldings(balances: Balance[]): PickerHolding[] {
  return balances
    .toSorted((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, PICKER_SIZE)
    .map((balance) => ({
      token: balance.address,
      symbol: balance.symbol,
      holdDays: null,
      isStable: STABLE_MINTS.has(balance.address),
    }))
}

/**
 * The picker list of a wallet, cached 15 minutes in `token_cache`, with one Coingecko call in flight per wallet. Thus
 * a user who reloads, or many requests at once, cost one credit, and the cache holds no amount. A failed call is not
 * cached. Each write deletes the expired cache rows.
 */
export function createHoldingsReader({
  db,
  coingecko,
  now,
}: {
  db: Database
  coingecko: CoinGecko
  now: () => number
}) {
  const inflight = new Map<string, Promise<PickerHolding[]>>()

  async function fetchAndStore(owner: string, key: string): Promise<PickerHolding[]> {
    const holdings = pickerHoldings(await coingecko.walletBalances(owner))
    db.run('delete from token_cache where expires_at <= ?', [iso(now())])
    db.run(
      'insert into token_cache (key, data, expires_at) values (?, ?, ?) on conflict (key) do update set data = excluded.data, expires_at = excluded.expires_at',
      [key, JSON.stringify(holdings), iso(now() + CACHE_TTL_MS)],
    )
    return holdings
  }

  return (owner: string): Promise<PickerHolding[]> => {
    const key = `holdings:${owner}`
    const cached = db.query('select data from token_cache where key = ? and expires_at > ?').get(key, iso(now())) as {
      data: string
    } | null
    if (cached) return Promise.resolve(JSON.parse(cached.data))
    const running = inflight.get(owner) ?? fetchAndStore(owner, key).finally(() => inflight.delete(owner))
    inflight.set(owner, running)
    return running
  }
}
