import assert from 'node:assert/strict'
import test from 'node:test'

import { tabBarSpace } from '../data-access/use-tab-bar-space.ts'
import {
  isChatPath,
  tabLayout,
  tabOnWidth,
  tabSlots,
  TS_TAB_LABEL_SCALE,
  TS_TAB_MIN,
  TS_TAB_ON_PAD,
} from './tab-slots.ts'

/** The tab row on a 360 dp phone: 16 dp gaps, the 56 dp scan button and its 8 dp gap, 4 dp of pill edge each side. */
const BAR = 360 - 32 - 56 - 8 - 8
/** The four labels in Inter SemiBold 14, about: Discover, Feed, Explore, Me. */
const LABELS = [62, 34, 54, 22]

const fills = (slots: { width: number; x: number }[], barWidth: number) => {
  assert.equal(slots[0].x, 0)
  slots.forEach((s, i) => {
    const end = i === slots.length - 1 ? barWidth : slots[i + 1].x
    assert.ok(Math.abs(s.x + s.width - end) < 1e-9, `slot ${i}`)
  })
}

test('tab bar space: the inset, a 12 dp gap, the 56 dp bar and 16 dp of air', () => {
  assert.equal(tabBarSpace(0), 84)
  assert.equal(tabBarSpace(24), 108)
})

test('tab capsule: the label plus 58 dp, held so that no icon tab falls under the minimum', () => {
  assert.equal(TS_TAB_ON_PAD, 58)
  assert.equal(tabOnWidth(BAR, 4, 34), 92)
  assert.equal(tabOnWidth(BAR, 4, 300), BAR - 3 * TS_TAB_MIN)
  assert.equal(tabOnWidth(BAR, 1, 34), BAR)
})

test('tab capsule: the widest label still fits whole at the font-scale cap on a 360 dp phone', () => {
  const widest = Math.max(...LABELS) * TS_TAB_LABEL_SCALE
  assert.equal(tabOnWidth(BAR, 4, widest), TS_TAB_ON_PAD + widest)
  assert.ok((BAR - tabOnWidth(BAR, 4, widest)) / 3 >= TS_TAB_MIN)
})

test('tab slots: the tabs fill the bar edge to edge as the active tab moves, each with its own label', () => {
  for (const active of [0, 3, 1, 2, 0]) {
    const slots = tabSlots(BAR, 4, active, LABELS[active])
    assert.equal(slots[active].width, TS_TAB_ON_PAD + LABELS[active])
    fills(slots, BAR)
  }
  assert.deepEqual(tabSlots(200, 1, 0, 34), [{ width: 200, x: 0 }])
})

test('tab slots: with too many tabs for the minimum they share the bar evenly and never overflow', () => {
  for (const count of [5, 6, 8]) {
    const slots = tabSlots(200, count, 2, 60)
    fills(slots, 200)
    for (const s of slots) assert.ok(s.width > 0 && s.width <= 200)
  }
  assert.equal(tabOnWidth(100, 4, 34), 25)
})

test('tab layout: none until the bar and every label are measured', () => {
  assert.equal(tabLayout(0, LABELS, 0), null)
  assert.equal(tabLayout(BAR, [62, undefined, 54, 22], 0), null)
  assert.equal(tabLayout(BAR, [undefined, 34, 54, 22], 1), null)
  const layout = tabLayout(BAR, LABELS, 1)
  assert.deepEqual(layout?.slots, tabSlots(BAR, 4, 1, 34))
  assert.deepEqual(
    layout?.onWidths,
    LABELS.map((w) => TS_TAB_ON_PAD + w),
  )
})

test('the bar hides on a chat thread in any stack, and nowhere else', () => {
  for (const path of ['/dm/Ab12', '/feed/dm/Ab12', '/me/dm/Ab12']) assert.equal(isChatPath(path), true, path)
  for (const path of ['/', '/me', '/me/messages', '/me/profile/Ab12', '/dm', '/dm/', '/me/dm/Ab12/x'])
    assert.equal(isChatPath(path), false, path)
})
