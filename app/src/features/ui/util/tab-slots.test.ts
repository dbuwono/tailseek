import assert from 'node:assert/strict'
import test from 'node:test'

import { tabBarSpace, TS_TAB_BAR_GAP, TS_TAB_BAR_HEIGHT } from '../data-access/use-tab-bar-space.ts'
import { tabOnWidth, tabSlots, TS_TAB_MIN, TS_TAB_ON_PAD } from './tab-slots.ts'

test('tab bar: 56 dp tall, and a screen leaves the inset, the gap, the bar and 8 dp', () => {
  assert.equal(TS_TAB_BAR_HEIGHT, 56)
  assert.equal(tabBarSpace(0), TS_TAB_BAR_GAP + 56 + 8)
  assert.equal(tabBarSpace(24), 24 + 76)
})

test('tab capsule: the label plus 58 dp, held so that no icon tab falls under 44 dp', () => {
  assert.equal(TS_TAB_ON_PAD, 58)
  assert.equal(tabOnWidth(256, 4, 34), 92)
  assert.equal(tabOnWidth(256, 4, 300), 256 - 3 * TS_TAB_MIN)
  assert.equal(tabOnWidth(256, 1, 34), 256)
  assert.equal(tabOnWidth(100, 4, 34), TS_TAB_MIN)
})

test('tab slots: the tabs fill the bar edge to edge, whichever is active', () => {
  for (const active of [0, 1, 2, 3]) {
    const slots = tabSlots(256, 4, active, 34)
    assert.equal(slots[active].width, 92)
    assert.equal(slots[0].x, 0)
    slots.forEach((s, i) => {
      if (i !== active) assert.ok(Math.abs(s.width - 164 / 3) < 1e-9)
      const end = i === 3 ? 256 : slots[i + 1].x
      assert.ok(Math.abs(s.x + s.width - end) < 1e-9)
    })
  }
  assert.deepEqual(tabSlots(200, 1, 0, 34), [{ width: 200, x: 0 }])
})
