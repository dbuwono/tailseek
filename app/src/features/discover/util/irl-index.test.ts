import assert from 'node:assert/strict'
import { test } from 'node:test'

import { indexPill, movementLabel, movementSpoken, totalsLine, weekChip } from './irl-index.ts'

test('the movement label is the places moved, NEW, or a dash', () => {
  assert.equal(movementLabel({ delta: 3, movement: 'up' }), '3')
  assert.equal(movementLabel({ delta: -1, movement: 'down' }), '1')
  assert.equal(movementLabel({ delta: 0, movement: 'new' }), 'NEW')
  assert.equal(movementLabel({ delta: 0, movement: 'same' }), '–')
})

test('the spoken movement names the direction', () => {
  assert.equal(movementSpoken({ delta: 3, movement: 'up' }), 'up 3')
  assert.equal(movementSpoken({ delta: -1, movement: 'down' }), 'down 1')
  assert.equal(movementSpoken({ delta: 0, movement: 'new' }), 'new this week')
  assert.equal(movementSpoken({ delta: 0, movement: 'same' }), 'no change')
})

test('the week chip names the week and the reset day', () => {
  assert.equal(weekChip(50), 'Week 50')
})

test('the totals leave out the people of a small week', () => {
  assert.equal(totalsLine({ events: 9, people: 214 }), '214 people · 9 events')
  assert.equal(totalsLine({ events: 1, people: 1 }), '1 person · 1 event')
  assert.equal(totalsLine({ events: 2, people: null }), '2 events')
})

test('the map pill names the first token', () => {
  assert.equal(indexPill('BONK'), 'IRL Index · BONK #1')
})
