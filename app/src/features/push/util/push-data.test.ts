import assert from 'node:assert/strict'
import { test } from 'node:test'

import { openThreadPeer, pushPath, pushPeer, pushRoute, showsBanner } from './push-data.ts'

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

const ROOM = '0123456789abcdef0123456789abcdef'

test('pushPath routes dm, wave, accepted wave and handshake pushes', () => {
  assert.equal(pushPath({ t: 'dm', peer: A }), `/me/dm/${A}`)
  assert.equal(pushPath({ t: 'wave', roomId: ROOM, address: A }), `/me/room/${ROOM}?card=${A}`)
  assert.equal(pushPath({ t: 'wave_accepted', roomId: ROOM, address: A }), `/me/room/${ROOM}?card=${A}`)
  assert.equal(pushPath({ t: 'handshake', roomId: ROOM, address: A }), `/me/profile/${A}`)
})

test('pushPath rejects malformed social pushes', () => {
  assert.equal(pushPath({ t: 'wave', roomId: '../x', address: A }), null)
  assert.equal(pushPath({ t: 'wave', address: A }), null)
  assert.equal(pushPath({ t: 'handshake', roomId: ROOM, address: '../me' }), null)
  assert.equal(pushPath({ t: 'handshake', roomId: ROOM }), null)
  assert.equal(pushPath({ t: 'other', roomId: ROOM, address: A }), null)
  assert.equal(pushPath(undefined), null)
})
