import assert from 'node:assert/strict'
import test from 'node:test'

import { sameHandshake, seedHandshake, withHandshake } from './stored-handshakes.ts'

const h = { handshakeId: 'h1', signature: 'sig', status: 'waiting' as const }

test('seeds the stored handshake of this account and wave', () => {
  const stored = withHandshake(undefined, 'me', 'w1', h)
  assert.deepEqual(seedHandshake(stored, 'me', 'w1'), h)
})

test('nothing for another account, another wave, no address or junk', () => {
  const stored = withHandshake(undefined, 'me', 'w1', h)
  assert.equal(seedHandshake(stored, 'you', 'w1'), undefined)
  assert.equal(seedHandshake(stored, 'me', 'w2'), undefined)
  assert.equal(seedHandshake(stored, null, 'w1'), undefined)
  assert.equal(seedHandshake('junk', 'me', 'w1'), undefined)
  assert.equal(seedHandshake({ address: 'me', waves: { w1: 1 } }, 'me', 'w1'), undefined)
})

test('keeps other waves, replaces another account, drops on null', () => {
  const two = withHandshake(withHandshake(undefined, 'me', 'w1', h), 'me', 'w2', { ...h, status: 'complete' })
  assert.equal(seedHandshake(two, 'me', 'w1')?.status, 'waiting')
  assert.equal(seedHandshake(two, 'me', 'w2')?.status, 'complete')
  assert.equal(seedHandshake(withHandshake(two, 'you', 'w3', h), 'me', 'w1'), undefined)
  assert.equal(seedHandshake(withHandshake(two, 'me', 'w1', null), 'me', 'w1'), undefined)
})

test('same handshake: equal fields, or both nothing', () => {
  assert.equal(sameHandshake(h, { ...h }), true)
  assert.equal(sameHandshake(null, undefined), true)
  assert.equal(sameHandshake(h, { ...h, status: 'complete' }), false)
  assert.equal(sameHandshake(h, null), false)
})
