import assert from 'node:assert/strict'
import test from 'node:test'

import { canAddDemoCrew } from './demo-crew.ts'

const ok = { added: false, hosted: true, members: [{ demo: false }], on: true, status: 'open' }

test('the host of an open room with no crew can add one', () => {
  assert.equal(canAddDemoCrew(ok), true)
  assert.equal(canAddDemoCrew({ ...ok, members: [] }), true)
})

test('each missing condition hides the row', () => {
  assert.equal(canAddDemoCrew({ ...ok, hosted: false }), false)
  assert.equal(canAddDemoCrew({ ...ok, on: false }), false)
  assert.equal(canAddDemoCrew({ ...ok, added: true }), false)
  assert.equal(canAddDemoCrew({ ...ok, members: [{ demo: false }, { demo: true }] }), false)
  assert.equal(canAddDemoCrew({ ...ok, status: 'connecting' }), false)
  assert.equal(canAddDemoCrew({ ...ok, status: 'closed' }), false)
})
