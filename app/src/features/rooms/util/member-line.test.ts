import assert from 'node:assert/strict'
import test from 'node:test'

import { hereLine, memberLine, waveLine } from './member-line.ts'

const mine = [
  { holdDays: 3, isStable: false, symbol: 'JUP', token: 'jup' },
  { holdDays: 3, isStable: false, symbol: 'BONK', token: 'bonk' },
]
const jup = { symbol: 'JUP', tier: 'diamond', token: 'jup' } as const
const wif = { symbol: 'WIF', tier: 'tourist', token: 'wif' } as const

test('tokens in common win', () => {
  assert.equal(memberLine({ holdings: [jup, wif], preset: 'open' }, mine), '1 in common')
})

test('with nothing in common, or while your tokens load, the first tier shows', () => {
  assert.equal(memberLine({ holdings: [wif], preset: 'open' }, mine), 'Tourist on WIF')
  assert.equal(memberLine({ holdings: [jup], preset: 'open' }, undefined), 'Diamond on JUP')
})

test('a card that hides the tier shows its symbols, and one that hides those its kind', () => {
  assert.equal(
    memberLine({ holdings: [{ symbol: 'WIF' }, { symbol: 'JTO' }], preset: 'social' }, mine),
    'Holds WIF, JTO',
  )
  assert.equal(memberLine({ holdings: [{ holdDays: 2 }], preset: 'social' }, mine), 'Social card')
})

test('the wave line joins what there is', () => {
  assert.equal(waveLine({ holdings: [jup, wif], preset: 'open' }, mine), 'Holds JUP, WIF · 1 in common')
  assert.equal(waveLine({ holdings: [wif], preset: 'open' }, mine), 'Holds WIF')
  assert.equal(waveLine({ holdings: [], preset: 'open' }, mine), null)
})

test('the here line names two and counts the rest', () => {
  assert.equal(hereLine(['a']), 'a')
  assert.equal(hereLine(['a', 'b']), 'a and b')
  assert.equal(hereLine(['a', 'b', 'c']), 'a, b and 1 other')
  assert.equal(hereLine(['a', 'b', 'c', 'd']), 'a, b and 2 others')
})
