import assert from 'node:assert/strict'
import test from 'node:test'

import { sheetBottom } from './sheet-bottom.ts'

const base = { insetBottom: 0, keyboard: false, modal: false, tabBarSpace: 0 }

test('a sheet keeps clear of the gesture bar when the inset is thin or zero', () => {
  assert.equal(sheetBottom({ ...base, modal: true }), 24)
  assert.equal(sheetBottom({ ...base, insetBottom: 10, modal: true }), 24)
  assert.equal(sheetBottom(base), 24)
})

test('a larger inset and the tab bar space are used as they are', () => {
  assert.equal(sheetBottom({ ...base, insetBottom: 34, modal: true }), 34)
  assert.equal(sheetBottom({ ...base, tabBarSpace: 120 }), 120)
})

test('nothing under the content with the keyboard open', () => {
  assert.equal(sheetBottom({ ...base, keyboard: true, modal: true }), 0)
})
