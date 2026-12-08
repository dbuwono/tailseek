import { expect, test } from 'bun:test'

import {
  dipBuyer,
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

test('held days: a buy before the scan or an outflow first gives 365; no evidence gives 365, or null for SOL', () => {
  const base = { inflows: [daysAgo(40)], outflows: [], pnlBuys: 1, scanBuys: 1, native: false }
  expect(heldDays(base, now)).toBe(40)
  expect(heldDays({ ...base, pnlBuys: 2 }, now)).toBe(365)
  expect(heldDays({ ...base, outflows: [daysAgo(41)] }, now)).toBe(365)
  expect(heldDays({ ...base, outflows: [daysAgo(39)] }, now)).toBe(40)
  expect(heldDays({ ...base, inflows: [], pnlBuys: 0, scanBuys: 0 }, now)).toBe(365)
  expect(heldDays({ ...base, inflows: [], pnlBuys: 0, scanBuys: 0, native: true }, now)).toBeNull()
  expect(heldDays({ ...base, inflows: [], outflows: [daysAgo(5)], pnlBuys: 0, scanBuys: 0, native: true }, now)).toBe(
    365,
  )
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

test('narrative DNA weights by value, top 3', () => {
  const sample = [
    { token: 'a', categories: ['Meme'], valueUsd: 500 },
    { token: 'b', categories: ['Meme', 'AI'], valueUsd: 240 },
    { token: 'c', categories: ['AI'], valueUsd: 130 },
    { token: 'd', categories: ['DePIN'], valueUsd: 130 },
    { token: 'e', categories: [], valueUsd: 999 },
  ]
  expect(narrativeDna(sample)).toEqual([
    { category: 'Meme', pct: 62 },
    { category: 'AI', pct: 25 },
    { category: 'DePIN', pct: 13 },
  ])
  expect(narrativeDna([])).toEqual([])
})
