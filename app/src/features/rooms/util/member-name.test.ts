import assert from 'node:assert/strict'
import test from 'node:test'

import { memberName } from './member-name.ts'

test('a .skr name wins', () => {
  assert.equal(memberName({ address: 'So11111111111111111111111111111111111111112', skrName: 'rara.skr' }), 'rara.skr')
})

test('an address is cut to 4 + 4 with the one ellipsis', () => {
  assert.equal(memberName({ address: 'So11111111111111111111111111111111111111112', skrName: null }), 'So11…1112')
})

test('a short address stays whole', () => {
  assert.equal(memberName({ address: 'abcd1234', skrName: null }), 'abcd1234')
})
