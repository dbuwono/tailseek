import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  buyBlock,
  buyChips,
  countUnits,
  maxBuyUsd,
  minOut,
  formatSol,
  formatUnits,
  impactBlock,
  impactLine,
  parseUsd,
  percentOf,
  sellBlock,
  usdToLamports,
} from './trade-math.ts'

test('typed dollars parse; empty, zero and junk do not', () => {
  assert.equal(parseUsd('25'), 25)
  assert.equal(parseUsd('$1,000.5'), 1000.5)
  for (const text of ['', ' ', '0', '-3', 'abc', '1.2.3']) assert.equal(parseUsd(text), null)
})

test('dollars turn into lamports rounded down', () => {
  assert.equal(usdToLamports(25, 183.8), 136017410n)
  assert.equal(usdToLamports(25, 0), 0n)
  assert.equal(usdToLamports(25, Number.NaN), 0n)
})

test('percent of a held amount never exceeds it', () => {
  assert.equal(percentOf(24_800_001n, 100), 24_800_001n)
  assert.equal(percentOf(24_800_001n, 25), 6_200_000n)
  assert.equal(percentOf(3n, 50), 1n)
})

test('amounts format with fewer decimals as they grow, never rounded up', () => {
  assert.equal(formatUnits(128_999_999n, 6), '128.99')
  assert.equal(formatUnits(1_234_567_890_000n, 6), '1,234,567')
  assert.equal(formatUnits(123n, 6), '0.000123')
  assert.equal(formatUnits(0n, 6), '0')
  assert.equal(formatSol(136_017_410n), '0.136')
  assert.equal(formatSol(840_000_000n), '0.84')
  assert.equal(formatUnits(5n, 0), '5')
})

test('a buy needs the amount in bounds and SOL left for fees', () => {
  assert.equal(buyBlock(null, 10n ** 9n), 'Enter an amount')
  assert.equal(buyBlock(999_999n, 10n ** 9n), 'Amount too small')
  assert.equal(buyBlock(10_000_000_001n, 10n ** 12n), 'Max 10 SOL per trade')
  assert.equal(buyBlock(840_000_000n, 840_000_000n), 'Not enough SOL')
  assert.equal(buyBlock(830_000_000n, 840_000_000n), null)
})

test('a sell needs something to sell and SOL for the fee', () => {
  assert.equal(sellBlock(0n, 10n ** 9n), 'Nothing to sell')
  assert.equal(sellBlock(5n, 2_999_999n), 'Not enough SOL for fees')
  assert.equal(sellBlock(5n, 3_000_000n), null)
})

test('price impact shows only above 1 %', () => {
  assert.equal(impactLine(0.4), null)
  assert.equal(impactLine(2.46), 'Price impact 2.5%')
})

test('a price impact above 5 % disables the trade with the server reason', () => {
  assert.equal(impactBlock(4.9), null)
  assert.equal(impactBlock(5), null)
  assert.equal(impactBlock(5.1), 'Price impact is too high for this amount. Try less.')
})

test('buy chips are the largest presets the wallet can pay, then Max; a wallet below the minimum gets none', () => {
  // 0.0556 SOL at $58: 0.0456 SOL spendable after the reserve
  assert.equal(maxBuyUsd(55_600_000n, 58), 2.64)
  assert.deepEqual(buyChips(2.64), [
    { label: '$1', usd: 1 },
    { label: 'Max', usd: 2.64 },
  ])
  assert.deepEqual(
    buyChips(400).map((chip) => chip.label),
    ['$25', '$50', '$100', 'Max'],
  )
  assert.equal(maxBuyUsd(10_500_000n, 58), 0)
  assert.deepEqual(buyChips(0), [])
})

test('Max never passes the per-trade cap', () => {
  assert.equal(maxBuyUsd(100_000_000_000n, 100), 1000)
})

test('a counting amount keeps the decimals of its final figure and ends on it', () => {
  assert.equal(countUnits(1_234_560_000n, 6, 1), '1,234')
  assert.equal(countUnits(1_234_560_000n, 6, 0.5), '617')
  assert.equal(countUnits(128_950_000n, 6, 0), '0.00')
  assert.equal(countUnits(128_950_000n, 6, 0.5), '64.47')
  assert.equal(countUnits(128_950_000n, 6, 1), '128.95')
  assert.equal(countUnits(12_300_000n, 9, 0.5, 4), '0.0061')
  assert.equal(countUnits(12_300_000n, 9, 1, 4), '0.0123')
  assert.equal(countUnits(100n, 0, 2), '100')
})

test('the swap may quote at most 1 % under the shown amount', () => {
  assert.equal(minOut(30_000_000n), 29_700_000n)
  assert.equal(minOut(99n), 99n)
})
