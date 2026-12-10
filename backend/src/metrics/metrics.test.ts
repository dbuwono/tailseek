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

test('a fresh buy of a 5-decimal token prices from the trade rows: PnL near the price change, never an airdrop', () => {
  // 1,280,000 BONK (raw 128,000,000,000 at 5 decimals) for 2.389504 USDC: 0.0000018668 USD per BONK. The PnL row
  // says 10x that, the raw amount read at 6 decimals. Today's price is 2% under the buy.
  const usdcBuy = [{ toAmount: 1_280_000, toPriceUsd: 0.0000018668 }]
  const solSplit = [
    { toAmount: 800_000, toPriceUsd: 0.000001867 },
    { toAmount: 480_000, toPriceUsd: 0.0000018665 },
  ]
  const pnl = { buyCount: 1, avgBuyUsd: 0.000018668 }
  const price = 0.0000018295
  expect(vsEntry(price, pnl.avgBuyUsd)).toBe(0.098)
  expect(vsEntry(price, entryUsd(usdcBuy, pnl, true))).toBe(0.98)
  expect(entryUsd(solSplit, pnl, true)).toBeCloseTo((800_000 * 0.000001867 + 480_000 * 0.0000018665) / 1_280_000, 15)
  expect(vsEntry(price, entryUsd(solSplit, pnl, true))).toBe(0.98)
  expect(vsEntry(price, entryUsd(usdcBuy, undefined, true))).toBe(0.98)
  expect(vsEntry(price, entryUsd(usdcBuy, { buyCount: 0, avgBuyUsd: null }, true))).toBe(0.98)
})

test('the entry price falls back to PnL for buys before the scan, a cut scan or unpriced rows; null without buys', () => {
  const buy = [{ toAmount: 10, toPriceUsd: 2 }]
  const pnl = { buyCount: 2, avgBuyUsd: 1.5 }
  expect(entryUsd(buy, pnl, true)).toBe(1.5)
  expect(entryUsd(buy, { buyCount: 1, avgBuyUsd: 1.5 }, false)).toBe(1.5)
  expect(entryUsd([{ toAmount: 10, toPriceUsd: 0 }], { buyCount: 1, avgBuyUsd: 1.5 }, true)).toBe(1.5)
  expect(entryUsd([], undefined, true)).toBeNull()
  expect(entryUsd([], { buyCount: 0, avgBuyUsd: null }, true)).toBeNull()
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
  expect(dipBuyer([daysAgo(1) + 3_600_000], closes)).toBe(true)
  expect(dipBuyer([daysAgo(2)], closes)).toBe(false)
  expect(dipBuyer([daysAgo(3)], closes)).toBe(false)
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
