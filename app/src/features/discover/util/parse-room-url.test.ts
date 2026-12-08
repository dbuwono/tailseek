import assert from 'node:assert/strict'
import test from 'node:test'

import { parseRoomUrl } from './parse-room-url.ts'

test('a room link on this host gives the id', () => {
  assert.equal(parseRoomUrl('https://x.test/r/ab12', 'https://x.test'), 'ab12')
})

test('another host gives null', () => {
  assert.equal(parseRoomUrl('https://evil.test/r/ab12', 'https://x.test'), null)
})

test('a link that is not a room, or not a URL, gives null', () => {
  assert.equal(parseRoomUrl('https://x.test/about', 'https://x.test'), null)
  assert.equal(parseRoomUrl('nonsense', 'https://x.test'), null)
})
