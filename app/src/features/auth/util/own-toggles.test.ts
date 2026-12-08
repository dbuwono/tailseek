import assert from 'node:assert/strict'
import test from 'node:test'

import type { Profile, Toggles } from '@tailseek/sdk'

import { ownToggles } from './own-toggles.ts'

const names = ['token', 'holdDays', 'pin'] as const
const flags = (on: boolean) => Object.fromEntries(names.map((n) => [n, on])) as unknown as Toggles
const PRESET_TOGGLES = { ghost: flags(false), social: flags(true) }

const profile = (preset: 'ghost' | 'social', toggles = PRESET_TOGGLES[preset]): Profile => ({
  address: 'a',
  autoApprove: false,
  hiddenTokens: [],
  preset,
  skrName: null,
  toggles,
  verified: false,
})

test('a ghost with the default switches has no own switches', () => {
  assert.deepEqual(ownToggles(profile('ghost'), PRESET_TOGGLES.ghost), {})
})

test('one flipped switch is the only one returned', () => {
  assert.deepEqual(ownToggles(profile('social', { ...PRESET_TOGGLES.social, token: false }), PRESET_TOGGLES.social), {
    token: false,
  })
})
