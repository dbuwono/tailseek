import { expect, test } from 'bun:test'

import {
  dipBuyer,
  entryUsd,
  heldDays,
  drawdownSurvived,
  holdDays,
  narrativeDna,
  neverSold,
  panicSold,
  portfolioPct,
  tier,
  unrealizedUsd,
  vsEntry,
} from './metrics'

const DAY = 86_400_000
const now = Date.UTC(2026, 11, 8, 12)
const daysAgo = (days: number) => now - days * DAY

/** One candle per day, oldest first, ending today, from the given closes. */
const candles = (closes: number[]) =>
  closes.map((close, i) => ({ at: Date.UTC(2026, 11, 8) - (closes.length - 1 - i) * DAY, close }))

test('hold_days caps at 365', () => expect(holdDays([daysAgo(412)], now)).toBe(365))

test('hold_days counts whole days from the earliest acquisition; none gives null', () => {
  expect(holdDays([daysAgo(3), daysAgo(40.5), daysAgo(10)], now)).toBe(40)
  expect(holdDays([], now)).toBeNull()
})

test('held days: evidence of a buy before the scan gives 365; no evidence gives null', () => {
  const base = { inflows: [daysAgo(40)], outflows: [], pnlBuys: 1, scanBuys: 1 }
  expect(heldDays(base, now)).toBe(40)
  expect(heldDays({ ...base, pnlBuys: 2 }, now)).toBe(365)
  expect(heldDays({ ...base, outflows: [daysAgo(41)] }, now)).toBe(365)
  expect(heldDays({ ...base, outflows: [daysAgo(39)] }, now)).toBe(40)
  expect(heldDays({ ...base, inflows: [], outflows: [daysAgo(5)], pnlBuys: 0, scanBuys: 0 }, now)).toBe(365)
  expect(heldDays({ ...base, inflows: [], pnlBuys: 0, scanBuys: 0 }, now)).toBeNull()
})

test('held days of native SOL start at its earliest row: its transfers in are not listed', () => {
  const swaps = { inflows: [daysAgo(10)], outflows: [daysAgo(90), daysAgo(30)], pnlBuys: 0, scanBuys: 1 }
  expect(heldDays({ ...swaps, native: true }, now)).toBe(90)
  expect(heldDays({ ...swaps, native: true, pnlBuys: 2 }, now)).toBe(365)
  expect(heldDays({ ...swaps, native: true, inflows: [], outflows: [] }, now)).toBeNull()
  expect(heldDays(swaps, now)).toBe(365)
})

test('held days of a truncated scan are unknown, even with evidence of an older buy', () => {
  const base = { inflows: [daysAgo(40)], outflows: [daysAgo(41)], pnlBuys: 2, scanBuys: 1, truncated: true }
  expect(heldDays(base, now)).toBeNull()
  expect(heldDays({ ...base, native: true }, now)).toBeNull()
})

test('hold days read a scan larger than the argument limit of a call', () => {
  const inflows = Array.from({ length: 1_000_000 }, (_, i) => daysAgo(i % 50))
  expect(heldDays({ inflows, outflows: inflows, pnlBuys: 0, scanBuys: 0 }, now)).toBe(49)
})

test('tiers', () => {
  expect(tier({ holdDays: 180, drawdown: 0.5, neverSold: true, paper: false, buyCount: 1 })).toBe('diamond')
  expect(tier({ holdDays: 179, drawdown: 0.9, neverSold: true, paper: false, buyCount: 1 })).toBe('rock')
  expect(tier({ holdDays: 29, drawdown: 0, neverSold: true, paper: false, buyCount: 1 })).toBe('tourist')
  expect(tier({ holdDays: 400, drawdown: 0.6, neverSold: false, paper: true, buyCount: 1 })).toBe('paper')
  expect(tier({ holdDays: 30, drawdown: null, neverSold: false, paper: false, buyCount: 0 })).toBe('rock')
})

test('tiers without the trade scan use the reduced set', () => {
  expect(tier({ holdDays: null, drawdown: null, neverSold: true, paper: false, buyCount: 3 })).toBe('diamond')
  expect(tier({ holdDays: null, drawdown: null, neverSold: true, paper: false, buyCount: 2 })).toBe('rock')
  expect(tier({ holdDays: null, drawdown: null, neverSold: false, paper: true, buyCount: 5 })).toBe('paper')
})

test('vs_entry is null without buys', () => {
  expect(vsEntry(2, null)).toBeNull()
  expect(vsEntry(2, 0)).toBeNull()
  expect(vsEntry(3, 1.5)).toBe(2)
})

// A real BONK buy (5 decimals) for SAROS through a thin pool: CoinGecko valued it at 10x the market, in the trade row
// and in PnL alike. The market close that day was 0.00000187 USD per BONK, so the real cost was about $0.80, not $8.09.
const BONK_BUY_AT = Date.parse('2026-12-10T18:10:05Z')
const sarosBuy = { at: BONK_BUY_AT, toAmount: 427_238.07141, toPriceUsd: 0.0000189247 }
const bonkPnl = { buyCount: 1, avgBuyUsd: 0.0000189247 }
const bonkCloses = Array.from({ length: 11 }, (_, i) => ({ at: Date.UTC(2026, 11, 1 + i), close: 0.00000187 }))
const bonk = { buys: [sarosBuy], pnl: bonkPnl, complete: true, candles: bonkCloses, inflows: [BONK_BUY_AT] }

test('a buy priced 10x off the market takes the daily close: vs_entry about 1, not 0.1, and never an airdrop', () => {
  expect(vsEntry(0.00000187, bonkPnl.avgBuyUsd)).toBe(0.099)
  expect(entryUsd(bonk)).toBeCloseTo(0.00000187, 15)
  expect(vsEntry(0.00000187, entryUsd(bonk))).toBe(1)
  expect(vsEntry(0.00000187, entryUsd({ ...bonk, pnl: undefined }))).toBe(1)
  expect(entryUsd({ ...bonk, buys: [{ ...sarosBuy, toPriceUsd: 0.000000187 }] })).toBeCloseTo(0.00000187, 15)
})

test('a PnL average 10x off every close since the first inflow takes the close of the first buy day', () => {
  expect(entryUsd({ ...bonk, pnl: { ...bonkPnl, buyCount: 2 } })).toBe(0.00000187)
  expect(entryUsd({ ...bonk, complete: false })).toBe(0.00000187)
  expect(entryUsd({ ...bonk, buys: [], complete: false })).toBe(0.00000187)
  const pumped = [...bonkCloses, { at: Date.UTC(2026, 11, 12), close: 0.00001 }]
  expect(entryUsd({ ...bonk, complete: false, candles: pumped })).toBe(0.0000189247)
})

test('a trade or PnL price within 2x of the close stays as CoinGecko gave it', () => {
  const sane = { ...sarosBuy, toPriceUsd: 0.0000019 }
  expect(entryUsd({ ...bonk, buys: [sane] })).toBeCloseTo(0.0000019, 15)
  expect(entryUsd({ ...bonk, buys: [sane, { ...sane, toAmount: 1_000, toPriceUsd: 0.0000036 }] })).toBeCloseTo(
    (427_238.07141 * 0.0000019 + 1_000 * 0.0000036) / 428_238.07141,
    15,
  )
  expect(entryUsd({ ...bonk, pnl: { buyCount: 2, avgBuyUsd: 0.0000019 } })).toBe(0.0000019)
})

test('the unrealized PnL comes from the sanitized entry: about 0 for the SAROS buy of BONK, not -10.94 USD', () => {
  // 1.20 USD of BONK at 0.00000187: 641,711.23 tokens. At the off-market 0.0000189247 they cost 12.144 USD.
  expect(unrealizedUsd(1.2, 0.00000187, 0.0000189247)).toBeCloseTo(1.2 - 1.2 * (0.0000189247 / 0.00000187), 12)
  expect(unrealizedUsd(1.2, 0.00000187, 0.0000189247)).toBeCloseTo(-10.944, 3)
  expect(unrealizedUsd(1.2, 0.00000187, entryUsd(bonk))).toBeCloseTo(0, 12)
  expect(unrealizedUsd(1.2, 0.0000019, 0.00000187)).toBeCloseTo(1.2 * (1 - 1 / (0.0000019 / 0.00000187)), 12)
  expect(unrealizedUsd(1.2, 0.00000187, null)).toBeNull()
})

test('without a candle for the buy day, the CoinGecko price stays', () => {
  expect(entryUsd({ ...bonk, candles: [] })).toBeCloseTo(0.0000189247, 15)
  expect(entryUsd({ ...bonk, candles: bonkCloses.slice(0, 9) })).toBeCloseTo(0.0000189247, 15)
  expect(entryUsd({ ...bonk, complete: false, candles: [] })).toBe(0.0000189247)
  expect(entryUsd({ ...bonk, complete: false, inflows: [] })).toBe(0.0000189247)
})

test('the entry price falls back to PnL for buys before the scan, a cut scan or unpriced rows; null without buys', () => {
  const plain = { candles: [], inflows: [], complete: true }
  const buys = [{ at: 0, toAmount: 10, toPriceUsd: 2 }]
  expect(entryUsd({ ...plain, buys, pnl: { buyCount: 2, avgBuyUsd: 1.5 } })).toBe(1.5)
  expect(entryUsd({ ...plain, buys, pnl: { buyCount: 1, avgBuyUsd: 1.5 }, complete: false })).toBe(1.5)
  expect(entryUsd({ ...plain, buys: [{ ...buys[0]!, toPriceUsd: 0 }], pnl: { buyCount: 1, avgBuyUsd: 1.5 } })).toBe(1.5)
  expect(entryUsd({ ...plain, buys: [], pnl: undefined })).toBeNull()
  expect(entryUsd({ ...plain, buys: [], pnl: { buyCount: 0, avgBuyUsd: null } })).toBeNull()
})

test('portfolio_pct is a percent with one decimal; an empty wallet gives 0', () => {
  expect(portfolioPct(1, 3)).toBe(33.3)
  expect(portfolioPct(5, 0)).toBe(0)
})

test('never_sold needs one buy and no sell', () => {
  expect(neverSold({ buyCount: 12, sellCount: 0 })).toBe(true)
  expect(neverSold({ buyCount: 0, sellCount: 0 })).toBe(false)
  expect(neverSold({ buyCount: 3, sellCount: 1 })).toBe(false)
  expect(neverSold(undefined)).toBe(false)
})

test('drawdown: the largest peak-to-trough drop of the daily close since the first acquisition', () => {
  const closes = candles([10, 8, 2, 5, 1, 4])
  expect(drawdownSurvived(closes, daysAgo(5))).toBe(0.9)
  expect(drawdownSurvived(closes, daysAgo(2))).toBe(0.8)
  expect(drawdownSurvived([], daysAgo(5))).toBeNull()
  expect(drawdownSurvived(closes, daysAgo(8))).toBeNull()
  expect(drawdownSurvived(closes, daysAgo(7))).toBe(0.9)
})

test('dip buyer: a buy on a day that closed at least 30% under the high of the 30 days before', () => {
  const closes = candles([10, 9, 7, 8])
  expect(dipBuyer([daysAgo(1) + 3_600_000], closes, now)).toBe(true)
  expect(dipBuyer([daysAgo(2)], closes, now)).toBe(false)
  expect(dipBuyer([daysAgo(3)], closes, now)).toBe(false)
})

test('dip buyer: a buy today never counts, the day has no close yet', () => {
  const closes = candles([10, 10, 10, 6])
  expect(dipBuyer([now - 3_600_000], closes, now)).toBe(false)
  expect(dipBuyer([daysAgo(0.2)], closes, now)).toBe(false)
})

test('narrative DNA maps raw categories to a short list and sums to 100 with Other', () => {
  const dna = narrativeDna([
    { token: 'a', categories: ['Donald Trump', 'Charms Character', 'Solana Ecosystem'], weight: 40 },
    { token: 'b', categories: ['Smart Contract Platform', 'Layer 1 (L1)'], weight: 30 },
    { token: 'c', categories: ['Zebra Things'], weight: 20 },
    { token: 'd', categories: ['Gaming'], weight: 5 },
    { token: 'e', categories: ['Stablecoins'], weight: 3 },
    { token: 'f', categories: ['NFT'], weight: 2 },
  ])
  expect(dna.map((s) => s.category)).toEqual(['Meme', 'Layer 1', 'Gaming', 'Other'])
  expect(dna[0]).toEqual({ category: 'Meme', pct: 40 })
  expect(dna.reduce((sum, s) => sum + s.pct, 0)).toBe(100)
})

test('panic sell: a sell within 7 days after a close 20% or more under the 30-day high', () => {
  const closes = candles([10, 7.9, 9, 9, 9, 9, 9, 9, 9, 9, 9])
  expect(panicSold([daysAgo(3)], closes)).toBe(true)
  expect(panicSold([daysAgo(1)], closes)).toBe(false)
  expect(panicSold([daysAgo(10)], closes)).toBe(false)
})

test('narrative DNA weights by the share of the wallet, top 3', () => {
  const sample = [
    { token: 'a', categories: ['Meme'], weight: 50 },
    { token: 'b', categories: ['Meme', 'AI'], weight: 24 },
    { token: 'c', categories: ['AI'], weight: 13 },
    { token: 'd', categories: ['DePIN'], weight: 13 },
    { token: 'e', categories: [], weight: 99.9 },
  ]
  expect(narrativeDna(sample)).toEqual([
    { category: 'Meme', pct: 62 },
    { category: 'AI', pct: 25 },
    { category: 'DePIN', pct: 13 },
  ])
  expect(narrativeDna([])).toEqual([])
})
