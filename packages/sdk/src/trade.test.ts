import assert from 'node:assert/strict'
import test from 'node:test'

import { isTradableMint, SOL_MINT } from './trade.ts'

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

test('a real mint is tradable; SOL, a stablecoin and a non-address are not', () => {
  assert.equal(isTradableMint(JUP), true)
  assert.equal(isTradableMint(SOL_MINT), false)
  assert.equal(isTradableMint('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), false)
  assert.equal(isTradableMint('not a mint'), false)
  assert.equal(isTradableMint(`${JUP}0`), false)
})
