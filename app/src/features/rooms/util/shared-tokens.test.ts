import assert from 'node:assert/strict'
import test from 'node:test'

import {
  sharedTokenChips,
  sharedTokenItems,
  sharedTokens,
  sharedTokensLabel,
  sharedWithMember,
} from './shared-tokens.ts'

const mine = (token: string, symbol: string, isStable = false) => ({ holdDays: null, isStable, symbol, token })

test('tokens on both sides match by mint, in the order of the card', () => {
  const own = [mine('m-jup', 'JUP'), mine('m-bonk', 'BONK'), mine('m-wif', 'WIF')]
  const theirs = [{ token: 'm-bonk', symbol: 'Bonk' }, { token: 'm-other', symbol: 'PYTH' }, { token: 'm-jup' }]
  assert.deepEqual(sharedTokens(own, theirs), ['BONK', 'JUP'])
})

test('a token the card hides cannot match, even with the same symbol', () => {
  assert.deepEqual(sharedTokens([mine('m-jup', 'JUP')], [{ symbol: 'JUP' }, { holdDays: 3 }]), [])
})

test('stablecoins never count', () => {
  assert.deepEqual(sharedTokens([mine('m-usdc', 'USDC', true)], [{ token: 'm-usdc', symbol: 'USDC' }]), [])
})

test('a mint listed twice counts once', () => {
  assert.deepEqual(sharedTokens([mine('m-jup', 'JUP')], [{ token: 'm-jup' }, { token: 'm-jup' }]), ['JUP'])
})

test('no holdings on either side gives no overlap', () => {
  assert.deepEqual(sharedTokens([], [{ token: 'm-jup' }]), [])
  assert.deepEqual(sharedTokens([mine('m-jup', 'JUP')], []), [])
})

test('3 chips show, the rest become the +N count', () => {
  assert.deepEqual(sharedTokenChips(['A', 'B', 'C']), { more: 0, shown: ['A', 'B', 'C'] })
  assert.deepEqual(sharedTokenChips(['A', 'B', 'C', 'D', 'E']), { more: 2, shown: ['A', 'B', 'C'] })
})

test('the label reads as a sentence', () => {
  assert.equal(sharedTokensLabel(['JUP']), 'You both hold JUP')
  assert.equal(sharedTokensLabel(['JUP', 'BONK']), 'You both hold JUP and BONK')
  assert.equal(sharedTokensLabel(['JUP', 'BONK', 'WIF']), 'You both hold JUP, BONK and WIF')
  assert.equal(sharedTokensLabel(['JUP', 'BONK', 'WIF', 'A', 'B']), 'You both hold JUP, BONK, WIF and 2 more')
})

test('shared items carry the logo of the member quote, or null without one', () => {
  const own = [mine('m-jup', 'JUP'), mine('m-bonk', 'BONK')]
  const theirs = [{ token: 'm-bonk' }, { token: 'm-jup' }, { token: 'm-jup' }]
  const quotes = [{ token: 'm-jup', imageUrl: 'https://img/jup.png' }]
  assert.deepEqual(sharedTokenItems(own, theirs, quotes), [
    { imageUrl: null, symbol: 'BONK' },
    { imageUrl: 'https://img/jup.png', symbol: 'JUP' },
  ])
})

test("the meeting shows what the viewer shares with that one member, with the viewer's logos", () => {
  const own = [mine('m-pengu', 'PENGU'), mine('m-fart', 'FARTCOIN')]
  const quotes = [{ imageUrl: 'pengu.png', token: 'm-pengu' }]
  const members = [
    { address: 'a', holdings: [{ token: 'm-fart' }] },
    { address: 'b', holdings: [{ token: 'm-pengu' }, { token: 'm-fart' }] },
  ]
  assert.deepEqual(sharedWithMember(own, quotes, members, 'b'), [
    { imageUrl: 'pengu.png', symbol: 'PENGU' },
    { imageUrl: null, symbol: 'FARTCOIN' },
  ])
  assert.deepEqual(sharedWithMember(own, quotes, members, 'gone'), [])
  assert.deepEqual(sharedWithMember(undefined, quotes, members, 'b'), [])
})
