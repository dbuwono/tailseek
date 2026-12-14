import type { TokenMetrics, Tier } from '@tailseek/sdk'

import type { Sql } from '../db'
import type { WalletMetrics } from './engine'

const TRUMP = {
  token: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN',
  symbol: 'TRUMP',
  categories: ['Meme', 'PolitiFi'],
}
const PENGU = { token: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv', symbol: 'PENGU', categories: ['Meme'] }
const FARTCOIN = {
  token: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
  symbol: 'FARTCOIN',
  categories: ['Meme', 'AI Meme'],
}
const PIPPIN = {
  token: 'Dfh5DzRgSvvCFDoYc2ciTkMrbDfRKybA4SoFbPmApump',
  symbol: 'PIPPIN',
  categories: ['Meme', 'AI Agents'],
}
const USELESS = { token: 'Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk', symbol: 'USELESS', categories: ['Meme'] }
const BIRB = { token: 'G7vQWurMkMMm2dU3iZpXYFTHT9Biio4F4gZCrwFpKNwG', symbol: 'BIRB', categories: ['Meme', 'NFT'] }
type Coin = typeof TRUMP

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

/** Vary demo holdings so seeded rooms can show different leaders and quests. */
export const DEMO_WALLETS: Record<string, WalletMetrics> = {
  'kai.demo': wallet(4200, 1300, [
    [TRUMP, 50, 'diamond'],
    [PENGU, 30, 'rock'],
    [PIPPIN, 20, 'rock'],
  ]),
  'mira.demo': wallet(1800, -240, [
    [PENGU, 50, 'paper'],
    [FARTCOIN, 30, 'tourist'],
    [USELESS, 20, 'tourist'],
  ]),
  'leo.demo': wallet(9500, 2100, [
    [BIRB, 45, 'diamond'],
    [PENGU, 25, 'rock'],
    [TRUMP, 20, 'rock'],
    [USELESS, 10, 'tourist'],
  ]),
  'zoe.demo': wallet(2600, 400, [
    [USELESS, 45, 'rock'],
    [FARTCOIN, 35, 'diamond'],
    [TRUMP, 20, 'paper'],
  ]),
  'sam.demo': wallet(700, -90, [
    [PENGU, 70, 'tourist'],
    [FARTCOIN, 30, 'paper'],
  ]),
  'nara.demo': wallet(5300, 900, [
    [PIPPIN, 50, 'diamond'],
    [PENGU, 30, 'rock'],
    [BIRB, 20, 'tourist'],
  ]),
  'ravi.demo': wallet(3100, 350, [
    [TRUMP, 40, 'rock'],
    [FARTCOIN, 35, 'paper'],
    [PENGU, 25, 'tourist'],
  ]),
  'hana.demo': wallet(6400, 1700, [
    [FARTCOIN, 45, 'diamond'],
    [USELESS, 30, 'rock'],
    [TRUMP, 25, 'paper'],
  ]),
  'tara.demo': wallet(2200, -150, [
    [PIPPIN, 40, 'rock'],
    [TRUMP, 35, 'paper'],
    [PENGU, 25, 'rock'],
  ]),
  'omar.demo': wallet(8100, 1100, [
    [BIRB, 60, 'rock'],
    [USELESS, 40, 'tourist'],
  ]),
}

export const DEMO_NAMES = Object.keys(DEMO_WALLETS)
/** Use PENGU holders so any crew can demonstrate the Shared Bag. */
export const DEMO_CREW_NAMES = DEMO_NAMES.filter((name) =>
  DEMO_WALLETS[name]!.holdings.some((holding) => holding.token === PENGU.token),
)

export async function demoMetrics(q: Sql, address: string): Promise<WalletMetrics | null> {
  const [row] = await q<{ skr_name: string }[]>`select skr_name from profiles where address = ${address} and demo`
  return (row && DEMO_WALLETS[row.skr_name]) ?? null
}
