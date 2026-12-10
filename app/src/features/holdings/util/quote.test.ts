import assert from 'node:assert/strict'
import test from 'node:test'

import { formatChange, formatPrice, quoteLabel, quoteTone, symbolsOf } from './quote.ts'

test('a price from 1 up has two decimals and thousands separators', () => {
  assert.equal(formatPrice(1.234), '$1.23')
  assert.equal(formatPrice(1234.5), '$1,234.50')
})

test('a price below 1 keeps three significant digits, without an exponent', () => {
  assert.equal(formatPrice(0.5), '$0.500')
  assert.equal(formatPrice(0.000012345), '$0.0000123')
  assert.equal(formatPrice(1.2e-9), '$0.00000000120')
  assert.equal(formatPrice(0), '$0')
})

test('a change has one decimal, a plus for a rise, and no sign at zero', () => {
  assert.equal(formatChange(3.21), '+3.2%')
  assert.equal(formatChange(-0.5), '-0.5%')
  assert.equal(formatChange(-0.04), '0.0%')
})

test('the label joins price and change, and drops what is unknown', () => {
  assert.equal(quoteLabel({ change24hPct: 3.2, priceUsd: 1.23 }), '$1.23 · +3.2%')
  assert.equal(quoteLabel({ change24hPct: null, priceUsd: 1.23 }), '$1.23')
  assert.equal(quoteLabel({ change24hPct: -2, priceUsd: null }), '-2.0%')
  assert.equal(quoteLabel({ change24hPct: null, priceUsd: null }), null)
})

test('the tone follows the change as it is shown', () => {
  assert.equal(quoteTone(3.2), 'green')
  assert.equal(quoteTone(-3.2), 'coral')
  assert.equal(quoteTone(-0.04), 'plain')
  assert.equal(quoteTone(null), 'plain')
})

test('mints map to symbols in their order, the card before the quotes, unknown mints left out', () => {
  const holdings = [{ symbol: 'JUP', token: 'm-jup' }, { symbol: 'HIDDEN' }]
  const quotes = [
    { symbol: 'jup', token: 'm-jup' },
    { symbol: 'BONK', token: 'm-bonk' },
  ]
  assert.deepEqual(symbolsOf(['m-bonk', 'm-none', 'm-jup'], holdings, quotes), ['BONK', 'JUP'])
})
