import assert from 'node:assert/strict'
import { test } from 'node:test'

import { holdersLine, holdsToken, radarCoins, tokenFilters } from './radar-tokens.ts'

const own = new Map([
  ['m-bonk', 'BONK'],
  ['m-jup', 'JUP'],
  ['m-skr', 'SKR'],
])
const card = (...tokens: string[]) => tokens.map((t) => ({ symbol: t.slice(2).toUpperCase(), token: t }))

test('an inner face shows up to 2 tokens you both hold, in card order, and how many more', () => {
  const holdings = card('m-wif', 'm-skr', 'm-bonk', 'm-jup')
  assert.deepEqual(radarCoins(own, holdings, 'best'), {
    coins: [
      { mint: 'm-skr', symbol: 'SKR' },
      { mint: 'm-bonk', symbol: 'BONK' },
    ],
    more: 1,
  })
  assert.deepEqual(radarCoins(own, card('m-wif'), 'some'), { coins: [], more: 0 })
})

test('an outer face shows one coin: a shared token, else the first one its card shows', () => {
  assert.deepEqual(radarCoins(own, card('m-wif', 'm-jup'), 'room').coins, [{ mint: 'm-jup', symbol: 'JUP' }])
  assert.deepEqual(radarCoins(own, card('m-wif', 'm-pyth'), 'room').coins, [{ mint: 'm-wif', symbol: 'WIF' }])
})

test('a token the card hides has no mint and never shows', () => {
  assert.deepEqual(radarCoins(own, [{ symbol: 'BONK' }, { holdDays: 3 }], 'room'), { coins: [], more: 0 })
  assert.deepEqual(tokenFilters([{ holdings: [{ symbol: 'BONK' }] }]), [])
})

test('the chips count each person once per token, most held first, then by ticker', () => {
  const members = [
    { holdings: card('m-bonk', 'm-jup') },
    { holdings: card('m-skr', 'm-bonk') },
    { holdings: [...card('m-skr'), ...card('m-skr')] },
  ]
  assert.deepEqual(
    tokenFilters(members).map((t) => [t.symbol, t.holders]),
    [
      ['BONK', 2],
      ['SKR', 2],
      ['JUP', 1],
    ],
  )
})

test('holders and the caption', () => {
  assert.equal(holdsToken(card('m-bonk'), 'm-bonk'), true)
  assert.equal(holdsToken(card('m-jup'), 'm-bonk'), false)
  assert.equal(holdersLine(4, 'BONK'), '4 here hold BONK')
  assert.equal(holdersLine(1, 'JUP'), '1 here holds JUP')
})
