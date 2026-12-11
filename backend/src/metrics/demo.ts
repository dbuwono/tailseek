import type { TokenMetrics, Tier } from '@tailseek/sdk'

import type { Sql } from '../db'
import type { WalletMetrics } from './engine'

const JUP = {
  token: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  symbol: 'JUP',
  categories: ['DeFi', 'Solana Ecosystem'],
}
const BONK = { token: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', categories: ['Meme'] }
const WIF = { token: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', categories: ['Meme'] }
const PYTH = { token: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', symbol: 'PYTH', categories: ['Oracle'] }
const POPCAT = { token: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', symbol: 'POPCAT', categories: ['Meme'] }
const JTO = { token: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', symbol: 'JTO', categories: ['Liquid Staking'] }
type Coin = typeof JUP

/** One fixed holding: the tier sets the other metrics, so a card reads the same as a real one of that tier. */
function held(coin: Coin, portfolioPct: number, tier: Tier): TokenMetrics {
  const long = tier === 'diamond' || tier === 'rock'
  return {
    token: coin.token,
    symbol: coin.symbol,
    portfolioPct,
    holdDays: { diamond: 240, rock: 90, paper: 6, tourist: 3 }[tier],
    drawdown: long ? 0.55 : null,
    vsEntry: { diamond: 3.2, rock: 1.4, paper: 0.7, tourist: 1.1 }[tier],
    dipBuyer: tier === 'diamond',
    neverSold: long,
    tier,
  }
}

function wallet(valueUsd: number, unrealizedPnlUsd: number, rows: [Coin, number, Tier][]): WalletMetrics {
  return {
    holdings: rows.map(([coin, pct, tier]) => held(coin, pct, tier)),
    dna: rows.map(([coin, pct]) => ({ token: coin.token, categories: coin.categories, weight: pct })),
    valueUsd,
    unrealizedPnlUsd,
  }
}

/**
 * The demo people and their fixed holdings. Sari, Ayu and Gilang hold no BONK, so the seeded rooms top different
 * tokens; tiers and DNA differ, so the Diamond and DNA quests and the room PnL have data.
 */
export const DEMO_WALLETS: Record<string, WalletMetrics> = {
  'kai.demo': wallet(4200, 1300, [
    [JUP, 50, 'diamond'],
    [BONK, 30, 'rock'],
    [PYTH, 20, 'rock'],
  ]),
  'mira.demo': wallet(1800, -240, [
    [BONK, 50, 'paper'],
    [WIF, 30, 'tourist'],
    [POPCAT, 20, 'tourist'],
  ]),
  'dewa.demo': wallet(9500, 2100, [
    [JTO, 45, 'diamond'],
    [BONK, 25, 'rock'],
    [JUP, 20, 'rock'],
    [POPCAT, 10, 'tourist'],
  ]),
  'sari.demo': wallet(2600, 400, [
    [POPCAT, 45, 'rock'],
    [WIF, 35, 'diamond'],
    [JUP, 20, 'paper'],
  ]),
  'budi.demo': wallet(700, -90, [
    [BONK, 70, 'tourist'],
    [WIF, 30, 'paper'],
  ]),
  'nara.demo': wallet(5300, 900, [
    [PYTH, 50, 'diamond'],
    [BONK, 30, 'rock'],
    [JTO, 20, 'tourist'],
  ]),
  'raka.demo': wallet(3100, 350, [
    [JUP, 40, 'rock'],
    [WIF, 35, 'paper'],
    [BONK, 25, 'tourist'],
  ]),
  'ayu.demo': wallet(6400, 1700, [
    [WIF, 45, 'diamond'],
    [POPCAT, 30, 'rock'],
    [JUP, 25, 'paper'],
  ]),
  'tara.demo': wallet(2200, -150, [
    [PYTH, 40, 'rock'],
    [JUP, 35, 'paper'],
    [BONK, 25, 'rock'],
  ]),
  'gilang.demo': wallet(8100, 1100, [
    [JTO, 60, 'rock'],
    [POPCAT, 40, 'tourist'],
  ]),
}

export const DEMO_NAMES = Object.keys(DEMO_WALLETS)
/** The demo crew draws only from BONK holders, so any 3 of them make a Shared Bag and the top-token quest. */
export const DEMO_CREW_NAMES = DEMO_NAMES.filter((name) =>
  DEMO_WALLETS[name]!.holdings.some((holding) => holding.token === BONK.token),
)

/** The fixed metrics of a demo profile, or null for any other address. */
export async function demoMetrics(q: Sql, address: string): Promise<WalletMetrics | null> {
  const [row] = await q<{ skr_name: string }[]>`select skr_name from profiles where address = ${address} and demo`
  return (row && DEMO_WALLETS[row.skr_name]) ?? null
}
