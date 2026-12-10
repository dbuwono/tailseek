import assert from 'node:assert/strict'
import { test } from 'node:test'

import { eventsLabel, topTokenLabel } from './top-token-label.ts'

const quote = (priceUsd: number | null, change24hPct: number | null) => ({
  change24hPct,
  imageUrl: null,
  priceUsd,
  symbol: 'JUP',
  token: 'mint',
})

test('the events label is singular for one event', () => {
  assert.equal(eventsLabel(1), '1 event')
  assert.equal(eventsLabel(5), '5 events')
  assert.equal(eventsLabel(0), '0 events')
})

test('the row label reads the symbol, the events, the price and the change', () => {
  assert.equal(
    topTokenLabel({ events: 5, quote: quote(1.23, 3.21), symbol: 'JUP' }),
    'JUP, held at 5 events, $1.23, up 3.2% in 24 hours',
  )
  assert.equal(
    topTokenLabel({ events: 1, quote: quote(1.23, -0.5), symbol: 'JUP' }),
    'JUP, held at 1 event, $1.23, down 0.5% in 24 hours',
  )
})

test('the row label leaves out what CoinGecko does not know', () => {
  assert.equal(topTokenLabel({ events: 2, quote: null, symbol: 'JUP' }), 'JUP, held at 2 events')
  assert.equal(topTokenLabel({ events: 2, quote: quote(2, null), symbol: 'JUP' }), 'JUP, held at 2 events, $2.00')
  assert.equal(
    topTokenLabel({ events: 2, quote: quote(null, 0.04), symbol: '' }),
    'Unknown token, held at 2 events, no change in 24 hours',
  )
})

test('the row label leaves out zero events, for a trending token no room holds', () => {
  assert.equal(topTokenLabel({ events: 0, quote: quote(2, null), symbol: 'WIF' }), 'WIF, $2.00')
})
