import assert from 'node:assert/strict'
import test from 'node:test'

import { isTradableMint, payLink, SOL_MINT } from './trade.ts'

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

test('a real mint is tradable; SOL, a stablecoin and a non-address are not', () => {
  assert.equal(isTradableMint(JUP), true)
  assert.equal(isTradableMint(SOL_MINT), false)
  assert.equal(isTradableMint('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), false)
  assert.equal(isTradableMint('not a mint'), false)
  assert.equal(isTradableMint(`${JUP}0`), false)
})

test('the pay link encodes the https request URL so its query cannot clash with the solana: scheme', () => {
  const link = payLink('https://api.tailseek.test', 'buy', JUP, 100_000_000n)
  assert.equal(link.startsWith('solana:https%3A%2F%2F'), true)
  assert.equal(
    decodeURIComponent(link.slice('solana:'.length)),
    `https://api.tailseek.test/pay/swap?side=buy&mint=${JUP}&amount=100000000`,
  )
})
