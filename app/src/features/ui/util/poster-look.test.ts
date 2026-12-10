import assert from 'node:assert/strict'
import { test } from 'node:test'

import { roomTitle } from './poster-look.ts'

test('a demo room drops the seed prefix, a real room keeps its name', () => {
  assert.equal(roomTitle({ demo: true, name: 'DEMO · Solana Builders Breakfast' }), 'Solana Builders Breakfast')
  assert.equal(roomTitle({ name: 'Demo · Night' }), 'Demo · Night')
})
