import assert from 'node:assert/strict'
import test from 'node:test'

import { isRoomId, parseRoomLink, parseRoomUrl } from './parse-room-url.ts'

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

test('a link that opened the app gives its room id in both forms', () => {
  assert.equal(parseRoomLink('https://x.test/r/ab12', 'https://x.test'), 'ab12')
  assert.equal(parseRoomLink('tailseek://r/ab12', 'https://x.test'), 'ab12')
  assert.equal(parseRoomLink('tailseek://room/ab12', 'https://x.test'), null)
  assert.equal(parseRoomLink('https://evil.test/r/ab12', 'https://x.test'), null)
})

test('only 32 lowercase hex characters are a room id', () => {
  assert.equal(isRoomId('0123456789abcdef0123456789abcdef'), true)
  assert.equal(isRoomId('0123456789abcdef0123456789abcde'), false)
  assert.equal(isRoomId('0123456789ABCDEF0123456789ABCDEF'), false)
})
