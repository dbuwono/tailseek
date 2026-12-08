import assert from 'node:assert/strict'
import test from 'node:test'

import { pickerHiddenTokens } from './picker-hidden-tokens.ts'

const h = (token: string, isStable = false) => ({ holdDays: null, isStable, symbol: token.toUpperCase(), token })
const holdings = [h('usdc', true), h('sol'), h('bonk'), h('wif')]

test('stablecoins are hidden even when they are not in the off set', () => {
  assert.deepEqual(pickerHiddenTokens(holdings, new Set(), []), ['usdc'])
})

test('tokens switched off are hidden, tokens left on are not', () => {
  const hidden = pickerHiddenTokens(holdings, new Set(['bonk']), [])
  assert.ok(hidden.includes('bonk'))
  assert.ok(!hidden.includes('sol') && !hidden.includes('wif'))
})

test('a previous token outside the list is kept, first', () => {
  assert.deepEqual(pickerHiddenTokens(holdings, new Set(['bonk']), ['gone']), ['gone', 'usdc', 'bonk'])
})

test('a previous token that is in the list and now on is not kept', () => {
  assert.deepEqual(pickerHiddenTokens(holdings, new Set(), ['sol']), ['usdc'])
})

test('no duplicates', () => {
  const hidden = pickerHiddenTokens(holdings, new Set(['usdc', 'bonk']), ['gone', 'gone'])
  assert.deepEqual(hidden, ['gone', 'usdc', 'bonk'])
})

test('an empty list keeps only the previous tokens', () => {
  assert.deepEqual(pickerHiddenTokens([], new Set(), ['a', 'b']), ['a', 'b'])
})
