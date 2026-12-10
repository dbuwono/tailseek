import assert from 'node:assert/strict'
import test from 'node:test'

import type { PickerHolding, Profile, Toggles } from '@tailseek/sdk'

import { privacyPayload } from './privacy-payload.ts'

const SOCIAL = { holdDays: true, skrName: false, token: true } as unknown as Toggles
const holding = (token: string, isStable = false): PickerHolding => ({ holdDays: 1, isStable, symbol: token, token })
const LIST = [holding('jup'), holding('bonk'), holding('usdc', true)]

const profile = (over: Partial<Profile> = {}): Profile => ({
  address: 'a',
  autoApprove: true,
  hiddenTokens: ['gone'],
  preset: 'social',
  skrName: null,
  toggles: { ...SOCIAL, skrName: true },
  verified: false,
  ...over,
})

test('the same preset keeps the own switches', () => {
  assert.deepEqual(privacyPayload(profile(), LIST, new Set(['bonk']), 'social', SOCIAL), {
    autoApprove: true,
    hiddenTokens: ['gone', 'bonk', 'usdc'],
    preset: 'social',
    toggles: { skrName: true },
  })
})

test('a new preset starts from its defaults', () => {
  const update = privacyPayload(profile(), LIST, new Set(), 'ghost', SOCIAL)
  assert.equal(update.preset, 'ghost')
  assert.deepEqual(update.toggles, {})
  assert.deepEqual(update.hiddenTokens, ['gone', 'usdc'])
  assert.equal(update.autoApprove, true)
})
