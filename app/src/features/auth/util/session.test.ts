import assert from 'node:assert/strict'
import test from 'node:test'

import type { Profile } from '@tailseek/sdk'

import { createSession, hasPickedIn, isSession, parsePicked, restoreSession } from './session.ts'

const profile = {
  address: 'a',
  autoApprove: false,
  hiddenTokens: ['x', 'y'],
  preset: 'ghost',
  skrName: null,
  toggles: {
    dipBuyer: false,
    drawdown: false,
    holdDays: false,
    meetPoint: false,
    narrativeDna: false,
    neverSold: false,
    pin: false,
    portfolioPct: false,
    skrName: false,
    tier: false,
    token: false,
    vsEntry: false,
  },
  verified: false,
} satisfies Profile
const session = { address: 'a', expiresAt: 100, pickerDone: true, profile, token: 't' }

test('a session of the current shape is accepted', () => {
  assert.equal(isSession(session), true)
})

test('an old or damaged session is not', () => {
  assert.equal(isSession(null), false)
  assert.equal(isSession('x'), false)
  assert.equal(isSession({ ...session, token: 1 }), false)
  assert.equal(isSession({ ...session, profile: null }), false)
  assert.equal(isSession({ ...session, profile: { ...profile, hiddenTokens: undefined } }), false)
  assert.equal(isSession({ ...session, profile: { ...profile, hiddenTokens: [1] } }), false)
})

test('restoring drops an expired or bad session', () => {
  assert.equal(restoreSession(session, 99), session)
  assert.equal(restoreSession(session, 100), null)
  assert.equal(restoreSession({ ...session, profile: {} }, 1), null)
})

test('picked keeps only string lists', () => {
  assert.deepEqual(parsePicked({ a: ['x'], b: 'x', c: [1] }), { a: ['x'] })
  assert.deepEqual(parsePicked(['x']), {})
  assert.deepEqual(parsePicked(undefined), {})
})

test('the picker is skipped only when the saved tokens match the profile', () => {
  assert.equal(createSession('a', 't', profile, ['y', 'x'], 1).pickerDone, true)
  assert.equal(createSession('a', 't', profile, ['x'], 1).pickerDone, false)
  assert.equal(createSession('a', 't', profile, undefined, 1).pickerDone, false)
  assert.equal(createSession('a', 't', profile, ['x', 'z'], 1).pickerDone, false)
})

test('a wallet has picked once this device holds a choice for it, even an empty one', () => {
  assert.equal(hasPickedIn({ a: [] }, 'a'), true)
  assert.equal(hasPickedIn({ a: ['x'] }, 'b'), false)
  assert.equal(hasPickedIn({}, 'constructor'), false)
})
