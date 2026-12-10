import assert from 'node:assert/strict'
import { test } from 'node:test'

import { openThreadPeer, pushPeer, pushRoute, showsBanner } from './push-data.ts'

const A = 'So11111111111111111111111111111111111111112'
const B = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

test('pushPeer reads a dm push and nothing else', () => {
  assert.equal(pushPeer({ t: 'dm', peer: A }), A)
  assert.equal(pushPeer({ t: 'other', peer: A }), null)
  assert.equal(pushPeer({ t: 'dm', peer: '../me/settings' }), null)
  assert.equal(pushPeer({ t: 'dm' }), null)
  assert.equal(pushPeer(undefined), null)
  assert.equal(pushPeer('dm'), null)
})

test('pushRoute opens the thread under Me', () => {
  assert.equal(pushRoute(A), `/me/dm/${A}`)
})

test('openThreadPeer finds the thread of any tab', () => {
  assert.equal(openThreadPeer(`/me/dm/${A}`), A)
  assert.equal(openThreadPeer(`/dm/${A}`), A)
  assert.equal(openThreadPeer('/me/messages'), null)
  assert.equal(openThreadPeer('/'), null)
})

test('showsBanner hides only the push for the open thread', () => {
  assert.equal(showsBanner({ t: 'dm', peer: A }, A), false)
  assert.equal(showsBanner({ t: 'dm', peer: A }, B), true)
  assert.equal(showsBanner({ t: 'dm', peer: A }, null), true)
  assert.equal(showsBanner({ foo: 1 }, A), true)
})
