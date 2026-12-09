import type { Quest } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import { applyQuest, earnedOnce, earnedToast, isDone, seedDone } from './quests.ts'

const quest = (id: Quest['id'], progress: number): Quest => ({
  badge: 'five-hands',
  id,
  progress,
  target: 5,
  title: id,
})

test('applyQuest changes only the named quest', () => {
  const list = [quest('five-hands', 1), quest('top-token', 0)]
  const next = applyQuest(list, 'five-hands', 3)
  assert.equal(next[0]?.progress, 3)
  assert.equal(next[1]?.progress, 0)
  assert.equal(list[0]?.progress, 1)
})

test('applyQuest leaves the list alone for an unknown quest', () => {
  assert.deepEqual(applyQuest([quest('top-token', 1)], 'five-hands', 4), [quest('top-token', 1)])
})

test('isDone at and above the target', () => {
  assert.equal(isDone({ progress: 4, target: 5 }), false)
  assert.equal(isDone({ progress: 5, target: 5 }), true)
})

test('earnedOnce fires once per room and quest', () => {
  const seen = new Set<string>()
  const q = quest('five-hands', 4)
  assert.equal(earnedOnce(seen, 'r1', q, 4), false)
  assert.equal(earnedOnce(seen, 'r1', q, 5), true)
  assert.equal(earnedOnce(seen, 'r1', q, 5), false)
  assert.equal(earnedOnce(seen, 'r2', q, 5), true)
  assert.equal(earnedOnce(seen, 'r1', undefined, 5), false)
})

test('seedDone blocks a toast for quests already done', () => {
  const seen = new Set<string>()
  seedDone(seen, 'r1', [quest('five-hands', 5), quest('top-token', 1)])
  assert.equal(earnedOnce(seen, 'r1', quest('five-hands', 5), 5), false)
  assert.equal(earnedOnce(seen, 'r1', quest('top-token', 1), 5), true)
})

test('earnedToast names the badges once', () => {
  assert.deepEqual(earnedToast(['A']), { text: 'A', title: 'BADGE' })
  assert.deepEqual(earnedToast(['A', 'B']), { text: 'A, B', title: 'BADGES' })
})
