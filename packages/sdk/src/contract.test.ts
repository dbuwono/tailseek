import assert from 'node:assert/strict'
import test from 'node:test'

import { PRESET_TOGGLES, PRIVACY_FIELDS } from './contract.ts'

const on = (preset: keyof typeof PRESET_TOGGLES) => PRIVACY_FIELDS.filter((field) => PRESET_TOGGLES[preset][field])

test('PRESET_TOGGLES: ghost all off; social on except skrName, meetPoint, pin; open all on', () => {
  assert.deepEqual(on('ghost'), [])
  assert.deepEqual(
    PRIVACY_FIELDS.filter((field) => !PRESET_TOGGLES.social[field]),
    ['skrName', 'meetPoint', 'pin'],
  )
  assert.deepEqual(on('open'), [...PRIVACY_FIELDS])
})
