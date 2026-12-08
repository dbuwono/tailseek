import type { RoomWave } from '@tailseek/sdk'
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyAccepted,
  applyWave,
  incomingWaves,
  memberWaveState,
  metContacts,
  removeWave,
  takeNewlyAccepted,
  upsertWave,
  waveErrorMessage,
} from './waves.ts'

const contact = { address: 'B', meetPoint: 'Gate 3', skrName: 'bob.skr' }
const pending = (waveId: string, from: string, to: string): RoomWave => ({
  contact: null,
  from,
  status: 'pending',
  to,
  waveId,
})

test('a wave message adds an incoming pending wave once', () => {
  const once = applyWave([], { from: 'B', waveId: 'w1' }, 'A')
  assert.deepEqual(once, [pending('w1', 'B', 'A')])
  assert.equal(applyWave(once, { from: 'B', waveId: 'w1' }, 'A'), once)
})

test('wave_accepted marks a known wave and adds an unknown one', () => {
  const known = applyAccepted([pending('w1', 'A', 'B')], { contact, waveId: 'w1' }, 'A')
  assert.equal(known[0].status, 'accepted')
  assert.equal(known[0].from, 'A')
  const added = applyAccepted([], { contact, waveId: 'w2' }, 'A')
  assert.deepEqual(added[0], { contact, from: 'B', status: 'accepted', to: 'A', waveId: 'w2' })
})

test('upsert keeps the direction of a known wave and removeWave drops it', () => {
  const list = upsertWave([pending('w1', 'B', 'A')], { contact, from: 'A', status: 'accepted', to: 'B', waveId: 'w1' })
  assert.equal(list.length, 1)
  assert.equal(list[0].from, 'B')
  assert.equal(list[0].status, 'accepted')
  assert.deepEqual(removeWave(list, 'w1'), [])
})

test('member state: none, waiting, incoming, accepted', () => {
  assert.deepEqual(memberWaveState([], 'A', 'B'), { kind: 'none' })
  assert.deepEqual(memberWaveState([pending('w', 'A', 'B')], 'A', 'B'), { kind: 'waiting' })
  assert.deepEqual(memberWaveState([pending('w', 'B', 'A')], 'A', 'B'), { kind: 'incoming' })
  const accepted: RoomWave = { ...pending('w', 'B', 'A'), contact, status: 'accepted' }
  assert.deepEqual(memberWaveState([accepted], 'A', 'B'), { contact, kind: 'accepted' })
  assert.deepEqual(memberWaveState([pending('w', 'C', 'A')], 'A', 'B'), { kind: 'none' })
})

test('incoming waves hide after ten minutes from first sight', () => {
  const waves = [pending('w1', 'B', 'A'), pending('w2', 'C', 'A'), pending('w3', 'A', 'D')]
  const seen = new Map([
    ['w1', 0],
    ['w2', 5 * 60_000],
  ])
  assert.deepEqual(
    incomingWaves(waves, 'A', seen, 11 * 60_000).map((w) => w.waveId),
    ['w2'],
  )
})

test('an accepted wave is announced once', () => {
  const seen = new Set<string>()
  const accepted: RoomWave = { ...pending('w1', 'B', 'A'), contact, status: 'accepted' }
  assert.equal(takeNewlyAccepted([accepted], seen).length, 1)
  assert.equal(takeNewlyAccepted([accepted], seen).length, 0)
  assert.equal(takeNewlyAccepted([pending('w2', 'B', 'A')], seen).length, 0)
})

test('met contacts and error messages', () => {
  const accepted: RoomWave = { ...pending('w1', 'B', 'A'), contact, status: 'accepted' }
  assert.deepEqual(metContacts([accepted, pending('w2', 'B', 'A')]), [contact])
  assert.equal(waveErrorMessage('too_many_waves'), 'You have 5 open waves. Wait for an answer.')
  assert.equal(waveErrorMessage('forbidden'), 'Switch to Social to wave.')
  assert.equal(waveErrorMessage('not_found'), 'This member is not visible anymore.')
  assert.equal(waveErrorMessage(undefined), 'Could not wave. Try again.')
})
