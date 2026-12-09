import type { Card } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import { BADGE_IDS } from '../../../../../packages/sdk/src/contract.ts'
import { badgeLabel, isEmptyCard, recordedLine, tierLabel } from './card-view.ts'
test('every badge has a readable name', () => {
  for (const id of BADGE_IDS) assert.ok(badgeLabel(id).length > 0 && badgeLabel(id) !== id)
  assert.equal(badgeLabel('shake-25'), '25 handshakes')
  assert.equal(tierLabel('diamond'), 'Diamond')
})

test('recorded line names the room and the date', () => {
  const line = recordedLine('Cafe', '2026-03-05T10:00:00.000Z')
  assert.ok(line.startsWith('Recorded at Cafe, ') && line.length > 'Recorded at Cafe, '.length)
  assert.equal(recordedLine('Cafe', 'nope'), 'Recorded at Cafe, nope')
})

test('empty card: only when settled and all lists empty', () => {
  const empty: Card = { badges: [], holdings: [], metricsStatus: 'ready', narrativeDna: [] }
  assert.equal(isEmptyCard(empty), true)
  assert.equal(isEmptyCard({ ...empty, metricsStatus: 'pending' }), false)
  assert.equal(isEmptyCard({ ...empty, narrativeDna: [{ category: 'AI', pct: 50 }] }), false)
  assert.equal(isEmptyCard({ ...empty, badges: [{ id: 'dip-buyer', earnedAt: '2026-01-01T00:00:00Z' }] }), false)
})
