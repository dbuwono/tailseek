import type { PickerHolding } from '@tailseek/sdk'

import type { Balance } from './coingecko'

const PICKER_SIZE = 10

/** USDC, USDT and PYUSD on Solana. The picker shows them off and locked (spec C1). */
const STABLE_MINTS = new Set([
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
